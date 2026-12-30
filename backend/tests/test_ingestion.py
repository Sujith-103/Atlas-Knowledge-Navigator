from __future__ import annotations

import io
import math

import pytest
from docx import Document as DocxDocument
from reportlab.pdfgen import canvas

from app.services.chunker import chunk_text
from app.services.layout3d import compute_3d_layout
from app.services.parser import DocumentParseError, extract_text


def _make_sample_pdf(lines: list[str]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 750
    for line in lines:
        c.drawString(50, y, line)
        y -= 20
    c.save()
    return buf.getvalue()


def _make_sample_docx(paragraphs: list[str]) -> bytes:
    buf = io.BytesIO()
    doc = DocxDocument()
    for p in paragraphs:
        doc.add_paragraph(p)
    doc.save(buf)
    return buf.getvalue()


def test_pdf_extraction_real():
    raw = _make_sample_pdf([
        "Atlas Knowledge Graph Architecture",
        "Retrieval-Augmented Generation combines pgvector semantic search with Qwen reasoning.",
        "FastAPI handles multipart document uploads and stores embeddings in PostgreSQL.",
    ])
    text = extract_text("atlas_overview.pdf", raw)
    assert "Retrieval-Augmented Generation" in text
    assert "pgvector" in text
    assert "FastAPI" in text


def test_docx_extraction_real():
    raw = _make_sample_docx([
        "Transformers introduced self-attention for sequence modeling.",
        "Ollama serves open-weight models like Qwen locally.",
    ])
    text = extract_text("transformers.docx", raw)
    assert "self-attention" in text
    assert "Ollama" in text


def test_txt_and_md_extraction():
    txt = extract_text("notes.txt", b"Vector embeddings encode semantic meaning.")
    md = extract_text("guide.md", b"# Atlas\n\nKnowledge graphs map relationships.")
    assert "Vector embeddings" in txt
    assert "Knowledge graphs" in md


def test_rejects_unsupported_and_empty_files():
    with pytest.raises(DocumentParseError):
        extract_text("script.exe", b"binary")
    with pytest.raises(DocumentParseError):
        extract_text("empty.txt", b"")
    with pytest.raises(DocumentParseError):
        extract_text("corrupt.pdf", b"not-a-pdf")


def test_chunker_overlap_and_coverage():
    sample = ("Sentence about neural networks and knowledge graphs. " * 45).strip()
    chunks = chunk_text(sample, chunk_size=300, overlap=60)
    assert len(chunks) >= 5
    assert chunks[0].char_start == 0
    assert chunks[-1].char_end == len(sample)
    # Verify sequential overlap
    assert chunks[1].char_start < chunks[0].char_end


def test_layout3d_produces_real_xyz_and_is_deterministic():
    nodes = ["ai", "ml", "dl", "rag", "llm", "pgvector", "ollama"]
    edges = [("ai", "ml"), ("ml", "dl"), ("ai", "rag"), ("rag", "llm"), ("rag", "pgvector"), ("llm", "ollama")]
    first = compute_3d_layout(nodes, edges)
    second = compute_3d_layout(nodes, edges)
    assert first == second
    assert set(first.keys()) == set(nodes)
    # Confirm genuine 3D variance across X, Y, AND Z axes (not a flat 2D plane)
    xs = [c[0] for c in first.values()]
    ys = [c[1] for c in first.values()]
    zs = [c[2] for c in first.values()]
    assert max(xs) - min(xs) > 1.0
    assert max(ys) - min(ys) > 1.0
    assert max(zs) - min(zs) > 1.0
    assert all(math.isfinite(v) for coords in first.values() for v in coords)
