from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class TextChunk:
    index: int
    content: str
    char_start: int
    char_end: int


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 150) -> list[TextChunk]:
    """Split text into overlapping chunks preferring sentence/newline boundaries."""
    normalized = text.strip()
    if not normalized:
        return []
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("overlap must be >= 0 and < chunk_size")

    chunks: list[TextChunk] = []
    start = 0
    length = len(normalized)
    idx = 0

    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            # Prefer snapping backwards to a clean sentence or whitespace boundary
            search_window = normalized[start + chunk_size // 2 : end]
            split_pos = -1
            for sep in ("\n\n", "\n", ". ", "; ", " "):
                pos = search_window.rfind(sep)
                if pos != -1:
                    split_pos = start + chunk_size // 2 + pos + len(sep)
                    break
            if split_pos > start:
                end = split_pos

        content = normalized[start:end].strip()
        if content:
            chunks.append(
                TextChunk(index=idx, content=content, char_start=start, char_end=end)
            )
            idx += 1

        if end >= length:
            break
        start = max(end - overlap, start + 1)

    return chunks
