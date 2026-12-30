import type {
  ClustersPayload,
  CollectionRecord,
  DocumentRecord,
  DuplicateCandidate,
  EntityMergeRecord,
  ExplorerQueryResult,
  GraphPayload,
  HealthStatus,
  KnowledgeGapsPayload,
  RelationshipDetail,
  SemanticSearchResult,
  ShortestPathResult,
  V2DocumentRecord,
} from "./graph-types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

function v2Headers(workspaceId = "default", extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = {
    "X-Atlas-Workspace": workspaceId,
    ...extra,
  };
  const key = process.env.NEXT_PUBLIC_ATLAS_API_KEY;
  if (key) headers["X-API-Key"] = key;
  return headers;
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: string; message?: string };
    if (typeof data.detail === "string") return data.detail;
    if (typeof data.message === "string") return data.message;
  } catch {
    // Fallback below
  }
  return `Request failed with HTTP ${res.status}`;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthStatus> {
  const res = await fetch(`${API_BASE_URL}/api/health`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as HealthStatus;
}

export async function fetchDocuments(signal?: AbortSignal): Promise<DocumentRecord[]> {
  const res = await fetch(`${API_BASE_URL}/api/documents`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as DocumentRecord[];
}

export async function deleteDocument(id: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/documents/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function fetchLiveGraph(signal?: AbortSignal): Promise<GraphPayload> {
  const res = await fetch(`${API_BASE_URL}/api/graph`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as GraphPayload;
}

export async function semanticSearch(
  query: string,
  limit = 6
): Promise<SemanticSearchResult[]> {
  const res = await fetch(`${API_BASE_URL}/api/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as SemanticSearchResult[];
}

export function uploadDocumentsWithProgress(
  files: File[],
  onProgress: (percent: number) => void,
  opts?: { collection?: string; tags?: string; workspaceId?: string }
): Promise<DocumentRecord[]> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));
    if (opts?.collection) formData.append("collection", opts.collection);
    if (opts?.tags) formData.append("tags", opts.tags);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/api/documents/upload`);
    if (opts?.workspaceId) {
      xhr.setRequestHeader("X-Atlas-Workspace", opts.workspaceId);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.round((event.loaded / event.total) * 100);
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as DocumentRecord[]);
        } catch {
          reject(new Error("Invalid JSON response from backend."));
        }
      } else {
        try {
          const data = JSON.parse(xhr.responseText) as { detail?: string };
          reject(new Error(data.detail || `Upload failed with HTTP ${xhr.status}`));
        } catch {
          reject(new Error(`Upload failed with HTTP ${xhr.status}`));
        }
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          `Cannot reach Atlas backend at ${API_BASE_URL}. Start FastAPI to upload documents.`
        )
      );
    };

    xhr.send(formData);
  });
}

/* ── ATLAS v2.0 API Client ── */

export interface V2GraphFilters {
  nodeTypes?: string[];
  relationTypes?: string[];
  documentIds?: string[];
  collection?: string;
  cluster?: string;
  minConfidence?: number;
}

export async function fetchV2Graph(
  filters?: V2GraphFilters,
  workspaceId = "default",
  signal?: AbortSignal
): Promise<GraphPayload> {
  const params = new URLSearchParams();
  if (filters?.nodeTypes?.length) params.set("node_types", filters.nodeTypes.join(","));
  if (filters?.relationTypes?.length) params.set("relation_types", filters.relationTypes.join(","));
  if (filters?.documentIds?.length) params.set("document_ids", filters.documentIds.join(","));
  if (filters?.collection) params.set("collection", filters.collection);
  if (filters?.cluster) params.set("cluster", filters.cluster);
  if (filters?.minConfidence && filters.minConfidence > 0) {
    params.set("min_confidence", String(filters.minConfidence));
  }
  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/v2/graph${qs ? `?${qs}` : ""}`, {
    headers: v2Headers(workspaceId),
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as GraphPayload;
}

export async function fetchRelationshipDetail(
  relId: string,
  workspaceId = "default"
): Promise<RelationshipDetail> {
  const res = await fetch(`${API_BASE_URL}/api/v2/relationships/${encodeURIComponent(relId)}`, {
    headers: v2Headers(workspaceId),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as RelationshipDetail;
}

export async function fetchDuplicateCandidates(
  minScore = 0.62,
  workspaceId = "default"
): Promise<{ candidate_count: number; candidates: DuplicateCandidate[]; note: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/v2/entities/duplicates?min_score=${encodeURIComponent(String(minScore))}`,
    { headers: v2Headers(workspaceId), cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as {
    candidate_count: number;
    candidates: DuplicateCandidate[];
    note: string;
  };
}

export async function fetchEntityMerges(workspaceId = "default"): Promise<EntityMergeRecord[]> {
  const res = await fetch(`${API_BASE_URL}/api/v2/entities/merges`, {
    headers: v2Headers(workspaceId),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as EntityMergeRecord[];
}

export async function mergeEntities(
  canonicalId: string,
  duplicateId: string,
  similarity?: number,
  workspaceId = "default"
): Promise<{ merge_id: string; canonical_entity_id: string; merged_label: string }> {
  const res = await fetch(`${API_BASE_URL}/api/v2/entities/merge`, {
    method: "POST",
    headers: v2Headers(workspaceId, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      canonical_id: canonicalId,
      duplicate_id: duplicateId,
      reason: "manual review",
      similarity: similarity ?? null,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as {
    merge_id: string;
    canonical_entity_id: string;
    merged_label: string;
  };
}

export async function separateEntityMerge(
  mergeId: string,
  workspaceId = "default"
): Promise<{ restored_entity_id: string; restored_label: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/v2/entities/separate/${encodeURIComponent(mergeId)}`,
    { method: "POST", headers: v2Headers(workspaceId) }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as { restored_entity_id: string; restored_label: string };
}

export async function fetchClusters(workspaceId = "default"): Promise<ClustersPayload> {
  const res = await fetch(`${API_BASE_URL}/api/v2/clusters`, {
    headers: v2Headers(workspaceId),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as ClustersPayload;
}

export async function fetchShortestPath(
  source: string,
  target: string,
  workspaceId = "default"
): Promise<ShortestPathResult> {
  const params = new URLSearchParams({ source, target });
  const res = await fetch(`${API_BASE_URL}/api/v2/path?${params.toString()}`, {
    headers: v2Headers(workspaceId),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as ShortestPathResult;
}

export async function fetchKnowledgeGaps(workspaceId = "default"): Promise<KnowledgeGapsPayload> {
  const res = await fetch(`${API_BASE_URL}/api/v2/gaps`, {
    headers: v2Headers(workspaceId),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as KnowledgeGapsPayload;
}

export async function queryGraphExplorer(
  query: string,
  opts?: { sourceId?: string; targetId?: string; workspaceId?: string }
): Promise<ExplorerQueryResult> {
  const res = await fetch(`${API_BASE_URL}/api/v2/explorer/query`, {
    method: "POST",
    headers: v2Headers(opts?.workspaceId ?? "default", { "Content-Type": "application/json" }),
    body: JSON.stringify({
      query,
      source_id: opts?.sourceId ?? null,
      target_id: opts?.targetId ?? null,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as ExplorerQueryResult;
}

export async function fetchCollections(workspaceId = "default"): Promise<CollectionRecord[]> {
  const res = await fetch(`${API_BASE_URL}/api/v2/collections`, {
    headers: v2Headers(workspaceId),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as CollectionRecord[];
}

export async function upsertCollection(
  payload: { name: string; description?: string; color?: string },
  workspaceId = "default"
): Promise<CollectionRecord> {
  const res = await fetch(`${API_BASE_URL}/api/v2/collections`, {
    method: "POST",
    headers: v2Headers(workspaceId, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as CollectionRecord;
}

export async function fetchV2Documents(
  opts?: { collection?: string; tag?: string; workspaceId?: string }
): Promise<V2DocumentRecord[]> {
  const params = new URLSearchParams();
  if (opts?.collection) params.set("collection", opts.collection);
  if (opts?.tag) params.set("tag", opts.tag);
  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/v2/documents${qs ? `?${qs}` : ""}`, {
    headers: v2Headers(opts?.workspaceId ?? "default"),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as V2DocumentRecord[];
}

export async function updateDocumentMetadata(
  docId: string,
  payload: { collection?: string; tags?: string[] },
  workspaceId = "default"
): Promise<V2DocumentRecord> {
  const res = await fetch(`${API_BASE_URL}/api/v2/documents/${encodeURIComponent(docId)}/metadata`, {
    method: "PATCH",
    headers: v2Headers(workspaceId, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as V2DocumentRecord;
}

export async function reprocessDocumentV2(
  docId: string,
  workspaceId = "default"
): Promise<V2DocumentRecord> {
  const res = await fetch(`${API_BASE_URL}/api/v2/documents/${encodeURIComponent(docId)}/reprocess`, {
    method: "POST",
    headers: v2Headers(workspaceId),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as V2DocumentRecord;
}

export async function safeDeleteDocumentV2(
  docId: string,
  workspaceId = "default"
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/v2/documents/${encodeURIComponent(docId)}`, {
    method: "DELETE",
    headers: v2Headers(workspaceId),
  });
  if (!res.ok) throw new Error(await parseError(res));
}
