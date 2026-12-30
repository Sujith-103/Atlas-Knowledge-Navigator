from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import apply_migrations, check_database, close_pool, get_conn, sanitize_db_error
from app.schemas import (
    DatabaseHealth,
    DocumentRecord,
    GraphEdge3D,
    GraphNode3D,
    GraphPayload,
    HealthStatus,
    OllamaHealth,
    Position3D,
    SearchRequest,
    SemanticSearchResult,
)
from app.services.ollama_client import ollama_client
from app.services.parser import DocumentParseError, validate_extension
from app.services.pipeline import _recompute_and_store_3d_layout, process_document_pipeline


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Attempt safe idempotent migration (including CREATE EXTENSION IF NOT EXISTS vector)
    # whenever a database connection is reachable (even on fresh Neon branches).
    connected, _, _ = check_database()
    if connected:
        try:
            apply_migrations()
        except Exception as exc:
            print(f"[atlas] startup migration warning: {sanitize_db_error(exc)}")
    try:
        yield
    finally:
        close_pool()


app = FastAPI(
    title="ATLAS Knowledge Graph API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _require_db() -> None:
    connected, has_vector, err = check_database()
    if not connected:
        raise HTTPException(
            status_code=503,
            detail=f"PostgreSQL unavailable: {err or 'cannot connect'}",
        )
    if not has_vector:
        raise HTTPException(
            status_code=503,
            detail="PostgreSQL connected, but pgvector extension is not enabled.",
        )


def _row_to_doc(row: dict) -> DocumentRecord:
    return DocumentRecord(
        id=str(row["id"]),
        filename=row["filename"],
        content_type=row["content_type"],
        file_size=row["file_size"],
        status=row["status"],
        stage=row["stage"],
        progress=row["progress"],
        chunk_count=row["chunk_count"],
        entity_count=row["entity_count"],
        relationship_count=row["relationship_count"],
        error_message=row["error_message"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@app.get("/api/health", response_model=HealthStatus)
async def health() -> HealthStatus:
    db_ok, has_vector, db_err = check_database()
    ol = await ollama_client.check_health()
    overall_ok = db_ok and has_vector and ol["reachable"] and ol["llm_available"] and ol["embed_available"]
    return HealthStatus(
        status="ok" if overall_ok else "degraded",
        database=DatabaseHealth(connected=db_ok, pgvector=has_vector, error=db_err),
        ollama=OllamaHealth(**ol),
    )


@app.post("/api/documents/upload", response_model=list[DocumentRecord])
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
) -> list[DocumentRecord]:
    _require_db()
    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    max_bytes = settings.max_upload_mb * 1024 * 1024
    created: list[DocumentRecord] = []

    for f in files:
        filename = f.filename or "untitled"
        try:
            validate_extension(filename)
        except DocumentParseError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        raw_bytes = await f.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail=f"File '{filename}' is empty.")
        if len(raw_bytes) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File '{filename}' exceeds max size of {settings.max_upload_mb} MB.",
            )

        doc_id = str(uuid.uuid4())
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO documents (id, filename, content_type, file_size, status, stage, progress)
                    VALUES (%s, %s, %s, %s, 'queued', 'Queued for processing', 0)
                    RETURNING *
                    """,
                    (doc_id, filename, f.content_type or "application/octet-stream", len(raw_bytes)),
                )
                row = cur.fetchone()
        created.append(_row_to_doc(row))
        background_tasks.add_task(process_document_pipeline, doc_id, filename, raw_bytes)

    return created


@app.get("/api/documents", response_model=list[DocumentRecord])
async def list_documents() -> list[DocumentRecord]:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM documents ORDER BY created_at DESC")
            return [_row_to_doc(r) for r in cur.fetchall()]


@app.get("/api/documents/{doc_id}", response_model=DocumentRecord)
async def get_document(doc_id: str) -> DocumentRecord:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM documents WHERE id = %s", (doc_id,))
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Document not found.")
            return _row_to_doc(row)


@app.delete("/api/documents/{doc_id}", status_code=204)
async def delete_document(doc_id: str) -> None:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM documents WHERE id = %s RETURNING id", (doc_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Document not found.")
            # Clean up orphaned entities that no longer belong to any document
            cur.execute(
                """
                DELETE FROM entities e
                WHERE NOT EXISTS (
                    SELECT 1 FROM entity_documents ed WHERE ed.entity_id = e.id
                )
                """
            )
    _recompute_and_store_3d_layout()


@app.get("/api/graph", response_model=GraphPayload)
async def get_graph() -> GraphPayload:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT e.id, e.label, e.category, e.summary, e.cluster, e.confidence,
                       e.pos_x, e.pos_y, e.pos_z,
                       COALESCE(array_agg(DISTINCT d.filename) FILTER (WHERE d.filename IS NOT NULL), '{}') AS source_docs,
                       COUNT(DISTINCT ed.document_id) AS doc_count
                FROM entities e
                LEFT JOIN entity_documents ed ON ed.entity_id = e.id
                LEFT JOIN documents d ON d.id = ed.document_id
                GROUP BY e.id
                ORDER BY doc_count DESC, e.label ASC
                """
            )
            entity_rows = cur.fetchall()

            cur.execute(
                """
                SELECT id, source_id, target_id, relation, evidence, weight
                FROM relationships
                ORDER BY weight DESC
                """
            )
            rel_rows = cur.fetchall()

    nodes = [
        GraphNode3D(
            id=r["id"],
            label=r["label"],
            category=r["category"],
            summary=r["summary"] or f"Extracted concept: {r['label']}",
            keyInsights=[],
            documentsIndexed=max(int(r["doc_count"] or 0), 1),
            confidence=float(r["confidence"] or 0.85),
            cluster=r["cluster"] or "Extracted",
            position=Position3D(x=float(r["pos_x"]), y=float(r["pos_y"]), z=float(r["pos_z"])),
            sourceDocuments=list(r["source_docs"] or []),
        )
        for r in entity_rows
    ]
    edges = [
        GraphEdge3D(
            id=r["id"],
            source=r["source_id"],
            target=r["target_id"],
            relation=r["relation"],
            weight=float(r["weight"] or 0.8),
            evidence=r["evidence"] or None,
        )
        for r in rel_rows
    ]
    return GraphPayload(source="live", nodes=nodes, edges=edges)


@app.post("/api/search", response_model=list[SemanticSearchResult])
async def semantic_search(payload: SearchRequest) -> list[SemanticSearchResult]:
    _require_db()
    embeddings = await ollama_client.embed_texts([payload.query])
    query_vec = embeddings[0]

    with get_conn(register_pgvector=True) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT c.id AS chunk_id,
                       c.document_id,
                       d.filename,
                       c.chunk_index,
                       c.content,
                       1 - (c.embedding <=> %s::vector) AS similarity,
                       COALESCE(array_agg(DISTINCT ec.entity_id) FILTER (WHERE ec.entity_id IS NOT NULL), '{}') AS related_entity_ids
                FROM document_chunks c
                JOIN documents d ON d.id = c.document_id
                LEFT JOIN entity_chunks ec ON ec.chunk_id = c.id
                WHERE c.embedding IS NOT NULL
                GROUP BY c.id, d.filename
                ORDER BY c.embedding <=> %s::vector ASC
                LIMIT %s
                """,
                (query_vec, query_vec, payload.limit),
            )
            rows = cur.fetchall()

    return [
        SemanticSearchResult(
            chunk_id=str(r["chunk_id"]),
            document_id=str(r["document_id"]),
            filename=r["filename"],
            chunk_index=int(r["chunk_index"]),
            content=r["content"],
            similarity=max(0.0, min(1.0, float(r["similarity"]))),
            related_entity_ids=list(r["related_entity_ids"] or []),
        )
        for r in rows
    ]
