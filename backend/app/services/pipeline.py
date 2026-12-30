from __future__ import annotations

import hashlib
import logging
import uuid

from app.config import settings
from app.db import get_conn
from app.services.chunker import chunk_text
from app.services.layout3d import compute_3d_layout
from app.services.ollama_client import (
    normalize_entity_name,
    ollama_client,
    slugify_entity_id,
)
from app.services.parser import extract_text

logger = logging.getLogger(__name__)


def _format_error(exc: Exception) -> str:
    msg = str(exc).strip()
    return f"{type(exc).__name__}: {msg}" if msg else type(exc).__name__


def _update_doc(
    doc_id: str,
    *,
    status: str,
    stage: str,
    progress: int,
    chunk_count: int | None = None,
    entity_count: int | None = None,
    relationship_count: int | None = None,
    error_message: str | None = None,
) -> None:
    sets = ["status = %s", "stage = %s", "progress = %s", "updated_at = NOW()"]
    params: list[object] = [status, stage, progress]
    if chunk_count is not None:
        sets.append("chunk_count = %s")
        params.append(chunk_count)
    if entity_count is not None:
        sets.append("entity_count = %s")
        params.append(entity_count)
    if relationship_count is not None:
        sets.append("relationship_count = %s")
        params.append(relationship_count)
    if error_message is not None:
        sets.append("error_message = %s")
        params.append(error_message)
    params.append(doc_id)

    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(f"UPDATE documents SET {', '.join(sets)} WHERE id = %s", params)


def _recompute_and_store_3d_layout(workspace_id: str | None = None) -> None:
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            if workspace_id:
                cur.execute(
                    "SELECT id FROM entities WHERE workspace_id = %s ORDER BY id",
                    (workspace_id,),
                )
                node_ids = [row["id"] for row in cur.fetchall()]
                if not node_ids:
                    return
                cur.execute(
                    "SELECT source_id, target_id FROM relationships WHERE workspace_id = %s",
                    (workspace_id,),
                )
            else:
                cur.execute("SELECT id FROM entities ORDER BY id")
                node_ids = [row["id"] for row in cur.fetchall()]
                if not node_ids:
                    return
                cur.execute("SELECT source_id, target_id FROM relationships")
            edges = [(row["source_id"], row["target_id"]) for row in cur.fetchall()]
            coords = compute_3d_layout(node_ids, edges)
            for nid, (x, y, z) in coords.items():
                cur.execute(
                    "UPDATE entities SET pos_x = %s, pos_y = %s, pos_z = %s, updated_at = NOW() WHERE id = %s",
                    (x, y, z, nid),
                )


def _rel_id(source_id: str, target_id: str, relation: str, doc_id: str) -> str:
    digest = hashlib.sha1(
        f"{source_id}|{target_id}|{relation}|{doc_id}".encode("utf-8"),
        usedforsecurity=False,
    ).hexdigest()[:12]
    return f"rel-{digest}"


async def extract_graph_from_chunks(
    doc_id: str,
    chunks_with_ids: list[tuple[str, str]],
    total_chunk_count: int,
    workspace_id: str = "default",
) -> None:
    """Run resilient LLM entity/relationship extraction over (chunk_id, content) pairs."""
    max_graph = max(settings.max_graph_chunks, 1)
    if len(chunks_with_ids) > max_graph:
        step = (len(chunks_with_ids) - 1) / max(max_graph - 1, 1)
        selected_indices = sorted({round(i * step) for i in range(max_graph)})
        graph_pairs = [chunks_with_ids[i] for i in selected_indices]
        sampled_note = " sampled"
    else:
        graph_pairs = list(chunks_with_ids)
        sampled_note = ""

    _update_doc(
        doc_id,
        status="extracting_graph",
        stage=f"Extracting entities (0/{len(graph_pairs)}{sampled_note}) via {settings.ollama_llm_model}",
        progress=52,
        chunk_count=total_chunk_count,
    )

    merged_entities: dict[str, dict] = {}
    entity_chunk_links: set[tuple[str, str]] = set()
    merged_rels: dict[tuple[str, str, str], dict] = {}
    chunk_failures: list[str] = []

    for idx, (cid, content) in enumerate(graph_pairs):
        pct = 52 + int(((idx + 1) / max(len(graph_pairs), 1)) * 34)
        _update_doc(
            doc_id,
            status="extracting_graph",
            stage=f"Extracting graph ({idx + 1}/{len(graph_pairs)}{sampled_note}) via {settings.ollama_llm_model}",
            progress=min(pct, 88),
        )
        try:
            result = await ollama_client.extract_graph(content)
        except Exception as exc:
            err_text = _format_error(exc)
            chunk_failures.append(f"chunk {idx + 1}: {err_text}")
            logger.warning("Skipping chunk %s/%s for doc %s: %s", idx + 1, len(graph_pairs), doc_id, err_text)
            continue

        for ent in result.entities:
            norm = normalize_entity_name(ent.name)
            base_slug = slugify_entity_id(ent.name)
            if workspace_id != "default":
                ws_tag = hashlib.sha1(
                    workspace_id.encode("utf-8"),
                    usedforsecurity=False,
                ).hexdigest()[:6]
                eid = f"{ws_tag}-{base_slug}"[:64]
            else:
                eid = base_slug
            if norm not in merged_entities:
                merged_entities[norm] = {
                    "id": eid,
                    "normalized_name": norm,
                    "label": ent.name,
                    "category": ent.category,
                    "summary": ent.summary,
                    "cluster": ent.cluster,
                    "confidence": ent.confidence,
                    "mentions": 1,
                }
            else:
                merged_entities[norm]["mentions"] += 1
                merged_entities[norm]["confidence"] = max(
                    merged_entities[norm]["confidence"], ent.confidence
                )
                if len(ent.summary) > len(merged_entities[norm]["summary"]):
                    merged_entities[norm]["summary"] = ent.summary
            entity_chunk_links.add((eid, cid))

        ws_tag = (
            hashlib.sha1(workspace_id.encode("utf-8"), usedforsecurity=False).hexdigest()[:6]
            if workspace_id != "default"
            else ""
        )
        for rel in result.relationships:
            s_base = slugify_entity_id(rel.source)
            t_base = slugify_entity_id(rel.target)
            s_id = f"{ws_tag}-{s_base}"[:64] if ws_tag else s_base
            t_id = f"{ws_tag}-{t_base}"[:64] if ws_tag else t_base
            key = (s_id, t_id, rel.relation)
            if key not in merged_rels:
                merged_rels[key] = {
                    "source_id": s_id,
                    "target_id": t_id,
                    "relation": rel.relation,
                    "evidence": rel.evidence,
                    "weight": rel.weight,
                }

    if not merged_entities and chunk_failures:
        raise RuntimeError(
            f"All sampled graph chunks failed ({len(chunk_failures)}/{len(graph_pairs)}). First error: {chunk_failures[0]}"
        )

    entity_list = list(merged_entities.values())
    entity_embeddings: list[list[float]] = []
    if entity_list:
        entity_texts = [f"{e['label']}: {e['summary']}" for e in entity_list]
        entity_embeddings = await ollama_client.embed_texts(
            entity_texts,
            batch_size=settings.embed_batch_size,
        )

    with get_conn(register_pgvector=True) as conn:
        with conn.cursor() as cur:
            for ent, emb in zip(entity_list, entity_embeddings, strict=True):
                cur.execute(
                    """
                    INSERT INTO entities (
                        id, normalized_name, label, category, summary, cluster,
                        confidence, embedding, original_labels, workspace_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, ARRAY[%s], %s)
                    ON CONFLICT (workspace_id, normalized_name) DO UPDATE SET
                        summary = CASE
                            WHEN length(EXCLUDED.summary) > length(entities.summary)
                            THEN EXCLUDED.summary
                            ELSE entities.summary
                        END,
                        confidence = GREATEST(entities.confidence, EXCLUDED.confidence),
                        embedding = EXCLUDED.embedding,
                        updated_at = NOW()
                    RETURNING id
                    """,
                    (
                        ent["id"],
                        ent["normalized_name"],
                        ent["label"],
                        ent["category"],
                        ent["summary"],
                        ent["cluster"],
                        ent["confidence"],
                        emb,
                        ent["label"],
                        workspace_id,
                    ),
                )
                canonical_id = cur.fetchone()["id"]
                ent["canonical_id"] = canonical_id

                cur.execute(
                    """
                    INSERT INTO entity_documents (entity_id, document_id, mention_count)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (entity_id, document_id) DO UPDATE SET
                        mention_count = entity_documents.mention_count + EXCLUDED.mention_count
                    """,
                    (canonical_id, doc_id, ent["mentions"]),
                )

            id_map = {e["id"]: e["canonical_id"] for e in entity_list}
            for raw_eid, cid in entity_chunk_links:
                if raw_eid in id_map:
                    cur.execute(
                        """
                        INSERT INTO entity_chunks (entity_id, chunk_id)
                        VALUES (%s, %s)
                        ON CONFLICT DO NOTHING
                        """,
                        (id_map[raw_eid], cid),
                    )

            inserted_rels = 0
            for rel in merged_rels.values():
                src_id = id_map.get(rel["source_id"])
                tgt_id = id_map.get(rel["target_id"])
                if not src_id or not tgt_id or src_id == tgt_id:
                    continue
                rid = _rel_id(src_id, tgt_id, rel["relation"], doc_id)
                cur.execute(
                    """
                    INSERT INTO relationships (
                        id, source_id, target_id, relation, evidence, weight,
                        confidence, document_id, workspace_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (source_id, target_id, relation, document_id) DO NOTHING
                    """,
                    (
                        rid,
                        src_id,
                        tgt_id,
                        rel["relation"],
                        rel["evidence"],
                        rel["weight"],
                        rel["weight"],
                        doc_id,
                        workspace_id,
                    ),
                )
                inserted_rels += 1

    _update_doc(
        doc_id,
        status="extracting_graph",
        stage="Computing 3D knowledge layout",
        progress=94,
        entity_count=len(entity_list),
        relationship_count=inserted_rels,
    )
    _recompute_and_store_3d_layout(workspace_id)

    final_stage = (
        f"Completed ({len(chunk_failures)} chunk skipped)"
        if chunk_failures
        else "Completed"
    )
    _update_doc(
        doc_id,
        status="completed",
        stage=final_stage,
        progress=100,
        chunk_count=total_chunk_count,
        entity_count=len(entity_list),
        relationship_count=inserted_rels,
        error_message=None,
    )


async def process_document_pipeline(
    doc_id: str,
    filename: str,
    raw_bytes: bytes,
    workspace_id: str = "default",
) -> None:
    """Full real ingestion pipeline: extract -> chunk -> embed -> resilient LLM graph extract -> persist."""
    try:
        _update_doc(
            doc_id,
            status="extracting",
            stage="Extracting text",
            progress=12,
        )
        text = extract_text(filename, raw_bytes)
        chunks = chunk_text(
            text,
            chunk_size=settings.chunk_size,
            overlap=settings.chunk_overlap,
        )
        if not chunks:
            raise ValueError(f"Document '{filename}' produced zero chunks.")

        def _on_embed_progress(done: int, total: int) -> None:
            pct = 18 + int((done / max(total, 1)) * 30)
            _update_doc(
                doc_id,
                status="embedding",
                stage=f"Embedding chunks ({done}/{total}) via {settings.ollama_embed_model}",
                progress=min(pct, 48),
                chunk_count=total,
            )

        _update_doc(
            doc_id,
            status="embedding",
            stage=f"Embedding chunks (0/{len(chunks)}) via {settings.ollama_embed_model}",
            progress=18,
            chunk_count=len(chunks),
        )
        chunk_embeddings = await ollama_client.embed_texts(
            [c.content for c in chunks],
            batch_size=settings.embed_batch_size,
            on_progress=_on_embed_progress,
        )
        if chunk_embeddings and len(chunk_embeddings[0]) != settings.embedding_dim:
            raise RuntimeError(
                f"Embedding dimension mismatch: expected {settings.embedding_dim}, got {len(chunk_embeddings[0])}."
            )

        chunk_ids: list[str] = [str(uuid.uuid4()) for _ in chunks]
        chunk_rows = [
            (cid, doc_id, chunk.index, chunk.content, chunk.char_start, chunk.char_end, emb)
            for cid, chunk, emb in zip(chunk_ids, chunks, chunk_embeddings, strict=True)
        ]
        with get_conn(register_pgvector=True) as conn:
            with conn.cursor() as cur:
                cur.executemany(
                    """
                    INSERT INTO document_chunks (id, document_id, chunk_index, content, char_start, char_end, embedding)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """,
                    chunk_rows,
                )

        await extract_graph_from_chunks(
            doc_id=doc_id,
            chunks_with_ids=[(cid, c.content) for cid, c in zip(chunk_ids, chunks, strict=True)],
            total_chunk_count=len(chunks),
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
