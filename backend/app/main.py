from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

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
from app.services.parser import (
    DocumentParseError,
    extract_zip_entries,
    sanitize_filename,
    validate_extension,
)
from app.services.pipeline import (
    _format_error,
    _recompute_and_store_3d_layout,
    _update_doc,
    extract_graph_from_chunks,
    process_document_pipeline,
)
from app.services import v2_routes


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
    version="2.0.0",
    lifespan=lifespan,
)

_safe_origins = [o for o in settings.cors_origin_list if o != "*"]
app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_safe_origins or ["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key", "X-Atlas-Workspace"],
)
app.include_router(v2_routes.router)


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


@app.post(
    "/api/documents/upload",
    response_model=list[DocumentRecord],
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    collection: str = Form(default="General"),
    tags: str = Form(default=""),
    x_atlas_workspace: str | None = Header(default="default", alias="X-Atlas-Workspace"),
) -> list[DocumentRecord]:
    _require_db()
    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    import hashlib

    workspace_id = v2_routes.get_workspace(x_atlas_workspace)
    clean_collection = collection.strip()[:80] or "General"
    clean_tags = sorted({t.strip().lower() for t in tags.split(",") if t.strip()})[:20]

    max_bytes = settings.max_upload_mb * 1024 * 1024
    max_zip_bytes = settings.max_zip_mb * 1024 * 1024
    created: list[DocumentRecord] = []

    items_to_ingest: list[tuple[str, str, bytes]] = []

    for f in files:
        filename = sanitize_filename(f.filename or "untitled")
        try:
            ext = validate_extension(filename, allow_zip=True)
        except DocumentParseError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        raw_bytes = await f.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail=f"File '{filename}' is empty.")

        limit = max_zip_bytes if ext == ".zip" else max_bytes
        limit_mb = settings.max_zip_mb if ext == ".zip" else settings.max_upload_mb
        if len(raw_bytes) > limit:
            raise HTTPException(
                status_code=413,
                detail=f"File '{filename}' exceeds max size of {limit_mb} MB.",
            )

        if ext == ".zip":
            try:
                unpacked = extract_zip_entries(
                    filename,
                    raw_bytes,
                    max_files=settings.max_zip_files,
                    max_member_bytes=max_bytes,
                    max_total_bytes=max(max_zip_bytes, 60 * 1024 * 1024),
                )
            except DocumentParseError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            items_to_ingest.extend(unpacked)
        else:
            items_to_ingest.append(
                (filename, f.content_type or "application/octet-stream", raw_bytes)
            )

    for display_name, content_type, doc_bytes in items_to_ingest:
        doc_id = str(uuid.uuid4())
        content_hash = hashlib.sha256(doc_bytes).hexdigest()
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO documents (
                        id, filename, content_type, file_size, status, stage, progress,
                        collection, tags, content_hash, workspace_id
                    )
                    VALUES (%s, %s, %s, %s, 'queued', 'Queued for processing', 0, %s, %s, %s, %s)
                    RETURNING *
                    """,
                    (
                        doc_id,
                        display_name,
                        content_type,
                        len(doc_bytes),
                        clean_collection,
                        clean_tags,
                        content_hash,
                        workspace_id,
                    ),
                )
                row = cur.fetchone()
        created.append(_row_to_doc(row))
        background_tasks.add_task(
            process_document_pipeline,
            doc_id,
            display_name,
            doc_bytes,
            workspace_id,
        )

    return created


@app.get(
    "/api/documents",
    response_model=list[DocumentRecord],
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def list_documents(
    workspace_id: str = Depends(v2_routes.get_workspace),
) -> list[DocumentRecord]:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM documents WHERE workspace_id = %s ORDER BY created_at DESC",
                (workspace_id,),
            )
            return [_row_to_doc(r) for r in cur.fetchall()]


@app.get(
    "/api/documents/{doc_id}",
    response_model=DocumentRecord,
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def get_document(
    doc_id: str,
    workspace_id: str = Depends(v2_routes.get_workspace),
) -> DocumentRecord:
    _require_db()
    valid_id = v2_routes._parse_uuid(doc_id, "document ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM documents WHERE id = %s AND workspace_id = %s",
                (valid_id, workspace_id),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Document not found.")
            return _row_to_doc(row)


async def _run_reextract_task(doc_id: str, workspace_id: str = "default") -> None:
    try:
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id, content FROM document_chunks WHERE document_id = %s ORDER BY chunk_index ASC",
                    (doc_id,),
                )
                rows = cur.fetchall()
        if not rows:
            raise ValueError("No embedded chunks found for this document.")
        await extract_graph_from_chunks(
            doc_id=doc_id,
            chunks_with_ids=[(str(r["id"]), r["content"]) for r in rows],
            total_chunk_count=len(rows),
            workspace_id=workspace_id,
        )
    except Exception as exc:
        _update_doc(
            doc_id,
            status="failed",
            stage="Processing failed",
            progress=100,
            error_message=_format_error(exc),
        )


@app.post(
    "/api/documents/{doc_id}/extract-graph",
    response_model=DocumentRecord,
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def reextract_document_graph(
    doc_id: str,
    background_tasks: BackgroundTasks,
    workspace_id: str = Depends(v2_routes.get_workspace),
) -> DocumentRecord:
    _require_db()
    valid_id = v2_routes._parse_uuid(doc_id, "document ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM documents WHERE id = %s AND workspace_id = %s",
                (valid_id, workspace_id),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Document not found.")
            cur.execute(
                "UPDATE documents SET status = 'extracting_graph', stage = 'Queued graph extraction', progress = 50, error_message = NULL, updated_at = NOW() WHERE id = %s AND workspace_id = %s RETURNING *",
                (valid_id, workspace_id),
            )
            updated = cur.fetchone()
    background_tasks.add_task(_run_reextract_task, valid_id, workspace_id)
    return _row_to_doc(updated)


@app.delete(
    "/api/documents/{doc_id}",
    status_code=204,
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def delete_document(
    doc_id: str,
    workspace_id: str = Depends(v2_routes.get_workspace),
) -> None:
    _require_db()
    valid_id = v2_routes._parse_uuid(doc_id, "document ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM documents WHERE id = %s AND workspace_id = %s RETURNING id",
                (valid_id, workspace_id),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Document not found.")
            # Clean up orphaned entities that no longer belong to any document in workspace
            cur.execute(
                """
                DELETE FROM entities e
                WHERE e.workspace_id = %s
                  AND NOT EXISTS (
                      SELECT 1 FROM entity_documents ed WHERE ed.entity_id = e.id
                  )
                """,
                (workspace_id,),
            )
    _recompute_and_store_3d_layout(workspace_id)


@app.get(
    "/api/graph",
    response_model=GraphPayload,
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def get_graph(
    workspace_id: str = Depends(v2_routes.get_workspace),
) -> GraphPayload:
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
                WHERE e.workspace_id = %s
                GROUP BY e.id
                ORDER BY doc_count DESC, e.label ASC
                """,
                (workspace_id,),
            )
            entity_rows = cur.fetchall()

            cur.execute(
                """
                SELECT id, source_id, target_id, relation, evidence, weight
                FROM relationships
                WHERE workspace_id = %s
                ORDER BY weight DESC
                """,
                (workspace_id,),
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


@app.post(
    "/api/search",
    response_model=list[SemanticSearchResult],
    dependencies=[Depends(v2_routes.verify_api_key)],
)
async def semantic_search(
    payload: SearchRequest,
    workspace_id: str = Depends(v2_routes.get_workspace),
) -> list[SemanticSearchResult]:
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
                WHERE d.workspace_id = %s AND c.embedding IS NOT NULL
                GROUP BY c.id, d.filename
                ORDER BY c.embedding <=> %s::vector ASC
                LIMIT %s
                """,
                (query_vec, workspace_id, query_vec, payload.limit),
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
