from __future__ import annotations

import io
import mimetypes
import zipfile
from pathlib import Path, PurePosixPath

from pypdf import PdfReader
from docx import Document as DocxDocument

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}
UPLOAD_EXTENSIONS = SUPPORTED_EXTENSIONS | {".zip"}

DEFAULT_MAX_ZIP_FILES = 25
DEFAULT_MAX_ZIP_MEMBER_BYTES = 25 * 1024 * 1024
DEFAULT_MAX_ZIP_TOTAL_BYTES = 60 * 1024 * 1024
MAX_ZIP_COMPRESSION_RATIO = 100.0


def sanitize_filename(filename: str) -> str:
    """Strip directory components, backslashes, and control characters from upload names."""
    cleaned = filename.replace("\\", "/").replace("\x00", "").strip()
    base = PurePosixPath(cleaned).name.strip()
    if not base or base in {".", ".."}:
        return "untitled"
    # Remove ASCII control characters
    safe = "".join(ch for ch in base if ord(ch) >= 32 and ord(ch) != 127)
    return safe[:180] or "untitled"


class DocumentParseError(ValueError):
    """Raised when a document cannot be parsed or contains no extractable text."""


def validate_extension(filename: str, allow_zip: bool = False) -> str:
    ext = Path(filename).suffix.lower()
    allowed_set = UPLOAD_EXTENSIONS if allow_zip else SUPPORTED_EXTENSIONS
    if ext not in allowed_set:
        allowed = ", ".join(sorted(allowed_set))
        raise DocumentParseError(f"Unsupported file type '{ext or 'none'}'. Allowed: {allowed}")
    return ext


def _is_safe_zip_member(member_name: str) -> bool:
    normalized = member_name.replace("\\", "/")
    if normalized.endswith("/"):
        return False
    pure = PurePosixPath(normalized)
    if pure.is_absolute() or ".." in pure.parts:
        return False
    if "__MACOSX" in pure.parts:
        return False
    basename = pure.name
    if not basename or basename.startswith("."):
        return False
    return pure.suffix.lower() in SUPPORTED_EXTENSIONS


def extract_zip_entries(
    archive_name: str,
    raw_bytes: bytes,
    *,
    max_files: int = DEFAULT_MAX_ZIP_FILES,
    max_member_bytes: int = DEFAULT_MAX_ZIP_MEMBER_BYTES,
    max_total_bytes: int = DEFAULT_MAX_ZIP_TOTAL_BYTES,
) -> list[tuple[str, str, bytes]]:
    """
    Safely inspect and unpack supported documents from an in-memory ZIP archive.
    Returns list of (display_filename, content_type, member_bytes).
    Never writes files to disk, guarding against path traversal and zip bombs.
    """
    if not raw_bytes:
        raise DocumentParseError(f"ZIP archive '{archive_name}' is empty.")

    try:
        zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except zipfile.BadZipFile as exc:
        raise DocumentParseError(f"Invalid or corrupted ZIP archive '{archive_name}'.") from exc

    entries: list[tuple[str, str, bytes]] = []
    total_read = 0

    with zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            if not _is_safe_zip_member(info.filename):
                continue
            if info.flag_bits & 0x1:
                raise DocumentParseError(
                    f"Password-protected ZIP entry '{info.filename}' is not supported."
                )
            if len(entries) >= max_files:
                raise DocumentParseError(
                    f"ZIP archive '{archive_name}' exceeds the limit of {max_files} supported documents."
                )
            if info.file_size > max_member_bytes:
                raise DocumentParseError(
                    f"ZIP entry '{info.filename}' exceeds max size of {max_member_bytes // (1024 * 1024)} MB."
                )

            with zf.open(info, "r") as handle:
                # Read up to max_member_bytes + 1 to defend against spoofed zip headers
                data = handle.read(max_member_bytes + 1)
            if len(data) > max_member_bytes:
                raise DocumentParseError(
                    f"ZIP entry '{info.filename}' exceeded uncompressed size limit."
                )
            if len(data) > 1024 * 1024:
                ratio = len(data) / max(info.compress_size, 1)
                if ratio > MAX_ZIP_COMPRESSION_RATIO:
                    raise DocumentParseError(
                        f"ZIP entry '{info.filename}' rejected due to excessive compression ratio ({ratio:.0f}:1)."
                    )
            total_read += len(data)
            if total_read > max_total_bytes:
                raise DocumentParseError(
                    f"ZIP archive '{archive_name}' exceeded total uncompressed size limit of {max_total_bytes // (1024 * 1024)} MB."
                )
            if not data:
                continue

            member_basename = PurePosixPath(info.filename.replace("\\", "/")).name
            display_name = f"{archive_name} / {member_basename}"
            guessed_type, _ = mimetypes.guess_type(member_basename)
            content_type = guessed_type or "application/octet-stream"
            entries.append((display_name, content_type, data))

    if not entries:
        raise DocumentParseError(
            f"No supported documents (.pdf, .docx, .txt, .md) found inside '{archive_name}'."
        )
    return entries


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
