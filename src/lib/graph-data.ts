import type { GraphEdge3D, GraphNode3D, GraphPayload } from "./graph-types";

export type NodeCategory = "core" | "discipline" | "architecture" | "frontier";

export interface KnowledgeNodeData {
  id: string;
  label: string;
  shortLabel: string;
  category: NodeCategory;
  summary: string;
  keyInsights: string[];
  documentsIndexed: number;
  confidence: number;
  cluster: string;
  position: { x: number; y: number };
}

export interface KnowledgeEdgeData {
  id: string;
  source: string;
  target: string;
  relation: string;
  weight: number;
}

export const KNOWLEDGE_NODES: KnowledgeNodeData[] = [
  {
    id: "ai",
    label: "Artificial Intelligence",
    shortLabel: "Artificial\nIntelligence",
    category: "core",
    summary:
      "The overarching discipline focused on designing systems capable of reasoning, perception, learning, and adaptive decision-making across complex domains.",
    keyInsights: [
      "Connects symbolic reasoning with modern statistical learning.",
      "Forms the root hub uniting 12 semantic clusters across Atlas.",
      "Drives cross-domain synthesis across language, vision, and autonomy.",
    ],
    documentsIndexed: 1842,
    confidence: 0.99,
    cluster: "Foundation",
    position: { x: 0, y: 0 },
  },
  {
    id: "ml",
    label: "Machine Learning",
    shortLabel: "Machine\nLearning",
    category: "discipline",
    summary:
      "Algorithms that extract generalizable patterns from empirical data to improve prediction and decision performance without explicit rule programming.",
    keyInsights: [
      "Bridges classical optimization with representation learning.",
      "Underpins supervised, unsupervised, and reinforcement paradigms.",
    ],
    documentsIndexed: 924,
    confidence: 0.97,
    cluster: "Learning Systems",
    position: { x: -210, y: -110 },
  },
  {
    id: "dl",
    label: "Deep Learning",
    shortLabel: "Deep\nLearning",
    category: "discipline",
    summary:
      "Multi-layered representation learning leveraging differentiable architectures and large-scale gradient optimization to model high-dimensional structure.",
    keyInsights: [
      "Replaced manual feature engineering across perception tasks.",
      "Scaling laws link compute, data diversity, and emergent capability.",
    ],
    documentsIndexed: 768,
    confidence: 0.96,
    cluster: "Learning Systems",
    position: { x: -220, y: 120 },
  },
  {
    id: "nn",
    label: "Neural Networks",
    shortLabel: "Neural\nNetworks",
    category: "architecture",
    summary:
      "Composable graphs of parameterized nonlinear units trained through backpropagation to approximate intricate continuous functions.",
    keyInsights: [
      "Architectural inductive biases govern sample efficiency.",
      "Attention and residual connections stabilize very deep training.",
    ],
    documentsIndexed: 641,
    confidence: 0.95,
    cluster: "Architectures",
    position: { x: -45, y: 225 },
  },
  {
    id: "nlp",
    label: "Natural Language Processing",
    shortLabel: "Natural Language\nProcessing",
    category: "discipline",
    summary:
      "Computational understanding, extraction, grounding, and synthesis of human language across documents, dialogues, and structured corpora.",
    keyInsights: [
      "Enables entity recognition and relation extraction for graph building.",
      "Shifted rapidly from sparse pipelines to dense contextual encoders.",
    ],
    documentsIndexed: 812,
    confidence: 0.96,
    cluster: "Language & Meaning",
    position: { x: 215, y: -105 },
  },
  {
    id: "cv",
    label: "Computer Vision",
    shortLabel: "Computer\nVision",
    category: "discipline",
    summary:
      "Methods enabling machines to interpret, reconstruct, and reason over images, video streams, and 3D spatial environments.",
    keyInsights: [
      "Converging with language models into unified multimodal backbones.",
      "Essential for spatial understanding and visual document parsing.",
    ],
    documentsIndexed: 534,
    confidence: 0.94,
    cluster: "Perception",
    position: { x: 20, y: -230 },
  },
  {
    id: "genai",
    label: "Generative AI",
    shortLabel: "Generative AI",
    category: "frontier",
    summary:
      "Probabilistic models that synthesize coherent new text, code, imagery, audio, and structured artifacts conditioned on context.",
    keyInsights: [
      "Unifies diffusion, autoregressive, and flow-matching paradigms.",
      "Accelerates hypothesis generation and knowledge exploration.",
    ],
    documentsIndexed: 695,
    confidence: 0.97,
    cluster: "Synthesis",
    position: { x: 235, y: 115 },
  },
  {
    id: "llm",
    label: "Large Language Models",
    shortLabel: "Large Language\nModels",
    category: "frontier",
    summary:
      "Transformer-based foundation models trained on massive corpora exhibiting in-context reasoning, synthesis, and instruction following.",
    keyInsights: [
      "Powers Atlas conversational querying and semantic summarization.",
      "Local open-weight models like Qwen enable private intelligence.",
    ],
    documentsIndexed: 886,
    confidence: 0.98,
    cluster: "Language & Meaning",
    position: { x: 375, y: -10 },
  },
  {
    id: "rag",
    label: "Retrieval-Augmented Generation",
    shortLabel: "Retrieval-Augmented\nGeneration",
    category: "architecture",
    summary:
      "Architecture grounding generative reasoning in dynamically retrieved vector and graph memory to maximize factual traceability.",
    keyInsights: [
      "Combines pgvector similarity search with graph neighborhood traversal.",
      "Dramatically lowers hallucinations and enables verifiable citations.",
    ],
    documentsIndexed: 419,
    confidence: 0.96,
    cluster: "Knowledge Systems",
    position: { x: 365, y: -195 },
  },
  {
    id: "emb",
    label: "Vector Embeddings",
    shortLabel: "Vector\nEmbeddings",
    category: "architecture",
    summary:
      "Dense geometric representations mapping concepts, passages, and entities into continuous space where proximity reflects semantic similarity.",
    keyInsights: [
      "Stored and indexed via pgvector for sub-second semantic recall.",
      "Reveals hidden conceptual analogies across unrelated documents.",
    ],
    documentsIndexed: 382,
    confidence: 0.95,
    cluster: "Knowledge Systems",
    position: { x: -375, y: -25 },
  },
  {
    id: "kg",
    label: "Knowledge Graphs",
    shortLabel: "Knowledge\nGraphs",
    category: "frontier",
    summary:
      "Structured semantic networks capturing entities as nodes and typed relationships as edges for multi-hop reasoning and discovery.",
    keyInsights: [
      "Turns flat document silos into navigable relational intelligence.",
      "Provides explainable reasoning paths alongside vector retrieval.",
    ],
    documentsIndexed: 508,
    confidence: 0.98,
    cluster: "Knowledge Systems",
    position: { x: 165, y: 245 },
  },
  {
    id: "trans",
    label: "Transformers",
    shortLabel: "Transformers",
    category: "architecture",
    summary:
      "Self-attention architecture enabling parallel sequence modeling and long-range dependency capture across text, vision, and audio.",
    keyInsights: [
      "Foundation behind modern LLMs and multimodal foundation models.",
      "Attention maps inherently encode pairwise token relationships.",
    ],
    documentsIndexed: 615,
    confidence: 0.97,
    cluster: "Architectures",
    position: { x: -350, y: -195 },
  },
];

export const KNOWLEDGE_EDGES: KnowledgeEdgeData[] = [
  { id: "e-ai-ml", source: "ai", target: "ml", relation: "encompasses", weight: 1 },
  { id: "e-ai-dl", source: "ai", target: "dl", relation: "advances via", weight: 0.95 },
  { id: "e-ai-nn", source: "ai", target: "nn", relation: "modeled by", weight: 0.85 },
  { id: "e-ai-nlp", source: "ai", target: "nlp", relation: "understands via", weight: 0.95 },
  { id: "e-ai-cv", source: "ai", target: "cv", relation: "perceives via", weight: 0.9 },
  { id: "e-ai-genai", source: "ai", target: "genai", relation: "synthesizes with", weight: 0.95 },
  { id: "e-ai-kg", source: "ai", target: "kg", relation: "organizes via", weight: 0.9 },

  { id: "e-ml-dl", source: "ml", target: "dl", relation: "specializes into", weight: 0.95 },
  { id: "e-ml-emb", source: "ml", target: "emb", relation: "learns", weight: 0.88 },
  { id: "e-ml-trans", source: "ml", target: "trans", relation: "evolves to", weight: 0.75 },

  { id: "e-dl-nn", source: "dl", target: "nn", relation: "stacks", weight: 1 },
  { id: "e-dl-cv", source: "dl", target: "cv", relation: "powers", weight: 0.88 },
  { id: "e-dl-emb", source: "dl", target: "emb", relation: "projects", weight: 0.85 },
  { id: "e-dl-trans", source: "dl", target: "trans", relation: "architects", weight: 0.92 },

  { id: "e-nlp-llm", source: "nlp", target: "llm", relation: "culminates in", weight: 1 },
  { id: "e-nlp-rag", source: "nlp", target: "rag", relation: "grounds", weight: 0.85 },
  { id: "e-nlp-cv", source: "nlp", target: "cv", relation: "fuses with", weight: 0.65 },
  { id: "e-nlp-kg", source: "nlp", target: "kg", relation: "extracts", weight: 0.92 },

  { id: "e-genai-llm", source: "genai", target: "llm", relation: "realized by", weight: 0.98 },
  { id: "e-genai-rag", source: "genai", target: "rag", relation: "verified by", weight: 0.85 },
  { id: "e-genai-kg", source: "genai", target: "kg", relation: "navigates", weight: 0.8 },

  { id: "e-llm-rag", source: "llm", target: "rag", relation: "augmented by", weight: 1 },
  { id: "e-llm-kg", source: "llm", target: "kg", relation: "reasons over", weight: 0.9 },

  { id: "e-nn-kg", source: "nn", target: "kg", relation: "complements", weight: 0.72 },
  { id: "e-emb-rag", source: "emb", target: "rag", relation: "retrieves for", weight: 0.82 },
  { id: "e-trans-llm", source: "trans", target: "llm", relation: "backbone of", weight: 0.96 },
];

export const CATEGORY_META: Record<
  NodeCategory,
  { label: string; color: string; bg: string; border: string }
> = {
  core: {
    label: "Core Hub",
    color: "#c4b5fd",
    bg: "rgba(139, 92, 246, 0.16)",
    border: "rgba(139, 92, 246, 0.48)",
  },
  discipline: {
    label: "Discipline",
    color: "#93c5fd",
    bg: "rgba(59, 130, 246, 0.15)",
    border: "rgba(59, 130, 246, 0.42)",
  },
  architecture: {
    label: "Architecture",
    color: "#67e8f9",
    bg: "rgba(34, 211, 238, 0.14)",
    border: "rgba(34, 211, 238, 0.4)",
  },
  frontier: {
    label: "Frontier",
    color: "#a78bfa",
    bg: "rgba(139, 92, 246, 0.14)",
    border: "rgba(167, 139, 250, 0.42)",
  },
};

// Real 3D XYZ coordinates (distinct depth layers for orbital exploration)
const DEMO_Z_OFFSETS: Record<string, number> = {
  ai: 0,
  ml: 1.55,
  dl: -1.4,
  nn: 2.15,
  nlp: -1.2,
  cv: 1.85,
  genai: 1.35,
  llm: -2.05,
  rag: 1.9,
  emb: -2.25,
  kg: -0.95,
  trans: 1.75,
};

export function getDemoGraph3D(): GraphPayload {
  const nodes: GraphNode3D[] = KNOWLEDGE_NODES.map((n) => ({
    id: n.id,
    label: n.label,
    category: n.category,
    summary: n.summary,
    keyInsights: n.keyInsights,
    documentsIndexed: n.documentsIndexed,
    confidence: n.confidence,
    cluster: n.cluster,
    position: {
      x: Number((n.position.x / 68).toFixed(3)),
      y: Number((-n.position.y / 68).toFixed(3)),
      z: DEMO_Z_OFFSETS[n.id] ?? 0,
    },
  }));

  const edges: GraphEdge3D[] = KNOWLEDGE_EDGES.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    relation: e.relation,
    weight: e.weight,
  }));

  return { source: "demo", nodes, edges };
}
