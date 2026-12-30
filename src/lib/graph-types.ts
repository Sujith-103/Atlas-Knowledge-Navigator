export type NodeCategory =
  | "core"
  | "discipline"
  | "architecture"
  | "frontier"
  | "concept"
  | "person"
  | "organization"
  | "method"
  | "technology";

export interface GraphNode3D {
  id: string;
  label: string;
  category: NodeCategory;
  summary: string;
  keyInsights: string[];
  documentsIndexed: number;
  confidence: number;
  cluster: string;
  position: { x: number; y: number; z: number };
  sourceDocuments?: string[];
}

export interface GraphEdge3D {
  id: string;
  source: string;
  target: string;
  relation: string;
  weight: number;
  evidence?: string;
}

export interface GraphPayload {
  source: "demo" | "live";
  nodes: GraphNode3D[];
  edges: GraphEdge3D[];
}

export interface DocumentRecord {
  id: string;
  filename: string;
  content_type: string;
  file_size: number;
  status: "queued" | "extracting" | "embedding" | "extracting_graph" | "completed" | "failed";
  stage: string;
  progress: number;
  chunk_count: number;
  entity_count: number;
  relationship_count: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface HealthStatus {
  status: "ok" | "degraded";
  database: { connected: boolean; pgvector: boolean; error: string | null };
  ollama: {
    reachable: boolean;
    llm_model: string;
    llm_available: boolean;
    embed_model: string;
    embed_available: boolean;
    error: string | null;
  };
}

export interface SemanticSearchResult {
  chunk_id: string;
  document_id: string;
  filename: string;
  chunk_index: number;
  content: string;
  similarity: number;
  related_entity_ids: string[];
}

export const GRAPH_CATEGORY_COLORS: Record<
  NodeCategory,
  { hex: string; emissive: string; label: string; bg: string; border: string }
> = {
  core: {
    hex: "#C4B5FD",
    emissive: "#8B5CF6",
    label: "Core Hub",
    bg: "rgba(139, 92, 246, 0.16)",
    border: "rgba(139, 92, 246, 0.5)",
  },
  discipline: {
    hex: "#60A5FA",
    emissive: "#3B82F6",
    label: "Discipline",
    bg: "rgba(59, 130, 246, 0.15)",
    border: "rgba(59, 130, 246, 0.44)",
  },
  architecture: {
    hex: "#22D3EE",
    emissive: "#06B6D4",
    label: "Architecture",
    bg: "rgba(34, 211, 238, 0.14)",
    border: "rgba(34, 211, 238, 0.42)",
  },
  frontier: {
    hex: "#A78BFA",
    emissive: "#7C3AED",
    label: "Frontier",
    bg: "rgba(139, 92, 246, 0.14)",
    border: "rgba(167, 139, 250, 0.44)",
  },
  concept: {
    hex: "#67E8F9",
    emissive: "#22D3EE",
    label: "Concept",
    bg: "rgba(34, 211, 238, 0.14)",
    border: "rgba(34, 211, 238, 0.4)",
  },
  method: {
    hex: "#93C5FD",
    emissive: "#3B82F6",
    label: "Method",
    bg: "rgba(59, 130, 246, 0.15)",
    border: "rgba(59, 130, 246, 0.42)",
  },
  technology: {
    hex: "#A78BFA",
    emissive: "#8B5CF6",
    label: "Technology",
    bg: "rgba(139, 92, 246, 0.16)",
    border: "rgba(167, 139, 250, 0.45)",
  },
  organization: {
    hex: "#818CF8",
    emissive: "#6366F1",
    label: "Organization",
    bg: "rgba(99, 102, 241, 0.16)",
    border: "rgba(129, 140, 248, 0.45)",
  },
  person: {
    hex: "#F0ABFC",
    emissive: "#C026D3",
    label: "Person",
    bg: "rgba(217, 70, 239, 0.14)",
    border: "rgba(240, 171, 252, 0.42)",
  },
};
