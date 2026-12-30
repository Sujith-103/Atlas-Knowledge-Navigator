from __future__ import annotations

import json
import re
from typing import Any, Callable

import httpx

from app.config import settings
from app.schemas import ChunkExtractionResult, ExtractedEntity, ExtractedRelationship, NodeCategory

VALID_CATEGORIES: set[str] = {
    "core",
    "discipline",
    "architecture",
    "frontier",
    "concept",
    "person",
    "organization",
    "method",
    "technology",
}

EXTRACTION_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "entities": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "category": {
                        "type": "string",
                        "enum": sorted(VALID_CATEGORIES),
                    },
                    "summary": {"type": "string"},
                    "cluster": {"type": "string"},
                    "confidence": {"type": "number"},
                },
                "required": ["name", "category", "summary", "cluster"],
            },
        },
        "relationships": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "source": {"type": "string"},
                    "target": {"type": "string"},
                    "relation": {"type": "string"},
                    "evidence": {"type": "string"},
                    "weight": {"type": "number"},
                },
                "required": ["source", "target", "relation"],
            },
        },
    },
    "required": ["entities", "relationships"],
}

SYSTEM_PROMPT = """You are Atlas Knowledge Extractor.
Given a passage from an uploaded document, extract the most meaningful entities/concepts and typed relationships between them.
Rules:
- Return strictly valid JSON matching the schema.
- Extract 3 to 10 concise, specific entities (canonical singular names, 1 to 4 words each).
- Extract 2 to 10 grounded relationships connecting the extracted entities whenever stated in the passage.
- Include a short verbatim `evidence` sentence fragment from the passage for each relationship when available.
- Allowed categories: core, discipline, architecture, frontier, concept, person, organization, method, technology.
- Every relationship's source and target MUST match the exact name of an extracted entity in the same response.
- Relation labels must be short lowercase verbs or phrases (1 to 3 words, e.g. "powers", "uses", "depends on", "created by").
- Provide a concise factual summary for each entity grounded strictly in the passage."""


def normalize_entity_name(name: str) -> str:
    return re.sub(r"\s+", " ", name.strip()).lower()


def slugify_entity_id(name: str) -> str:
    norm = normalize_entity_name(name)
    slug = re.sub(r"[^a-z0-9]+", "-", norm).strip("-")
    return slug[:64] or "entity"


def _sanitize_text_for_ollama(text: str, max_chars: int = 3200) -> str:
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars]
    return cleaned or "empty passage"


class OllamaClient:
    def __init__(
        self,
        base_url: str = settings.ollama_base_url,
        llm_model: str = settings.ollama_llm_model,
        embed_model: str = settings.ollama_embed_model,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.llm_model = llm_model
        self.embed_model = embed_model

    async def check_health(self) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                res = await client.get(f"{self.base_url}/api/tags")
                res.raise_for_status()
                models = [m.get("name", "") for m in res.json().get("models", [])]

                def has_model(target: str) -> bool:
                    return any(
                        m == target or m == f"{target}:latest" or m.startswith(f"{target}:")
                        for m in models
                    )

                return {
                    "reachable": True,
                    "llm_model": self.llm_model,
                    "llm_available": has_model(self.llm_model),
                    "embed_model": self.embed_model,
                    "embed_available": has_model(self.embed_model),
                    "error": None,
                }
        except Exception as exc:
            return {
                "reachable": False,
                "llm_model": self.llm_model,
                "llm_available": False,
                "embed_model": self.embed_model,
                "embed_available": False,
                "error": str(exc),
            }

    async def _post_embed_batch(
        self,
        client: httpx.AsyncClient,
        batch: list[str],
    ) -> list[list[float]]:
        res = await client.post(
            f"{self.base_url}/api/embed",
            json={
                "model": self.embed_model,
                "input": batch,
                "truncate": True,
            },
        )
        if res.status_code >= 400:
            raise RuntimeError(
                f"Ollama /api/embed HTTP {res.status_code}: {res.text[:300]}"
            )
        payload = res.json()
        embeddings = payload.get("embeddings")
        if not isinstance(embeddings, list) or len(embeddings) != len(batch):
            raise RuntimeError("Ollama /api/embed returned unexpected embedding shape.")
        return embeddings

    async def embed_texts(
        self,
        texts: list[str],
        batch_size: int = 16,
        on_progress: Callable[[int, int], None] | None = None,
    ) -> list[list[float]]:
        if not texts:
            return []

        sanitized = [_sanitize_text_for_ollama(t, max_chars=3200) for t in texts]
        total = len(sanitized)
        all_embeddings: list[list[float]] = []

        async with httpx.AsyncClient(timeout=180.0) as client:
            for start in range(0, total, max(batch_size, 1)):
                batch = sanitized[start : start + batch_size]
                try:
                    batch_embs = await self._post_embed_batch(client, batch)
                except RuntimeError:
                    # Fallback per-item with tighter truncation if a dense/noisy PDF page blew context
                    batch_embs = []
                    for item in batch:
                        try:
                            single = await self._post_embed_batch(client, [item])
                        except RuntimeError:
                            shortened = _sanitize_text_for_ollama(item, max_chars=1000)
                            single = await self._post_embed_batch(client, [shortened])
                        batch_embs.extend(single)

                all_embeddings.extend(batch_embs)
                if on_progress is not None:
                    on_progress(len(all_embeddings), total)

        return all_embeddings

    async def extract_graph(self, chunk_text: str) -> ChunkExtractionResult:
        passage = _sanitize_text_for_ollama(chunk_text, max_chars=1200)
        timeout = httpx.Timeout(180.0, connect=10.0, write=30.0, pool=30.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            res = await client.post(
                f"{self.base_url}/api/chat",
                json={
                    "model": self.llm_model,
                    "stream": False,
                    "format": EXTRACTION_SCHEMA,
                    "options": {
                        "temperature": 0.1,
                        "num_ctx": 2048,
                        "num_predict": 800,
                    },
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": f"Passage:\n{passage}"},
                    ],
                },
            )
            if res.status_code >= 400:
                raise RuntimeError(
                    f"Ollama /api/chat HTTP {res.status_code}: {res.text[:300]}"
                )
            raw_content = res.json().get("message", {}).get("content", "")

        try:
            data = json.loads(raw_content)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"Ollama returned non-JSON extraction output: {raw_content[:200]}") from exc

        seen_norm: set[str] = set()
        entities: list[ExtractedEntity] = []
        for item in data.get("entities", []):
            if not isinstance(item, dict):
                continue
            raw_name = str(item.get("name", "")).strip()
            norm = normalize_entity_name(raw_name)
            if not raw_name or norm in seen_norm:
                continue
            seen_norm.add(norm)
            raw_cat = str(item.get("category", "concept")).strip().lower()
            category: NodeCategory = raw_cat if raw_cat in VALID_CATEGORIES else "concept"  # type: ignore[assignment]
            conf_raw = item.get("confidence", 0.85)
            try:
                conf = max(0.0, min(1.0, float(conf_raw)))
            except (TypeError, ValueError):
                conf = 0.85

            entities.append(
                ExtractedEntity(
                    name=raw_name,
                    category=category,
                    summary=str(item.get("summary", "")).strip()[:420],
                    cluster=str(item.get("cluster", "Extracted")).strip()[:48] or "Extracted",
                    confidence=conf,
                )
            )

        relationships: list[ExtractedRelationship] = []
        for rel in data.get("relationships", []):
            if not isinstance(rel, dict):
                continue
            src = str(rel.get("source", "")).strip()
            tgt = str(rel.get("target", "")).strip()
            label = str(rel.get("relation", "")).strip().lower()
            if not src or not tgt or not label:
                continue
            src_norm = normalize_entity_name(src)
            tgt_norm = normalize_entity_name(tgt)
            if src_norm == tgt_norm:
                continue
            if src_norm not in seen_norm or tgt_norm not in seen_norm:
                continue
            try:
                w = max(0.1, min(1.0, float(rel.get("weight", 0.8))))
            except (TypeError, ValueError):
                w = 0.8
            relationships.append(
                ExtractedRelationship(
                    source=src,
                    target=tgt,
                    relation=label[:48],
                    evidence=str(rel.get("evidence", "")).strip()[:280],
                    weight=w,
                )
            )

        return ChunkExtractionResult(entities=entities, relationships=relationships)


ollama_client = OllamaClient()
