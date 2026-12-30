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
  documentIds?: string[];
  collections?: string[];
  aliases?: string[];
  originalLabels?: string[];
}

export interface GraphEdge3D {
  id: string;
  source: string;
  target: string;
  relation: string;
  weight: number;
  confidence?: number;
  description?: string;
  evidence?: string | null;
  document_id?: string;
  source_document?: string;
  created_at?: string | null;
}

export interface GraphFacets {
  node_types: string[];
  relation_types: string[];
  clusters: string[];
  collections: string[];
}

export interface GraphPayload {
  source: "demo" | "live";
  workspace_id?: string;
  nodes: GraphNode3D[];
  edges: GraphEdge3D[];
  facets?: GraphFacets;
}

export interface V2DocumentRecord extends DocumentRecord {
  collection: string;
  tags: string[];
  version: number;
  content_hash: string | null;
  workspace_id: string;
  previous_version_id: string | null;
}

export interface CollectionRecord {
  id: string;
  name: string;
  description: string;
  color: string;
  document_count: number;
  created_at: string | null;
}

export interface RelationshipDetail {
  id: string;
  source: { id: string; label: string; category: string; cluster: string };
  target: { id: string; label: string; category: string; cluster: string };
  relation: string;
  description: string;
  confidence: number;
  weight: number;
  evidence: string | null;
  document_id: string;
  source_document: string;
  document_collection: string;
  document_version: number;
  extracted_at: string | null;
}

export interface DuplicateCandidate {
  entity_a_id: string;
  entity_a_label: string;
  entity_a_category: string;
  entity_b_id: string;
  entity_b_label: string;
  entity_b_category: string;
  lexical_score: number;
  semantic_similarity: number;
  combined_score: number;
  same_category: boolean;
  reasons: string[];
  recommendation: "review_merge" | "verify_manually";
}

export interface EntityMergeRecord {
  id: string;
  canonical_entity_id: string;
  canonical_label: string;
  merged_entity_id: string;
  merged_label: string;
  reason: string;
  similarity: number | null;
  created_at: string | null;
}

export interface ClusterSummary {
  id: string;
  name: string;
  mode: "domain" | "community";
  color: string;
  node_count: number;
  node_ids: string[];
  internal_edges: number;
  bridge_edges: number;
  density: number;
}

export interface CrossClusterEdge {
  edge_id: string;
  source: string;
  target: string;
  relation: string;
  source_cluster: string;
  target_cluster: string;
}

export interface ClustersPayload {
  workspace_id: string;
  domain_clusters: ClusterSummary[];
  communities: ClusterSummary[];
  cross_cluster_edges: CrossClusterEdge[];
}

export interface ShortestPathResult {
  found: boolean;
  node_ids: string[];
  edge_ids: string[];
  hops: number;
  steps: Array<{
    from_id: string;
    from_label: string;
    relation: string;
    to_id: string;
    to_label: string;
    edge_id: string;
    evidence: string;
  }>;
}

export interface ExplorerCitation {
  kind: "relationship" | "entity" | "document_chunk";
  id: string;
  label: string;
  snippet: string;
}

export interface ExplorerQueryResult {
  intent: string;
  query: string;
  explanation: string;
  node_ids: string[];
  edge_ids: string[];
  path?: ShortestPathResult;
  citations: ExplorerCitation[];
  focus_node_id: string | null;
  grounded: boolean;
}

export interface KnowledgeGapsPayload {
  workspace_id: string;
  experimental: boolean;
  isolated_nodes: Array<{
    node_id: string;
    label: string;
    cluster: string;
    category: string;
    kind: "verified_observation";
    reason: string;
  }>;
  weakly_connected_clusters: Array<{
    cluster: string;
    node_count: number;
    bridge_edges: number;
    node_ids: string[];
    kind: "verified_observation";
    reason: string;
  }>;
  low_evidence_concepts: Array<{
    node_id: string;
    label: string;
    documents_indexed: number;
    confidence: number;
    kind: "verified_observation";
    reason: string;
  }>;
  missing_relationship_suggestions: Array<{
    source_id: string;
    source_label: string;
    target_id: string;
    target_label: string;
    similarity: number;
    kind: "algorithmic_suggestion";
    disclaimer: string;
  }>;
  low_coverage_topics: Array<{
    cluster: string;
    node_count: number;
    avg_docs: number;
    kind: "algorithmic_suggestion";
    reason: string;
  }>;
  summary: {
    total_nodes: number;
    total_edges: number;
    isolated_count: number;
    weak_cluster_count: number;
    suggestion_count: number;
  };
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
