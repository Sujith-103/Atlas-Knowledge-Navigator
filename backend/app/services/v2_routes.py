from __future__ import annotations

import hmac
import json
import re
import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app.config import settings
from app.db import get_conn
from app.services.graph_analytics import (
    detect_communities,
    detect_knowledge_gaps,
    find_duplicate_candidates,
    normalize_token_set,
    shortest_path,
)
from app.services.ollama_client import normalize_entity_name, ollama_client
from app.services.pipeline import (
    _format_error,
    _recompute_and_store_3d_layout,
    _update_doc,
    extract_graph_from_chunks,
)

WORKSPACE_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")


def verify_api_key(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> None:
    expected = settings.api_key.strip()
    if not expected:
        return
    provided = ""
    if x_api_key:
        provided = x_api_key.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        provided = authorization[7:].strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing Atlas API key.")


def get_workspace(
    x_atlas_workspace: str | None = Header(default="default", alias="X-Atlas-Workspace"),
) -> str:
    ws = (x_atlas_workspace or "default").strip()
    if not WORKSPACE_RE.match(ws):
        raise HTTPException(
            status_code=400,
            detail="Invalid X-Atlas-Workspace header. Use 1-64 alphanumeric, dash, or underscore characters.",
        )
    return ws


def _parse_uuid(value: str, label: str = "ID") -> str:
    try:
        return str(uuid.UUID(value))
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid {label} format.") from exc


def _query_pgvector_similar_pairs(
    workspace_id: str,
    *,
    min_similarity: float,
    exclude_connected: bool = False,
    limit: int = 40,
) -> list[dict[str, Any]]:
    """Compute entity-pair cosine similarity inside PostgreSQL/pgvector without shipping vectors."""
    not_exists = (
        """
        AND NOT EXISTS (
            SELECT 1 FROM relationships r
            WHERE r.workspace_id = a.workspace_id
              AND (
                  (r.source_id = a.id AND r.target_id = b.id)
               OR (r.source_id = b.id AND r.target_id = a.id)
              )
        )
        """
        if exclude_connected
        else ""
    )
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT a.id AS a_id, a.label AS a_label,
                       b.id AS b_id, b.label AS b_label,
                       (1 - (a.embedding <=> b.embedding))::float AS similarity
                FROM entities a
                JOIN entities b
                  ON a.workspace_id = b.workspace_id
                 AND a.id < b.id
                WHERE a.workspace_id = %s
                  AND a.embedding IS NOT NULL
                  AND b.embedding IS NOT NULL
                  AND (1 - (a.embedding <=> b.embedding)) >= %s
                  {not_exists}
                ORDER BY similarity DESC
                LIMIT %s
                """,
                (workspace_id, min_similarity, limit),
            )
            return [dict(r) for r in cur.fetchall()]


_db_ready_until: float = 0.0


def _require_db() -> None:
    """Fast cached readiness guard to avoid doubling pool checkouts on parallel Studio requests."""
    import time
    from app.db import check_database

    global _db_ready_until
    now = time.monotonic()
    if now < _db_ready_until:
        return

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
    _db_ready_until = now + 45.0


router = APIRouter(
    prefix="/api/v2",
    tags=["v2"],
    dependencies=[Depends(verify_api_key)],
)


# ── Pydantic Request Models ──────────────────────────────────────────────────


class MergeEntitiesRequest(BaseModel):
    canonical_id: str = Field(min_length=1, max_length=128)
    duplicate_id: str = Field(min_length=1, max_length=128)
    reason: str = Field(default="manual", max_length=200)
    similarity: float | None = Field(default=None, ge=0.0, le=1.0)


class ExplorerQueryRequest(BaseModel):
    query: str = Field(min_length=1, max_length=600)
    source_id: str | None = Field(default=None, max_length=128)
    target_id: str | None = Field(default=None, max_length=128)


class CollectionCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=320)
    color: str = Field(default="#8B5CF6", pattern=r"^#[0-9A-Fa-f]{6}$")


class DocumentMetadataRequest(BaseModel):
    collection: str | None = Field(default=None, min_length=1, max_length=80)
    tags: list[str] | None = Field(default=None, max_length=20)


# ── Shared DB Loaders ────────────────────────────────────────────────────────


def _iso(val: Any) -> str | None:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.isoformat()
    return str(val)


def _split_csv(value: str | None) -> list[str]:
    if not value:
        return []
    return [part.strip() for part in value.split(",") if part.strip()]


def _parse_embedding(raw: Any) -> list[float] | None:
    if raw is None:
        return None
    if isinstance(raw, list):
        return [float(x) for x in raw]
    if hasattr(raw, "tolist"):
        return [float(x) for x in raw.tolist()]
    if isinstance(raw, str):
        s = raw.strip()
        if s.startswith("[") and s.endswith("]"):
            try:
                return [float(x) for x in s[1:-1].split(",") if x.strip()]
            except ValueError:
                return None
    return None


def _load_workspace_graph(
    workspace_id: str,
    *,
    node_types: list[str] | None = None,
    relation_types: list[str] | None = None,
    document_ids: list[str] | None = None,
    collection: str | None = None,
    cluster: str | None = None,
    min_confidence: float = 0.0,
    include_embeddings: bool = False,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    with get_conn(register_pgvector=include_embeddings) as conn:
        with conn.cursor() as cur:
            emb_col = ", e.embedding" if include_embeddings else ""
            cur.execute(
                f"""
                SELECT e.id, e.normalized_name, e.label, e.category, e.summary,
                       e.cluster, e.confidence, e.pos_x, e.pos_y, e.pos_z,
                       COALESCE(e.aliases, '{{}}') AS aliases,
                       COALESCE(e.original_labels, ARRAY[e.label]) AS original_labels,
                       COALESCE(array_agg(DISTINCT d.filename) FILTER (WHERE d.filename IS NOT NULL), '{{}}') AS source_docs,
                       COALESCE(array_agg(DISTINCT d.id::text) FILTER (WHERE d.id IS NOT NULL), '{{}}') AS doc_ids,
                       COALESCE(array_agg(DISTINCT d.collection) FILTER (WHERE d.collection IS NOT NULL), '{{}}') AS collections,
                       COUNT(DISTINCT ed.document_id) AS doc_count
                       {emb_col}
                FROM entities e
                LEFT JOIN entity_documents ed ON ed.entity_id = e.id
                LEFT JOIN documents d ON d.id = ed.document_id
                WHERE e.workspace_id = %s
                GROUP BY e.id
                ORDER BY doc_count DESC, e.label ASC
                """,
                (workspace_id,),
            )
            e_rows = cur.fetchall()

            cur.execute(
                """
                SELECT r.id, r.source_id, r.target_id, r.relation, r.evidence,
                       r.description, r.weight, r.confidence, r.document_id,
                       r.created_at, d.filename AS source_document,
                       d.collection AS document_collection
                FROM relationships r
                JOIN documents d ON d.id = r.document_id
                WHERE r.workspace_id = %s
                ORDER BY r.weight DESC, r.created_at DESC
                """,
                (workspace_id,),
            )
            r_rows = cur.fetchall()

    doc_filter = set(document_ids) if document_ids else None
    type_filter = {t.lower() for t in node_types} if node_types else None
    rel_filter = {t.lower() for t in relation_types} if relation_types else None
    cluster_filter = cluster.strip().lower() if cluster else None
    collection_filter = collection.strip().lower() if collection else None

    nodes: list[dict[str, Any]] = []
    allowed_node_ids: set[str] = set()
    for r in e_rows:
        conf = float(r["confidence"] if r["confidence"] is not None else 0.85)
        cat = (r["category"] or "concept").lower()
        cl = (r["cluster"] or "Extracted").strip()
        doc_ids_list = list(r["doc_ids"] or [])
        collections_list = list(r["collections"] or [])

        if conf < min_confidence:
            continue
        if type_filter and cat not in type_filter:
            continue
        if cluster_filter and cl.lower() != cluster_filter:
            continue
        if doc_filter and not (set(doc_ids_list) & doc_filter):
            continue
        if collection_filter and not any(c.lower() == collection_filter for c in collections_list):
            continue

        node_obj: dict[str, Any] = {
            "id": r["id"],
            "normalized_name": r["normalized_name"],
            "label": r["label"],
            "category": r["category"] or "concept",
            "summary": r["summary"] or "",
            "keyInsights": [],
            "documentsIndexed": max(int(r["doc_count"] or 0), 0),
            "confidence": round(conf, 3),
            "cluster": cl,
            "position": {
                "x": float(r["pos_x"]),
                "y": float(r["pos_y"]),
                "z": float(r["pos_z"]),
            },
            "sourceDocuments": list(r["source_docs"] or []),
            "documentIds": doc_ids_list,
            "collections": collections_list,
            "aliases": list(r["aliases"] or []),
            "originalLabels": list(r["original_labels"] or [r["label"]]),
        }
        if include_embeddings:
            node_obj["embedding"] = _parse_embedding(r.get("embedding"))
        nodes.append(node_obj)
        allowed_node_ids.add(r["id"])

    edges: list[dict[str, Any]] = []
    for r in r_rows:
        if r["source_id"] not in allowed_node_ids or r["target_id"] not in allowed_node_ids:
            continue
        r_conf = float(r["confidence"] if r["confidence"] is not None else (r["weight"] or 0.85))
        if r_conf < min_confidence:
            continue
        if rel_filter and (r["relation"] or "").lower() not in rel_filter:
            continue
        if doc_filter and str(r["document_id"]) not in doc_filter:
            continue
        if collection_filter and (r["document_collection"] or "").lower() != collection_filter:
            continue

        edges.append(
            {
                "id": r["id"],
                "source": r["source_id"],
                "target": r["target_id"],
                "relation": r["relation"],
                "weight": float(r["weight"] if r["weight"] is not None else 0.8),
                "confidence": round(r_conf, 3),
                "description": r["description"] or "",
                "evidence": r["evidence"] or None,
                "document_id": str(r["document_id"]),
                "source_document": r["source_document"],
                "created_at": _iso(r["created_at"]),
            }
        )

    return nodes, edges


def _doc_row_to_v2(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "filename": row["filename"],
        "content_type": row["content_type"],
        "file_size": row["file_size"],
        "status": row["status"],
        "stage": row["stage"],
        "progress": row["progress"],
        "chunk_count": row["chunk_count"],
        "entity_count": row["entity_count"],
        "relationship_count": row["relationship_count"],
        "error_message": row["error_message"],
        "collection": row.get("collection") or "General",
        "tags": list(row.get("tags") or []),
        "version": int(row.get("version") or 1),
        "content_hash": row.get("content_hash"),
        "workspace_id": row.get("workspace_id") or "default",
        "previous_version_id": str(row["previous_version_id"]) if row.get("previous_version_id") else None,
        "created_at": _iso(row["created_at"]),
        "updated_at": _iso(row["updated_at"]),
    }


def _match_entities_in_text(text: str, nodes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    lowered = text.lower()
    query_tokens = normalize_token_set(text)
    scored: list[tuple[int, dict[str, Any]]] = []
    for n in nodes:
        candidates = [n["label"], *(n.get("aliases") or [])]
        best = 0
        for cand in candidates:
            c_low = cand.strip().lower()
            if not c_low:
                continue
            if len(c_low) >= 2 and re.search(rf"\b{re.escape(c_low)}\b", lowered):
                best = max(best, 100 + len(c_low))
            elif len(c_low) >= 4 and c_low in lowered:
                best = max(best, 70 + len(c_low))
            else:
                toks = normalize_token_set(c_low)
                if toks and query_tokens:
                    overlap = len(toks & query_tokens)
                    if overlap > 0 and overlap / len(toks) >= 0.5:
                        best = max(best, overlap * 25)
        if best > 0:
            scored.append((best, n))
    scored.sort(key=lambda item: (-item[0], item[1]["label"]))
    return [item[1] for item in scored]


# ── Graph & Provenance Endpoints ─────────────────────────────────────────────


@router.get("/graph")
async def get_v2_graph(
    node_types: str | None = Query(default=None),
    relation_types: str | None = Query(default=None),
    document_ids: str | None = Query(default=None),
    collection: str | None = Query(default=None),
    cluster: str | None = Query(default=None),
    min_confidence: float = Query(default=0.0, ge=0.0, le=1.0),
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    parsed_node_types = _split_csv(node_types)
    parsed_rel_types = _split_csv(relation_types)
    parsed_doc_ids = _split_csv(document_ids)
    has_filters = bool(
        parsed_node_types
        or parsed_rel_types
        or parsed_doc_ids
        or collection
        or cluster
        or min_confidence > 0.0
    )
    nodes, edges = _load_workspace_graph(
        workspace_id,
        node_types=parsed_node_types,
        relation_types=parsed_rel_types,
        document_ids=parsed_doc_ids,
        collection=collection,
        cluster=cluster,
        min_confidence=min_confidence,
    )
    # Build facet options across full workspace (avoid duplicate DB hit when unfiltered)
    if has_filters:
        all_nodes, all_edges = _load_workspace_graph(workspace_id)
    else:
        all_nodes, all_edges = nodes, edges
    facets = {
        "node_types": sorted({n["category"] for n in all_nodes}),
        "relation_types": sorted({e["relation"] for e in all_edges}),
        "clusters": sorted({n["cluster"] for n in all_nodes}),
        "collections": sorted({c for n in all_nodes for c in n.get("collections", [])}),
    }
    return {
        "source": "live",
        "workspace_id": workspace_id,
        "nodes": nodes,
        "edges": edges,
        "facets": facets,
    }


@router.get("/relationships/{rel_id}")
async def inspect_relationship(
    rel_id: str,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT r.id, r.source_id, r.target_id, r.relation,
                       r.description, r.evidence, r.weight, r.confidence,
                       r.document_id, r.created_at,
                       s.label AS source_label, s.category AS source_category, s.cluster AS source_cluster,
                       t.label AS target_label, t.category AS target_category, t.cluster AS target_cluster,
                       d.filename AS source_document, d.collection AS document_collection,
                       d.version AS document_version
                FROM relationships r
                JOIN entities s ON s.id = r.source_id
                JOIN entities t ON t.id = r.target_id
                JOIN documents d ON d.id = r.document_id
                WHERE r.id = %s AND r.workspace_id = %s
                """,
                (rel_id, workspace_id),
            )
            row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Relationship not found in workspace.")

    return {
        "id": row["id"],
        "source": {
            "id": row["source_id"],
            "label": row["source_label"],
            "category": row["source_category"],
            "cluster": row["source_cluster"],
        },
        "target": {
            "id": row["target_id"],
            "label": row["target_label"],
            "category": row["target_category"],
            "cluster": row["target_cluster"],
        },
        "relation": row["relation"],
        "description": row["description"] or "",
        "confidence": round(float(row["confidence"] if row["confidence"] is not None else row["weight"]), 3),
        "weight": round(float(row["weight"]), 3),
        "evidence": row["evidence"] or None,
        "document_id": str(row["document_id"]),
        "source_document": row["source_document"],
        "document_collection": row["document_collection"] or "General",
        "document_version": int(row["document_version"] or 1),
        "extracted_at": _iso(row["created_at"]),
    }


# ── Entity Resolution (Duplicates, Merge & Separate) ─────────────────────────


@router.get("/entities/duplicates")
async def get_duplicate_entities(
    min_score: float = Query(default=0.62, ge=0.3, le=1.0),
    limit: int = Query(default=25, ge=1, le=100),
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    nodes, _ = _load_workspace_graph(workspace_id, include_embeddings=False)
    pair_rows = _query_pgvector_similar_pairs(
        workspace_id,
        min_similarity=0.65,
        exclude_connected=False,
        limit=120,
    )
    semantic_pairs = {
        frozenset((r["a_id"], r["b_id"])): float(r["similarity"])
        for r in pair_rows
    }
    candidates = find_duplicate_candidates(
        nodes,
        min_score=min_score,
        limit=limit,
        semantic_pairs=semantic_pairs,
    )
    return {
        "workspace_id": workspace_id,
        "candidate_count": len(candidates),
        "candidates": candidates,
        "similarity_engine": "pgvector_sql",
        "note": "No entities are auto-merged solely by name similarity. Review and confirm merges manually.",
    }


@router.get("/entities/merges")
async def list_entity_merges(
    workspace_id: str = Depends(get_workspace),
) -> list[dict[str, Any]]:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT m.id, m.canonical_entity_id, e.label AS canonical_label,
                       m.merged_entity_id, m.merged_label, m.reason, m.similarity,
                       m.created_at
                FROM entity_merges m
                LEFT JOIN entities e ON e.id = m.canonical_entity_id
                WHERE m.workspace_id = %s
                ORDER BY m.created_at DESC
                """,
                (workspace_id,),
            )
            rows = cur.fetchall()
    return [
        {
            "id": str(r["id"]),
            "canonical_entity_id": r["canonical_entity_id"],
            "canonical_label": r["canonical_label"] or r["canonical_entity_id"],
            "merged_entity_id": r["merged_entity_id"],
            "merged_label": r["merged_label"],
            "reason": r["reason"],
            "similarity": r["similarity"],
            "created_at": _iso(r["created_at"]),
        }
        for r in rows
    ]


@router.post("/entities/merge")
async def merge_entities(
    payload: MergeEntitiesRequest,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    if payload.canonical_id == payload.duplicate_id:
        raise HTTPException(status_code=400, detail="Cannot merge an entity with itself.")

    merge_id = str(uuid.uuid4())
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, normalized_name, label, category, summary, cluster, confidence, pos_x, pos_y, pos_z, aliases, original_labels FROM entities WHERE id = %s AND workspace_id = %s",
                (payload.canonical_id, workspace_id),
            )
            canonical = cur.fetchone()
            cur.execute(
                "SELECT id, normalized_name, label, category, summary, cluster, confidence, pos_x, pos_y, pos_z, aliases, original_labels FROM entities WHERE id = %s AND workspace_id = %s",
                (payload.duplicate_id, workspace_id),
            )
            dup = cur.fetchone()

            if not canonical or not dup:
                raise HTTPException(status_code=404, detail="Both entities must exist in the workspace.")

            cur.execute(
                """
                SELECT ed.document_id::text, ed.mention_count
                FROM entity_documents ed
                JOIN documents d ON d.id = ed.document_id
                WHERE ed.entity_id = %s AND d.workspace_id = %s
                """,
                (payload.duplicate_id, workspace_id),
            )
            dup_docs = [dict(r) for r in cur.fetchall()]

            cur.execute(
                """
                SELECT ec.chunk_id::text
                FROM entity_chunks ec
                JOIN document_chunks c ON c.id = ec.chunk_id
                JOIN documents d ON d.id = c.document_id
                WHERE ec.entity_id = %s AND d.workspace_id = %s
                """,
                (payload.duplicate_id, workspace_id),
            )
            dup_chunks = [r["chunk_id"] for r in cur.fetchall()]

            cur.execute(
                """
                SELECT id, source_id, target_id, relation, description, evidence, weight, confidence, document_id::text
                FROM relationships
                WHERE (source_id = %s OR target_id = %s) AND workspace_id = %s
                """,
                (payload.duplicate_id, payload.duplicate_id, workspace_id),
            )
            dup_rels = [dict(r) for r in cur.fetchall()]

            snapshot = {
                "entity": {
                    "id": dup["id"],
                    "normalized_name": dup["normalized_name"],
                    "label": dup["label"],
                    "category": dup["category"],
                    "summary": dup["summary"],
                    "cluster": dup["cluster"],
                    "confidence": float(dup["confidence"]),
                    "pos_x": float(dup["pos_x"]),
                    "pos_y": float(dup["pos_y"]),
                    "pos_z": float(dup["pos_z"]),
                    "aliases": list(dup["aliases"] or []),
                    "original_labels": list(dup["original_labels"] or [dup["label"]]),
                },
                "entity_documents": dup_docs,
                "entity_chunks": dup_chunks,
                "relationships": dup_rels,
            }

            new_aliases = sorted(
                {
                    *(canonical["aliases"] or []),
                    *(dup["aliases"] or []),
                    dup["label"],
                }
                - {canonical["label"]}
            )
            new_orig = sorted(
                {
                    *(canonical["original_labels"] or [canonical["label"]]),
                    *(dup["original_labels"] or [dup["label"]]),
                }
            )
            best_summary = (
                dup["summary"]
                if len(dup["summary"] or "") > len(canonical["summary"] or "")
                else canonical["summary"]
            )
            cur.execute(
                """
                UPDATE entities
                SET aliases = %s,
                    original_labels = %s,
                    summary = %s,
                    confidence = GREATEST(confidence, %s),
                    updated_at = NOW()
                WHERE id = %s
                """,
                (
                    new_aliases,
                    new_orig,
                    best_summary,
                    float(dup["confidence"]),
                    payload.canonical_id,
                ),
            )

            # Merge entity_documents preserving all source doc links
            for d_link in dup_docs:
                cur.execute(
                    """
                    INSERT INTO entity_documents (entity_id, document_id, mention_count)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (entity_id, document_id) DO UPDATE SET
                        mention_count = entity_documents.mention_count + EXCLUDED.mention_count
                    """,
                    (payload.canonical_id, d_link["document_id"], d_link["mention_count"]),
                )

            # Merge entity_chunks
            for cid in dup_chunks:
                cur.execute(
                    """
                    INSERT INTO entity_chunks (entity_id, chunk_id)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING
                    """,
                    (payload.canonical_id, cid),
                )

            # Rewrite relationships safely (avoid self-loops & unique collisions)
            rewritten = 0
            for rel in dup_rels:
                new_src = payload.canonical_id if rel["source_id"] == payload.duplicate_id else rel["source_id"]
                new_tgt = payload.canonical_id if rel["target_id"] == payload.duplicate_id else rel["target_id"]
                if new_src == new_tgt:
                    continue
                cur.execute(
                    """
                    SELECT 1 FROM relationships
                    WHERE source_id = %s AND target_id = %s AND relation = %s AND document_id = %s
                    """,
                    (new_src, new_tgt, rel["relation"], rel["document_id"]),
                )
                if cur.fetchone():
                    continue
                cur.execute(
                    """
                    UPDATE relationships
                    SET source_id = %s, target_id = %s
                    WHERE id = %s
                    """,
                    (new_src, new_tgt, rel["id"]),
                )
                rewritten += 1

            # Delete duplicate entity (cascades remaining old links) and record reversible snapshot
            cur.execute(
                "DELETE FROM entities WHERE id = %s AND workspace_id = %s",
                (payload.duplicate_id, workspace_id),
            )
            cur.execute(
                """
                INSERT INTO entity_merges (
                    id, workspace_id, canonical_entity_id, merged_entity_id,
                    merged_label, original_snapshot, reason, similarity
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s)
                """,
                (
                    merge_id,
                    workspace_id,
                    payload.canonical_id,
                    payload.duplicate_id,
                    dup["label"],
                    json.dumps(snapshot),
                    payload.reason,
                    payload.similarity,
                ),
            )

    _recompute_and_store_3d_layout(workspace_id)
    return {
        "merge_id": merge_id,
        "canonical_entity_id": payload.canonical_id,
        "merged_entity_id": payload.duplicate_id,
        "merged_label": dup["label"],
        "aliases": new_aliases,
        "relationships_rewritten": rewritten,
    }


@router.post("/entities/separate/{merge_id}")
async def separate_entity(
    merge_id: str,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    valid_merge_id = _parse_uuid(merge_id, "merge ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM entity_merges WHERE id = %s AND workspace_id = %s",
                (valid_merge_id, workspace_id),
            )
            merge_row = cur.fetchone()
            if not merge_row:
                raise HTTPException(status_code=404, detail="Merge record not found.")

            snapshot = merge_row["original_snapshot"]
            if isinstance(snapshot, str):
                snapshot = json.loads(snapshot)
            ent = snapshot["entity"]
            canonical_id = merge_row["canonical_entity_id"]

            # Ensure unique (workspace_id, normalized_name)
            cur.execute(
                "SELECT id FROM entities WHERE workspace_id = %s AND normalized_name = %s",
                (workspace_id, ent["normalized_name"]),
            )
            if cur.fetchone():
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot restore '{ent['label']}': another entity already uses normalized name '{ent['normalized_name']}'.",
                )

            cur.execute(
                """
                INSERT INTO entities (
                    id, normalized_name, label, category, summary, cluster, confidence,
                    pos_x, pos_y, pos_z, aliases, original_labels, workspace_id
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    ent["id"],
                    ent["normalized_name"],
                    ent["label"],
                    ent["category"],
                    ent["summary"],
                    ent["cluster"],
                    ent["confidence"],
                    ent["pos_x"],
                    ent["pos_y"],
                    ent["pos_z"],
                    ent.get("aliases", []),
                    ent.get("original_labels", [ent["label"]]),
                    workspace_id,
                ),
            )

            for d_link in snapshot.get("entity_documents", []):
                cur.execute(
                    "SELECT 1 FROM documents WHERE id = %s",
                    (d_link["document_id"],),
                )
                if cur.fetchone():
                    cur.execute(
                        """
                        INSERT INTO entity_documents (entity_id, document_id, mention_count)
                        VALUES (%s, %s, %s)
                        ON CONFLICT DO NOTHING
                        """,
                        (ent["id"], d_link["document_id"], d_link["mention_count"]),
                    )

            for cid in snapshot.get("entity_chunks", []):
                cur.execute("SELECT 1 FROM document_chunks WHERE id = %s", (cid,))
                if cur.fetchone():
                    cur.execute(
                        "INSERT INTO entity_chunks (entity_id, chunk_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        (ent["id"], cid),
                    )

            restored_rels = 0
            for rel in snapshot.get("relationships", []):
                # Verify both endpoints and doc still exist
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM entities WHERE id IN (%s, %s)",
                    (rel["source_id"], rel["target_id"]),
                )
                if cur.fetchone()["cnt"] < 2:
                    continue
                cur.execute("SELECT 1 FROM documents WHERE id = %s", (rel["document_id"],))
                if not cur.fetchone():
                    continue
                cur.execute("DELETE FROM relationships WHERE id = %s", (rel["id"],))
                cur.execute(
                    """
                    INSERT INTO relationships (
                        id, source_id, target_id, relation, description, evidence,
                        weight, confidence, document_id, workspace_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (source_id, target_id, relation, document_id) DO NOTHING
                    """,
                    (
                        rel["id"],
                        rel["source_id"],
                        rel["target_id"],
                        rel["relation"],
                        rel.get("description", ""),
                        rel.get("evidence", ""),
                        rel.get("weight", 0.8),
                        rel.get("confidence", 0.85),
                        rel["document_id"],
                        workspace_id,
                    ),
                )
                restored_rels += 1

            # Remove restored label from canonical aliases list
            cur.execute("SELECT aliases, original_labels FROM entities WHERE id = %s", (canonical_id,))
            can_row = cur.fetchone()
            if can_row:
                trimmed_aliases = [a for a in (can_row["aliases"] or []) if a != ent["label"]]
                trimmed_orig = [a for a in (can_row["original_labels"] or []) if a != ent["label"]]
                cur.execute(
                    "UPDATE entities SET aliases = %s, original_labels = %s, updated_at = NOW() WHERE id = %s",
                    (trimmed_aliases, trimmed_orig, canonical_id),
                )

            cur.execute(
                "DELETE FROM entity_merges WHERE id = %s AND workspace_id = %s",
                (valid_merge_id, workspace_id),
            )

    # Refresh embedding best-effort if Ollama is reachable
    try:
        embs = await ollama_client.embed_texts([f"{ent['label']}: {ent['summary']}"], batch_size=1)
        if embs and len(embs[0]) == settings.embedding_dim:
            with get_conn(register_pgvector=True) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "UPDATE entities SET embedding = %s WHERE id = %s AND workspace_id = %s",
                        (embs[0], ent["id"], workspace_id),
                    )
    except Exception as exc:
        import logging

        logging.getLogger(__name__).debug("Best-effort embedding refresh skipped: %s", exc)

    _recompute_and_store_3d_layout(workspace_id)
    return {
        "restored_entity_id": ent["id"],
        "restored_label": ent["label"],
        "relationships_restored": restored_rels,
    }


# ── Clustering, Path Finding & Knowledge Gaps ────────────────────────────────


@router.get("/clusters")
async def get_clusters(
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    nodes, edges = _load_workspace_graph(workspace_id)
    result = detect_communities(nodes, edges)
    return {"workspace_id": workspace_id, **result}


@router.get("/path")
async def get_shortest_path(
    source: str = Query(min_length=1, max_length=128),
    target: str = Query(min_length=1, max_length=128),
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    nodes, edges = _load_workspace_graph(workspace_id)
    return shortest_path(nodes, edges, source, target)


@router.get("/gaps")
async def get_knowledge_gaps(
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    nodes, edges = _load_workspace_graph(workspace_id, include_embeddings=False)
    pair_rows = _query_pgvector_similar_pairs(
        workspace_id,
        min_similarity=0.72,
        exclude_connected=True,
        limit=12,
    )
    suggestions = [
        {
            "source_id": r["a_id"],
            "source_label": r["a_label"],
            "target_id": r["b_id"],
            "target_label": r["b_label"],
            "similarity": round(float(r["similarity"]), 3),
            "kind": "algorithmic_suggestion",
            "disclaimer": "Algorithmic similarity suggestion — not yet verified by an extracted relationship.",
        }
        for r in pair_rows
    ]
    result = detect_knowledge_gaps(
        nodes,
        edges,
        precomputed_suggestions=suggestions,
    )
    return {
        "workspace_id": workspace_id,
        "experimental": True,
        "similarity_engine": "pgvector_sql",
        **result,
    }


# ── AI Graph Explorer (Real Graph + pgvector Queries) ────────────────────────


@router.post("/explorer/query")
async def explorer_query(
    payload: ExplorerQueryRequest,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    q = payload.query.strip()
    q_low = q.lower()
    nodes, edges = _load_workspace_graph(workspace_id)
    node_map = {n["id"]: n for n in nodes}

    # Intent 1: Explicit source_id + target_id OR "what connects X and Y" / "shortest path"
    is_path_intent = bool(
        (payload.source_id and payload.target_id)
        or any(phrase in q_low for phrase in ("what connects", "shortest connection", "shortest path", "path between", "connects "))
    )
    if is_path_intent:
        src_node = node_map.get(payload.source_id) if payload.source_id else None
        tgt_node = node_map.get(payload.target_id) if payload.target_id else None
        if not src_node or not tgt_node:
            matched = _match_entities_in_text(q, nodes)
            if len(matched) >= 2:
                src_node = src_node or matched[0]
                tgt_node = tgt_node or next((m for m in matched[1:] if m["id"] != src_node["id"]), None)
        if src_node and tgt_node:
            path = shortest_path(nodes, edges, src_node["id"], tgt_node["id"])
            if path["found"]:
                chain = " → ".join(node_map[nid]["label"] for nid in path["node_ids"] if nid in node_map)
                citations = [
                    {
                        "kind": "relationship",
                        "id": s["edge_id"],
                        "label": f"{s['from_label']} —[{s['relation']}]→ {s['to_label']}",
                        "snippet": s["evidence"] or "Verified graph relationship.",
                    }
                    for s in path["steps"]
                ]
                return {
                    "intent": "path",
                    "query": q,
                    "explanation": f"Found a {path['hops']}-hop path connecting {src_node['label']} and {tgt_node['label']}: {chain}.",
                    "node_ids": path["node_ids"],
                    "edge_ids": path["edge_ids"],
                    "path": path,
                    "citations": citations,
                    "focus_node_id": src_node["id"],
                    "grounded": True,
                }
            return {
                "intent": "path",
                "query": q,
                "explanation": f"No verified relationship path currently connects {src_node['label']} and {tgt_node['label']} in this workspace.",
                "node_ids": [src_node["id"], tgt_node["id"]],
                "edge_ids": [],
                "path": path,
                "citations": [],
                "focus_node_id": src_node["id"],
                "grounded": True,
            }

    # Intent 2: Shared across multiple documents
    if any(p in q_low for p in ("multiple documents", "shared across", "cross-document", "cross document", "more than one document")):
        shared = [n for n in nodes if int(n.get("documentsIndexed", 0)) > 1]
        if shared:
            shared_ids = {n["id"] for n in shared}
            shared_edges = [e["id"] for e in edges if e["source"] in shared_ids or e["target"] in shared_ids]
            return {
                "intent": "cross_document",
                "query": q,
                "explanation": f"Found {len(shared)} concept(s) referenced across multiple indexed documents: {', '.join(n['label'] for n in shared[:8])}.",
                "node_ids": [n["id"] for n in shared],
                "edge_ids": shared_edges,
                "citations": [
                    {
                        "kind": "entity",
                        "id": n["id"],
                        "label": n["label"],
                        "snippet": f"Appears in {n['documentsIndexed']} documents: {', '.join(n['sourceDocuments'])}",
                    }
                    for n in shared[:12]
                ],
                "focus_node_id": shared[0]["id"],
                "grounded": True,
            }
        doc_count = len({d for n in nodes for d in n.get("documentIds", [])})
        return {
            "intent": "cross_document",
            "query": q,
            "explanation": f"No concepts are shared across multiple documents yet (currently {doc_count} indexed document(s) in this workspace). Upload additional documents to detect cross-document links.",
            "node_ids": [],
            "edge_ids": [],
            "citations": [],
            "focus_node_id": None,
            "grounded": True,
        }

    # Intent 3: Which documents discuss X?
    if any(p in q_low for p in ("which documents", "what documents", "documents discuss", "documents mention", "where is")):
        matched = _match_entities_in_text(q, nodes)
        term_match = re.sub(r"^(which|what)\s+documents\s+(discuss|mention|cover|about)\s+", "", q_low).strip(" ?.!")
        doc_hits: list[dict[str, Any]] = []
        chunk_node_ids: set[str] = {m["id"] for m in matched}
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                if term_match:
                    cur.execute(
                        """
                        SELECT d.id::text, d.filename, d.collection, c.chunk_index, c.content,
                               COALESCE(array_agg(DISTINCT ec.entity_id) FILTER (WHERE ec.entity_id IS NOT NULL), '{}') AS entity_ids
                        FROM document_chunks c
                        JOIN documents d ON d.id = c.document_id
                        LEFT JOIN entity_chunks ec ON ec.chunk_id = c.id
                        WHERE d.workspace_id = %s AND c.content ILIKE %s
                        GROUP BY d.id, c.id
                        LIMIT 8
                        """,
                        (workspace_id, f"%{term_match}%"),
                    )
                    for r in cur.fetchall():
                        doc_hits.append(dict(r))
                        chunk_node_ids.update(r["entity_ids"] or [])
        citations = [
            {
                "kind": "document_chunk",
                "id": h["id"],
                "label": f"{h['filename']} (chunk #{h['chunk_index']})",
                "snippet": (h["content"] or "")[:200],
            }
            for h in doc_hits
        ]
        for m in matched:
            if m["sourceDocuments"]:
                citations.append(
                    {
                        "kind": "entity",
                        "id": m["id"],
                        "label": m["label"],
                        "snippet": f"Extracted from: {', '.join(m['sourceDocuments'])}",
                    }
                )
        doc_names = sorted({h["filename"] for h in doc_hits} | {d for m in matched for d in m["sourceDocuments"]})
        if doc_names:
            return {
                "intent": "documents",
                "query": q,
                "explanation": f"Found {len(doc_names)} matching document(s): {', '.join(doc_names[:6])}.",
                "node_ids": list(chunk_node_ids),
                "edge_ids": [e["id"] for e in edges if e["source"] in chunk_node_ids and e["target"] in chunk_node_ids],
                "citations": citations[:10],
                "focus_node_id": matched[0]["id"] if matched else (next(iter(chunk_node_ids), None)),
                "grounded": True,
            }
        return {
            "intent": "documents",
            "query": q,
            "explanation": f"No indexed documents or chunks matched '{term_match or q}'.",
            "node_ids": [],
            "edge_ids": [],
            "citations": [],
            "focus_node_id": None,
            "grounded": True,
        }

    # Intent 4: "related to X" neighborhood traversal
    if any(p in q_low for p in ("related to", "connected to", "neighbors of", "show all concepts")):
        matched = _match_entities_in_text(q, nodes)
        if matched:
            seed = matched[0]
            hop1: set[str] = {seed["id"]}
            active_edges: list[dict[str, Any]] = []
            for e in edges:
                if e["source"] == seed["id"] or e["target"] == seed["id"]:
                    hop1.add(e["source"])
                    hop1.add(e["target"])
                    active_edges.append(e)
            labels = [node_map[nid]["label"] for nid in hop1 if nid != seed["id"] and nid in node_map]
            return {
                "intent": "neighbors",
                "query": q,
                "explanation": (
                    f"{seed['label']} connects directly to {len(labels)} concept(s): {', '.join(labels[:10])}."
                    if labels
                    else f"{seed['label']} exists in the graph but currently has no direct relationship edges."
                ),
                "node_ids": list(hop1),
                "edge_ids": [e["id"] for e in active_edges],
                "citations": [
                    {
                        "kind": "relationship",
                        "id": e["id"],
                        "label": f"{node_map[e['source']]['label']} —[{e['relation']}]→ {node_map[e['target']]['label']}",
                        "snippet": e.get("evidence") or f"Source: {e['source_document']}",
                    }
                    for e in active_edges[:10]
                ],
                "focus_node_id": seed["id"],
                "grounded": True,
            }

    # Intent 5: Hybrid pgvector semantic search + graph entity linking
    matched_entities = _match_entities_in_text(q, nodes)
    node_ids: set[str] = {m["id"] for m in matched_entities[:6]}
    citations: list[dict[str, Any]] = []
    search_mode = "lexical"

    try:
        embs = await ollama_client.embed_texts([q], batch_size=1)
        if embs and len(embs[0]) == settings.embedding_dim:
            search_mode = "pgvector"
            q_vec = embs[0]
            with get_conn(register_pgvector=True) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT c.id::text AS chunk_id, d.filename, c.chunk_index, c.content,
                               1 - (c.embedding <=> %s::vector) AS similarity,
                               COALESCE(array_agg(DISTINCT ec.entity_id) FILTER (WHERE ec.entity_id IS NOT NULL), '{}') AS entity_ids
                        FROM document_chunks c
                        JOIN documents d ON d.id = c.document_id
                        LEFT JOIN entity_chunks ec ON ec.chunk_id = c.id
                        WHERE d.workspace_id = %s AND c.embedding IS NOT NULL
                        GROUP BY c.id, d.filename
                        ORDER BY c.embedding <=> %s::vector ASC
                        LIMIT 6
                        """,
                        (q_vec, workspace_id, q_vec),
                    )
                    rows = cur.fetchall()
            for r in rows:
                sim = max(0.0, min(1.0, float(r["similarity"])))
                citations.append(
                    {
                        "kind": "document_chunk",
                        "id": r["chunk_id"],
                        "label": f"{r['filename']} (chunk #{r['chunk_index']}, {round(sim * 100)}% match)",
                        "snippet": (r["content"] or "")[:200],
                    }
                )
                node_ids.update(r["entity_ids"] or [])
    except Exception:
        # Clean fallback to SQL keyword matching if Ollama is unavailable
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT c.id::text AS chunk_id, d.filename, c.chunk_index, c.content
                    FROM document_chunks c
                    JOIN documents d ON d.id = c.document_id
                    WHERE d.workspace_id = %s AND c.content ILIKE %s
                    LIMIT 5
                    """,
                    (workspace_id, f"%{q[:80]}%"),
                )
                for r in cur.fetchall():
                    citations.append(
                        {
                            "kind": "document_chunk",
                            "id": r["chunk_id"],
                            "label": f"{r['filename']} (chunk #{r['chunk_index']})",
                            "snippet": (r["content"] or "")[:200],
                        }
                    )

    edge_ids = [e["id"] for e in edges if e["source"] in node_ids or e["target"] in node_ids]
    focus = matched_entities[0]["id"] if matched_entities else (next(iter(node_ids), None))
    matched_labels = [node_map[nid]["label"] for nid in list(node_ids)[:8] if nid in node_map]
    explanation = (
        f"Executed {search_mode} retrieval and found {len(node_ids)} related node(s) ({', '.join(matched_labels) or 'none directly linked'}) and {len(citations)} source citation(s)."
        if (node_ids or citations)
        else f"No matching entities or passages were found for '{q}' in this workspace."
    )
    return {
        "intent": search_mode,
        "query": q,
        "explanation": explanation,
        "node_ids": list(node_ids),
        "edge_ids": edge_ids,
        "citations": citations[:10],
        "focus_node_id": focus,
        "grounded": True,
    }


# ── Collections, Document Versioning & Safe Reprocessing ─────────────────────


@router.get("/collections")
async def list_collections(
    workspace_id: str = Depends(get_workspace),
) -> list[dict[str, Any]]:
    _require_db()
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, name, description, color, created_at
                FROM collections
                WHERE workspace_id = %s
                ORDER BY name ASC
                """,
                (workspace_id,),
            )
            explicit = {r["name"]: dict(r) for r in cur.fetchall()}

            cur.execute(
                """
                SELECT COALESCE(collection, 'General') AS name, COUNT(*) AS doc_count
                FROM documents
                WHERE workspace_id = %s
                GROUP BY COALESCE(collection, 'General')
                """,
                (workspace_id,),
            )
            counts = {r["name"]: int(r["doc_count"]) for r in cur.fetchall()}

    all_names = sorted(set(explicit.keys()) | set(counts.keys()) | {"General"})
    out = []
    for name in all_names:
        meta = explicit.get(name)
        out.append(
            {
                "id": str(meta["id"]) if meta else f"implicit:{name.lower()}",
                "name": name,
                "description": meta["description"] if meta else "",
                "color": meta["color"] if meta else "#8B5CF6",
                "document_count": counts.get(name, 0),
                "created_at": _iso(meta["created_at"]) if meta else None,
            }
        )
    return out


@router.post("/collections")
async def upsert_collection(
    payload: CollectionCreateRequest,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    col_id = str(uuid.uuid4())
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO collections (id, workspace_id, name, description, color)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (workspace_id, name) DO UPDATE SET
                    description = EXCLUDED.description,
                    color = EXCLUDED.color
                RETURNING *
                """,
                (col_id, workspace_id, payload.name.strip(), payload.description.strip(), payload.color),
            )
            row = cur.fetchone()
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "description": row["description"],
        "color": row["color"],
        "created_at": _iso(row["created_at"]),
    }


@router.delete("/collections/{collection_id}", status_code=204)
async def delete_collection(
    collection_id: str,
    workspace_id: str = Depends(get_workspace),
) -> None:
    _require_db()
    valid_col_id = _parse_uuid(collection_id, "collection ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM collections WHERE id = %s AND workspace_id = %s RETURNING name",
                (valid_col_id, workspace_id),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Collection not found.")
            cur.execute(
                "UPDATE documents SET collection = 'General', updated_at = NOW() WHERE workspace_id = %s AND collection = %s",
                (workspace_id, row["name"]),
            )


@router.get("/documents")
async def list_v2_documents(
    collection: str | None = Query(default=None),
    tag: str | None = Query(default=None),
    workspace_id: str = Depends(get_workspace),
) -> list[dict[str, Any]]:
    _require_db()
    clauses = ["workspace_id = %s"]
    params: list[Any] = [workspace_id]
    if collection:
        clauses.append("collection = %s")
        params.append(collection)
    if tag:
        clauses.append("%s = ANY(tags)")
        params.append(tag.strip().lower())

    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT * FROM documents WHERE {' AND '.join(clauses)} ORDER BY created_at DESC",
                params,
            )
            return [_doc_row_to_v2(r) for r in cur.fetchall()]


@router.patch("/documents/{doc_id}/metadata")
async def update_document_metadata(
    doc_id: str,
    payload: DocumentMetadataRequest,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    valid_doc_id = _parse_uuid(doc_id, "document ID")
    sets = ["updated_at = NOW()"]
    params: list[Any] = []
    if payload.collection is not None:
        sets.append("collection = %s")
        params.append(payload.collection.strip())
    if payload.tags is not None:
        cleaned_tags = sorted({normalize_entity_name(t) for t in payload.tags if t.strip()})
        sets.append("tags = %s")
        params.append(cleaned_tags)
    if len(sets) == 1:
        raise HTTPException(status_code=400, detail="Provide collection or tags to update.")
    params.extend([valid_doc_id, workspace_id])

    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE documents SET {', '.join(sets)} WHERE id = %s AND workspace_id = %s RETURNING *",
                params,
            )
            row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Document not found in workspace.")
    return _doc_row_to_v2(row)


async def _run_reprocess_task(doc_id: str, workspace_id: str) -> None:
    try:
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id, content FROM document_chunks WHERE document_id = %s ORDER BY chunk_index ASC",
                    (doc_id,),
                )
                rows = cur.fetchall()
                # Clear relationships/links exclusively from this doc before re-extraction
                cur.execute("DELETE FROM relationships WHERE document_id = %s AND workspace_id = %s", (doc_id, workspace_id))
                cur.execute("DELETE FROM entity_documents WHERE document_id = %s", (doc_id,))
                cur.execute(
                    """
                    DELETE FROM entities e
                    WHERE e.workspace_id = %s
                      AND NOT EXISTS (SELECT 1 FROM entity_documents ed WHERE ed.entity_id = e.id)
                    """,
                    (workspace_id,),
                )
        if not rows:
            raise ValueError("No embedded chunks available to reprocess.")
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
            stage="Reprocessing failed",
            progress=100,
            error_message=_format_error(exc),
        )


@router.post("/documents/{doc_id}/reprocess")
async def reprocess_document(
    doc_id: str,
    background_tasks: BackgroundTasks,
    workspace_id: str = Depends(get_workspace),
) -> dict[str, Any]:
    _require_db()
    valid_doc_id = _parse_uuid(doc_id, "document ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE documents
                SET version = COALESCE(version, 1) + 1,
                    status = 'extracting_graph',
                    stage = 'Queued for v2 reprocessing',
                    progress = 48,
                    error_message = NULL,
                    updated_at = NOW()
                WHERE id = %s AND workspace_id = %s
                RETURNING *
                """,
                (valid_doc_id, workspace_id),
            )
            row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Document not found in workspace.")
    background_tasks.add_task(_run_reprocess_task, valid_doc_id, workspace_id)
    return _doc_row_to_v2(row)


@router.delete("/documents/{doc_id}", status_code=204)
async def safe_delete_document(
    doc_id: str,
    workspace_id: str = Depends(get_workspace),
) -> None:
    _require_db()
    valid_doc_id = _parse_uuid(doc_id, "document ID")
    with get_conn(register_pgvector=False) as conn:
        with conn.cursor() as cur:
            # Cascades ONLY chunks, entity_documents, and relationships tied to this doc_id.
            # Entities and relationships still supported by OTHER documents are preserved.
            cur.execute(
                "DELETE FROM documents WHERE id = %s AND workspace_id = %s RETURNING id",
                (valid_doc_id, workspace_id),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Document not found in workspace.")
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
