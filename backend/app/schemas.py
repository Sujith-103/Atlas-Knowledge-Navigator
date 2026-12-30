from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

NodeCategory = Literal[
    "core",
    "discipline",
    "architecture",
    "frontier",
    "concept",
    "person",
    "organization",
    "method",
    "technology",
]

DocStatus = Literal[
    "queued",
    "extracting",
    "embedding",
    "extracting_graph",
    "completed",
    "failed",
]


class DocumentRecord(BaseModel):
    id: str
    filename: str
    content_type: str
    file_size: int
    status: DocStatus
    stage: str
    progress: int = Field(ge=0, le=100)
    chunk_count: int = 0
    entity_count: int = 0
    relationship_count: int = 0
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime


class ExtractedEntity(BaseModel):
    name: str
    category: NodeCategory = "concept"
    summary: str = ""
    cluster: str = "Extracted"
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)


class ExtractedRelationship(BaseModel):
    source: str
    target: str
    relation: str
    evidence: str = ""
    weight: float = Field(default=0.8, ge=0.0, le=1.0)


class ChunkExtractionResult(BaseModel):
    entities: list[ExtractedEntity] = Field(default_factory=list)
    relationships: list[ExtractedRelationship] = Field(default_factory=list)


class Position3D(BaseModel):
    x: float
    y: float
    z: float


class GraphNode3D(BaseModel):
    id: str
    label: str
    category: NodeCategory
    summary: str
    keyInsights: list[str] = Field(default_factory=list)
    documentsIndexed: int = 1
    confidence: float = 0.85
    cluster: str = "Extracted"
    position: Position3D
    sourceDocuments: list[str] = Field(default_factory=list)


class GraphEdge3D(BaseModel):
    id: str
    source: str
    target: str
    relation: str
    weight: float = 0.8
    evidence: str | None = None


class GraphPayload(BaseModel):
    source: Literal["live"] = "live"
    nodes: list[GraphNode3D]
    edges: list[GraphEdge3D]


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    limit: int = Field(default=6, ge=1, le=20)


class SemanticSearchResult(BaseModel):
    chunk_id: str
    document_id: str
    filename: str
    chunk_index: int
    content: str
    similarity: float
    related_entity_ids: list[str] = Field(default_factory=list)


class DatabaseHealth(BaseModel):
    connected: bool
    pgvector: bool
    error: str | None = None


class OllamaHealth(BaseModel):
    reachable: bool
    llm_model: str
    llm_available: bool
    embed_model: str
    embed_available: bool
    error: str | None = None


class HealthStatus(BaseModel):
    status: Literal["ok", "degraded"]
    database: DatabaseHealth
    ollama: OllamaHealth
