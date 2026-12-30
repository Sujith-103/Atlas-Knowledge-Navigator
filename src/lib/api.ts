import type {
  DocumentRecord,
  GraphPayload,
  HealthStatus,
  SemanticSearchResult,
} from "./graph-types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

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
  onProgress: (percent: number) => void
): Promise<DocumentRecord[]> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/api/documents/upload`);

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
