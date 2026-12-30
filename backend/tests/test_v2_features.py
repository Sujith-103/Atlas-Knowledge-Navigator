from __future__ import annotations

import uuid

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import settings
from app.db import get_conn
from app.main import app
from app.services.graph_analytics import (
    detect_communities,
    detect_knowledge_gaps,
    find_duplicate_candidates,
    shortest_path,
)
from app.services.v2_routes import get_workspace, verify_api_key


def test_duplicate_detection_respects_acronyms_and_avoids_noise():
    entities = [
        {
            "id": "rag",
            "normalized_name": "rag",
            "label": "RAG",
            "category": "architecture",
            "embedding": [1.0, 0.0, 0.0],
        },
        {
            "id": "retrieval-augmented-generation",
            "normalized_name": "retrieval augmented generation",
            "label": "Retrieval Augmented Generation",
            "category": "architecture",
            "embedding": [0.96, 0.1, 0.0],
        },
        {
            "id": "sql",
            "normalized_name": "sql",
            "label": "SQL",
            "category": "technology",
            "embedding": [0.0, 1.0, 0.0],
        },
    ]
    cands = find_duplicate_candidates(entities, min_score=0.62)
    assert len(cands) == 1
    assert {cands[0]["entity_a_id"], cands[0]["entity_b_id"]} == {
        "rag",
        "retrieval-augmented-generation",
    }
    assert "acronym match" in cands[0]["reasons"]
    assert cands[0]["recommendation"] == "review_merge"


def test_detect_communities_and_bridges():
    nodes = [
        {"id": "a", "label": "A", "cluster": "ML"},
        {"id": "b", "label": "B", "cluster": "ML"},
        {"id": "c", "label": "C", "cluster": "DB"},
        {"id": "d", "label": "D", "cluster": "DB"},
    ]
    edges = [
        {"id": "e1", "source": "a", "target": "b", "relation": "uses"},
        {"id": "e2", "source": "c", "target": "d", "relation": "stores"},
        {"id": "e3", "source": "b", "target": "c", "relation": "queries"},
    ]
    out = detect_communities(nodes, edges)
    assert len(out["domain_clusters"]) == 2
    assert len(out["cross_cluster_edges"]) == 1
    assert out["cross_cluster_edges"][0]["edge_id"] == "e3"
    assert len(out["communities"]) >= 1


def test_shortest_path_bfs():
    nodes = [
        {"id": "a", "label": "A"},
        {"id": "b", "label": "B"},
        {"id": "c", "label": "C"},
        {"id": "d", "label": "D"},
    ]
    edges = [
        {"id": "e1", "source": "a", "target": "b", "relation": "connects"},
        {"id": "e2", "source": "b", "target": "c", "relation": "powers"},
    ]
    p = shortest_path(nodes, edges, "a", "c")
    assert p["found"] is True
    assert p["hops"] == 2
    assert p["node_ids"] == ["a", "b", "c"]
    assert p["edge_ids"] == ["e1", "e2"]

    dis = shortest_path(nodes, edges, "a", "d")
    assert dis["found"] is False
    assert dis["hops"] == 0

    same = shortest_path(nodes, edges, "a", "a")
    assert same["found"] is True
    assert same["hops"] == 0


def test_knowledge_gaps_labels_facts_vs_suggestions():
    nodes = [
        {"id": "n1", "label": "Vector DB", "cluster": "DB", "documentsIndexed": 1, "confidence": 0.9},
        {"id": "n2", "label": "Embedding Store", "cluster": "DB", "documentsIndexed": 1, "confidence": 0.72},
        {"id": "n3", "label": "Isolated Term", "cluster": "Misc", "documentsIndexed": 1, "confidence": 0.9},
    ]
    edges = []
    embs = {
        "n1": [1.0, 0.0],
        "n2": [0.98, 0.05],
        "n3": [0.0, 1.0],
    }
    gaps = detect_knowledge_gaps(nodes, edges, entity_embeddings=embs)
    assert len(gaps["isolated_nodes"]) == 3
    assert all(x["kind"] == "verified_observation" for x in gaps["isolated_nodes"])
    assert len(gaps["missing_relationship_suggestions"]) == 1
    assert gaps["missing_relationship_suggestions"][0]["kind"] == "algorithmic_suggestion"


def test_workspace_header_validation():
    assert get_workspace("team-alpha_1") == "team-alpha_1"
    try:
        get_workspace("bad workspace! /; DROP")
        raise AssertionError("Expected HTTPException for invalid workspace")
    except HTTPException as exc:
        assert exc.status_code == 400


def test_optional_api_key_auth(monkeypatch):
    monkeypatch.setattr(settings, "api_key", "secret-atlas-token")
    try:
        verify_api_key(authorization=None, x_api_key=None)
        raise AssertionError("Expected 401")
    except HTTPException as exc:
        assert exc.status_code == 401
    verify_api_key(authorization="Bearer secret-atlas-token", x_api_key=None)
    verify_api_key(authorization=None, x_api_key="secret-atlas-token")


def test_v2_live_endpoints_and_isolated_merge_separate_lifecycle():
    client = TestClient(app)

    # 1. Read-only validation against default live workspace (never modifies user docs)
    res_g = client.get("/api/v2/graph", headers={"Accept-Encoding": "gzip"})
    assert res_g.status_code == 200
    g_data = res_g.json()
    assert g_data["source"] == "live"
    assert "facets" in g_data

    res_cl = client.get("/api/v2/clusters")
    assert res_cl.status_code == 200
    assert "domain_clusters" in res_cl.json()

    res_gaps = client.get("/api/v2/gaps")
    assert res_gaps.status_code == 200
    assert res_gaps.json()["experimental"] is True

    if g_data["edges"]:
        edge_id = g_data["edges"][0]["id"]
        res_rel = client.get(f"/api/v2/relationships/{edge_id}")
        assert res_rel.status_code == 200
        rel_data = res_rel.json()
        assert rel_data["source_document"]
        assert "extracted_at" in rel_data

    # 2. Isolated workspace lifecycle: create 2 docs + shared/dup entities, merge, separate, safe-delete
    ws = f"pytest-v2-{uuid.uuid4().hex[:8]}"
    hdr = {"X-Atlas-Workspace": ws}
    doc1 = str(uuid.uuid4())
    doc2 = str(uuid.uuid4())
    e1 = f"test-rag-{uuid.uuid4().hex[:6]}"
    e2 = f"test-rag-full-{uuid.uuid4().hex[:6]}"
    e3 = f"test-pg-{uuid.uuid4().hex[:6]}"
    r1 = f"rel-{uuid.uuid4().hex[:8]}"
    r2 = f"rel-{uuid.uuid4().hex[:8]}"

    try:
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO documents (id, filename, content_type, file_size, status, stage, progress, collection, workspace_id) VALUES (%s, 'doc1.txt', 'text/plain', 100, 'completed', 'Completed', 100, 'Research', %s)",
                    (doc1, ws),
                )
                cur.execute(
                    "INSERT INTO documents (id, filename, content_type, file_size, status, stage, progress, collection, workspace_id) VALUES (%s, 'doc2.txt', 'text/plain', 120, 'completed', 'Completed', 100, 'Research', %s)",
                    (doc2, ws),
                )
                cur.execute(
                    "INSERT INTO entities (id, normalized_name, label, category, summary, cluster, workspace_id) VALUES (%s, %s, 'RAG', 'architecture', 'Retrieval augmented', 'AI', %s)",
                    (e1, e1, ws),
                )
                cur.execute(
                    "INSERT INTO entities (id, normalized_name, label, category, summary, cluster, workspace_id) VALUES (%s, %s, 'Retrieval Augmented Generation', 'architecture', 'Full RAG name', 'AI', %s)",
                    (e2, e2, ws),
                )
                cur.execute(
                    "INSERT INTO entities (id, normalized_name, label, category, summary, cluster, workspace_id) VALUES (%s, %s, 'PostgreSQL', 'technology', 'Database', 'DB', %s)",
                    (e3, e3, ws),
                )
                cur.execute("INSERT INTO entity_documents VALUES (%s, %s, 2)", (e1, doc1))
                cur.execute("INSERT INTO entity_documents VALUES (%s, %s, 1)", (e2, doc2))
                cur.execute("INSERT INTO entity_documents VALUES (%s, %s, 1)", (e3, doc1))
                cur.execute("INSERT INTO entity_documents VALUES (%s, %s, 1)", (e3, doc2))
                cur.execute(
                    "INSERT INTO relationships (id, source_id, target_id, relation, evidence, weight, confidence, document_id, workspace_id) VALUES (%s, %s, %s, 'uses', 'doc1 snippet', 0.9, 0.9, %s, %s)",
                    (r1, e1, e3, doc1, ws),
                )
                cur.execute(
                    "INSERT INTO relationships (id, source_id, target_id, relation, evidence, weight, confidence, document_id, workspace_id) VALUES (%s, %s, %s, 'stores_in', 'doc2 snippet', 0.85, 0.85, %s, %s)",
                    (r2, e2, e3, doc2, ws),
                )

        # Workspace isolation: invalid header rejected
        assert client.get("/api/v2/graph", headers={"X-Atlas-Workspace": "bad space!"}).status_code == 400

        # Cross-document NL query finds shared PostgreSQL
        q_shared = client.post(
            "/api/v2/explorer/query",
            headers=hdr,
            json={"query": "Find concepts shared across multiple documents."},
        )
        assert q_shared.status_code == 200
        assert e3 in q_shared.json()["node_ids"]

        # Merge e2 into e1
        res_m = client.post(
            "/api/v2/entities/merge",
            headers=hdr,
            json={"canonical_id": e1, "duplicate_id": e2, "reason": "pytest"},
        )
        assert res_m.status_code == 200
        merge_id = res_m.json()["merge_id"]
        assert "Retrieval Augmented Generation" in res_m.json()["aliases"]

        # Separate/undo merge restores e2
        res_sep = client.post(f"/api/v2/entities/separate/{merge_id}", headers=hdr)
        assert res_sep.status_code == 200
        assert res_sep.json()["restored_entity_id"] == e2

        # Safe delete doc1 preserves shared entity e3 and doc2's relationship r2
        assert client.delete(f"/api/v2/documents/{doc1}", headers=hdr).status_code == 204
        g_after = client.get("/api/v2/graph", headers=hdr).json()
        remaining_ids = {n["id"] for n in g_after["nodes"]}
        remaining_edges = {e["id"] for e in g_after["edges"]}
        assert e3 in remaining_ids
        assert e2 in remaining_ids
        assert r2 in remaining_edges
        assert r1 not in remaining_edges

        # Clean up doc2
        assert client.delete(f"/api/v2/documents/{doc2}", headers=hdr).status_code == 204
    finally:
        with get_conn(register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM entity_merges WHERE workspace_id = %s", (ws,))
                cur.execute("DELETE FROM documents WHERE workspace_id = %s", (ws,))
                cur.execute("DELETE FROM entities WHERE workspace_id = %s", (ws,))
                cur.execute("DELETE FROM collections WHERE workspace_id = %s", (ws,))


def test_security_hardening_auth_uuids_and_sanitization(monkeypatch):
    from app.services.parser import sanitize_filename

    assert sanitize_filename("../../etc/passwd.txt") == "passwd.txt"
    assert sanitize_filename("C:\\evil\\path\\report.pdf") == "report.pdf"
    assert sanitize_filename("a\x00b\nc.md") == "abc.md"

    client = TestClient(app)

    # Invalid UUIDs return 400 instead of 500
    assert client.get("/api/documents/not-a-uuid").status_code == 400
    assert client.delete("/api/v2/documents/not-a-uuid").status_code == 400
    assert client.post("/api/v2/entities/separate/not-a-uuid").status_code == 400
    assert client.delete("/api/v2/collections/not-a-uuid").status_code == 400

    # When API_KEY is configured, BOTH v1 and v2 data endpoints require auth while /api/health stays public
    monkeypatch.setattr(settings, "api_key", "audit-test-secret")
    assert client.get("/api/documents").status_code == 401
    assert client.get("/api/graph").status_code == 401
    assert client.post("/api/search", json={"query": "ai"}).status_code == 401
    assert client.get("/api/v2/graph").status_code == 401
    assert client.get("/api/v2/clusters").status_code == 401
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/v2/graph", headers={"X-API-Key": "wrong"}).status_code == 401

    # Invalid SQL-injection-like workspace header is rejected with 400
    assert (
        client.get(
            "/api/v2/graph",
            headers={"X-API-Key": "audit-test-secret", "X-Atlas-Workspace": "x' OR 1=1;--"},
        ).status_code
        == 400
    )


def test_zip_bomb_compression_ratio_rejected():
    import io
    import zipfile
    from app.services.parser import DocumentParseError, extract_zip_entries

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        # 2 MB of repeated 'A' compresses to ~2 KB (> 100:1 ratio)
        zf.writestr("bomb.txt", "A" * (2 * 1024 * 1024))

    try:
        extract_zip_entries("bomb.zip", buf.getvalue())
        raise AssertionError("Expected DocumentParseError for excessive compression ratio")
    except DocumentParseError as exc:
        assert "compression ratio" in str(exc).lower()

