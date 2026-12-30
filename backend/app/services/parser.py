from __future__ import annotations

import io
from pathlib import Path

from pypdf import PdfReader
from docx import Document as DocxDocument

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}


class DocumentParseError(ValueError):
    """Raised when a document cannot be parsed or contains no extractable text."""


def validate_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        allowed = ", ".join(sorted(SUPPORTED_EXTENSIONS))
        raise DocumentParseError(f"Unsupported file type '{ext or 'none'}'. Allowed: {allowed}")
    return ext


def extract_text(filename: str, raw_bytes: bytes) -> str:
    if not raw_bytes:
        raise DocumentParseError(f"File '{filename}' is empty.")

    ext = validate_extension(filename)

    if ext == ".pdf":
        text = _extract_pdf(filename, raw_bytes)
    elif ext == ".docx":
        text = _extract_docx(filename, raw_bytes)
    else:
        text = _extract_plain(filename, raw_bytes)

    cleaned = "\n".join(
        line.replace("\x00", "").strip()
        for line in text.replace("\x00", "").splitlines()
        if line.strip()
    )
    if not cleaned:
        raise DocumentParseError(f"No extractable text found in '{filename}'.")
    return cleaned


def _extract_pdf(filename: str, raw_bytes: bytes) -> str:
    try:
        reader = PdfReader(io.BytesIO(raw_bytes))
        pages: list[str] = []
        for page in reader.pages:
            page_text = page.extract_text() or ""
            if page_text.strip():
                pages.append(page_text)
        return "\n\n".join(pages)
    except Exception as exc:
        raise DocumentParseError(f"Failed to parse PDF '{filename}': {exc}") from exc


def _extract_docx(filename: str, raw_bytes: bytes) -> str:
    try:
        doc = DocxDocument(io.BytesIO(raw_bytes))
        parts: list[str] = [p.text for p in doc.paragraphs if p.text and p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        return "\n\n".join(parts)
    except Exception as exc:
        raise DocumentParseError(f"Failed to parse DOCX '{filename}': {exc}") from exc


def _extract_plain(filename: str, raw_bytes: bytes) -> str:
    try:
        return raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        try:
            return raw_bytes.decode("latin-1")
        except Exception as exc:
            raise DocumentParseError(f"Failed to decode text file '{filename}': {exc}") from exc
