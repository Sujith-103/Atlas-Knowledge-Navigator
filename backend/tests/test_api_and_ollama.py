from __future__ import annotations

import io
import pytest
from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas

from app.main import app
from app.services.chunker import chunk_text
from app.services.layout3d import compute_3d_layout
from app.services.ollama_client import ollama_client, slugify_entity_id
from app.services.parser import extract_text


def _build_real_test_pdf() -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    lines = [
        "Atlas Research Brief: Local Knowledge Graph Discovery",
        "Atlas uses Ollama to run Qwen2.5 locally for structured entity extraction.",
        "The system generates dense vector embeddings using nomic-embed-text.",
        "PostgreSQL with the pgvector extension stores document chunks and embeddings.",
        "Retrieval-Augmented Generation combines pgvector semantic search with Knowledge Graphs",
        "to provide grounded, explainable answers across research papers and PDF documents.",
    ]
    y = 760
    for line in lines:
        c.drawString(48, y, line)
        y -= 22
    c.save()
    return buf.getvalue()


def test_fastapi_health_endpoint_reports_real_status():
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] in {"ok", "degraded"}
    assert "database" in body
    assert "ollama" in body
    # When database is offline, upload must honestly return 503 (never fake success)
    if not body["database"]["connected"]:
        up = client.post(
            "/api/documents/upload",
            files={"files": ("test.txt", b"hello atlas", "text/plain")},
        )
        assert up.status_code == 503
        assert "PostgreSQL unavailable" in up.json()["detail"]


@pytest.mark.asyncio
async def test_real_pdf_to_ollama_embedding_and_qwen_extraction():
    health = await ollama_client.check_health()
    if not health["reachable"]:
        pytest.skip(f"Ollama not reachable: {health['error']}")

    assert health["llm_available"], f"Missing LLM model {health['llm_model']}"
    assert health["embed_available"], f"Missing embedding model {health['embed_model']}"

    # 1. Real PDF -> Text Extraction -> Chunking
    pdf_bytes = _build_real_test_pdf()
    text = extract_text("atlas_research_brief.pdf", pdf_bytes)
    chunks = chunk_text(text, chunk_size=900, overlap=120)
    assert len(chunks) >= 1

    # 2. Real dedicated embedding model (nomic-embed-text) -> 768-dim float vectors
    embeddings = await ollama_client.embed_texts([c.content for c in chunks])
    assert len(embeddings) == len(chunks)
    assert len(embeddings[0]) == 768
    assert any(abs(v) > 0.001 for v in embeddings[0])

    # 3. Real Ollama Qwen2.5 structured entity & relationship extraction
    extraction = await ollama_client.extract_graph(chunks[0].content)
    assert len(extraction.entities) >= 3, f"Too few entities extracted: {extraction.entities}"
    assert len(extraction.relationships) >= 2, f"Too few relationships extracted: {extraction.relationships}"

    # Verify extracted graph feeds directly into real 3D XYZ layout
    node_ids = [slugify_entity_id(e.name) for e in extraction.entities]
    edges = [(slugify_entity_id(r.source), slugify_entity_id(r.target)) for r in extraction.relationships]
    coords = compute_3d_layout(node_ids, edges)
    assert len(coords) == len(set(node_ids))

    print("\n=== REAL PDF -> OLLAMA QWEN2.5 EXTRACTION RESULT ===")
    print(f"Embedding dimensions: {len(embeddings[0])}")
    print("Entities:", [(e.name, e.category, e.cluster) for e in extraction.entities])
    print("Relationships:", [(r.source, r.relation, r.target) for r in extraction.relationships])
    print("3D Coords sample:", list(coords.items())[:4])
