"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  UploadCloud,
  FileText,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  Database,
  Cpu,
} from "lucide-react";
import {
  API_BASE_URL,
  deleteDocument,
  fetchDocuments,
  fetchHealth,
  semanticSearch,
  uploadDocumentsWithProgress,
} from "@/lib/api";
import type {
  DocumentRecord,
  HealthStatus,
  SemanticSearchResult,
} from "@/lib/graph-types";
import { cn } from "@/lib/utils";

const ACCEPTED_EXT = [".pdf", ".docx", ".txt", ".md", ".zip"];

interface DocumentUploadPanelProps {
  onGraphUpdated: () => void;
  onFocusEntity: (entityId: string) => void;
}

export function DocumentUploadPanel({
  onGraphUpdated,
  onFocusEntity,
}: DocumentUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SemanticSearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const h = await fetchHealth();
      setHealth(h);
      setBackendError(null);
      if (h.database.connected) {
        const docs = await fetchDocuments();
        setDocuments(docs);
      } else {
        setDocuments([]);
      }
    } catch (err) {
      setHealth(null);
      setDocuments([]);
      setBackendError(
        err instanceof Error ? err.message : `Backend unreachable at ${API_BASE_URL}`
      );
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStatus]);

  // Poll while any document is still processing
  useEffect(() => {
    const hasActive = documents.some(
      (d) =>
        d.status === "queued" ||
        d.status === "extracting" ||
        d.status === "embedding" ||
        d.status === "extracting_graph"
    );
    if (!hasActive) return;

    const interval = window.setInterval(async () => {
      try {
        const updated = await fetchDocuments();
        setDocuments(updated);
        const nowDone = updated.some((d) => d.status === "completed");
        if (nowDone) onGraphUpdated();
      } catch {
        // Keep last state silently during transient poll error
      }
    }, 1800);

    return () => window.clearInterval(interval);
  }, [documents, onGraphUpdated]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const invalid = files.filter((f) => {
      const lower = f.name.toLowerCase();
      return !ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
    });
    if (invalid.length > 0) {
      setUploadError(
        `Unsupported file(s): ${invalid.map((f) => f.name).join(", ")}. Allowed: PDF, DOCX, TXT, MD, ZIP.`
      );
      return;
    }

    setUploadError(null);
    setUploading(true);
    setUploadProgress(0);

    try {
      const created = await uploadDocumentsWithProgress(files, setUploadProgress);
      setDocuments((prev) => [...created, ...prev.filter((p) => !created.some((c) => c.id === p.id))]);
      onGraphUpdated();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    setUploadError(null);
    try {
      await deleteDocument(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      onGraphUpdated();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to delete document.");
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await semanticSearch(searchQuery.trim(), 5);
      setSearchResults(res);
    } catch (err) {
      setSearchResults(null);
      setSearchError(err instanceof Error ? err.message : "Semantic search failed.");
    } finally {
      setSearching(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="mb-8 w-full min-w-0 overflow-hidden rounded-3xl border border-white/[0.1] bg-[#070B18]/82 p-4 shadow-[0_24px_70px_-30px_rgba(0,0,0,0.8)] backdrop-blur-2xl sm:p-6">
      {/* Header + live dependency status */}
      <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#F8FAFC]">
            Document Ingestion Pipeline
          </h3>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Upload PDF, DOCX, TXT, Markdown, or ZIP archives to extract entities, relationships, and pgvector embeddings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Database Status */}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px]",
              checkingHealth
                ? "border-white/[0.12] bg-white/[0.04] text-[#94A3B8]"
                : health?.database.connected && health?.database.pgvector
                  ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-400/30 bg-rose-500/10 text-rose-200"
            )}
          >
            <Database className="h-3 w-3" />
            {checkingHealth
              ? "Checking DB…"
              : health?.database.connected
                ? health.database.pgvector
                  ? "PostgreSQL + pgvector"
                  : "PostgreSQL (no pgvector)"
                : "PostgreSQL offline"}
          </span>

          {/* Ollama Status */}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px]",
              checkingHealth
                ? "border-white/[0.12] bg-white/[0.04] text-[#94A3B8]"
                : health?.ollama.reachable &&
                    health.ollama.llm_available &&
                    health.ollama.embed_available
                  ? "border-cyan-400/35 bg-cyan-500/10 text-cyan-200"
                  : "border-amber-400/30 bg-amber-500/10 text-amber-200"
            )}
          >
            <Cpu className="h-3 w-3" />
            {checkingHealth
              ? "Checking Ollama…"
              : health?.ollama.reachable
                ? `${health.ollama.llm_model} • ${
                    health.ollama.embed_available ? health.ollama.embed_model : "embed missing"
                  }`
                : "Ollama offline"}
          </span>

          <button
            type="button"
            onClick={() => void loadStatus()}
            aria-label="Refresh backend status"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-[#94A3B8] transition-colors hover:border-[#22D3EE]/40 hover:text-[#F8FAFC]"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Explicit error when FastAPI or PostgreSQL isn't reachable */}
      {(backendError || (health && !health.database.connected)) && (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] px-4 py-3 text-xs text-amber-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div className="space-y-1">
            <p className="font-medium">
              {backendError
                ? `Atlas FastAPI backend is not reachable (${API_BASE_URL}).`
                : `PostgreSQL is not connected: ${health?.database.error ?? "check DATABASE_URL"}`}
            </p>
            <p className="text-[11px] text-amber-200/80">
              No fake uploads or mock AI extraction will run. Configure Neon PostgreSQL (`DATABASE_URL` in `backend/.env`) and ensure the FastAPI server (`uvicorn app.main:app --reload`) is running to ingest documents into the live 3D graph.
            </p>
          </div>
        </div>
      )}

      <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[1.05fr_1fr]">
        {/* Dropzone */}
        <div className="flex min-w-0 flex-col gap-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files) void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={cn(
              "group flex min-h-[144px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-6 text-center transition-all",
              dragActive
                ? "border-[#22D3EE] bg-[#22D3EE]/[0.08]"
                : "border-white/[0.16] bg-white/[0.025] hover:border-[#8B5CF6]/55 hover:bg-white/[0.045]"
            )}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPTED_EXT.join(",")}
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFiles(e.target.files);
              }}
            />
            {uploading ? (
              <Loader2 className="h-7 w-7 animate-spin text-[#22D3EE]" />
            ) : (
              <UploadCloud className="h-7 w-7 text-[#A78BFA] transition-transform group-hover:-translate-y-0.5 group-hover:text-[#22D3EE]" />
            )}
            <p className="font-display mt-3 text-sm font-medium text-[#F8FAFC]">
              {uploading
                ? `Uploading files… ${uploadProgress ?? 0}%`
                : "Drop documents here or click to browse"}
            </p>
            <p className="mt-1 font-mono text-[10px] tracking-[0.12em] text-[#64748B] uppercase">
              PDF • DOCX • TXT • MD • ZIP (Multiple files supported)
            </p>

            {uploadProgress !== null && (
              <div className="mt-3 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-[width] duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>

          {uploadError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Semantic vector search (pgvector) */}
          <form onSubmit={handleSearch} className="flex w-full min-w-0 gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Semantic search via pgvector…"
                aria-label="Semantic search uploaded documents"
                className="h-9 w-full min-w-0 rounded-full border border-white/[0.1] bg-white/[0.03] pl-9 pr-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#22D3EE]/50 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !health?.database.connected}
              className="shrink-0 rounded-full border border-white/[0.12] bg-white/[0.06] px-4 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-[#22D3EE]/50 hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {searching ? "Searching…" : "Search"}
            </button>
          </form>

          {searchError && <p className="text-[11px] text-rose-300">{searchError}</p>}

          {searchResults && (
            <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#64748B]">
                Semantic Matches ({searchResults.length})
              </p>
              {searchResults.length === 0 ? (
                <p className="text-xs text-[#64748B]">No matching chunks found.</p>
              ) : (
                searchResults.map((r) => (
                  <div
                    key={r.chunk_id}
                    className="rounded-xl border border-white/[0.06] bg-[#0B1021]/80 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[10px] text-[#22D3EE]">
                        {r.filename} • chunk #{r.chunk_index}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#A78BFA]">
                        {(r.similarity * 100).toFixed(1)}%
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#CBD5E1]">{r.content}</p>
                    {r.related_entity_ids.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {r.related_entity_ids.slice(0, 3).map((eid) => (
                          <button
                            key={eid}
                            type="button"
                            onClick={() => onFocusEntity(eid)}
                            className="rounded border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-1.5 py-0.5 font-mono text-[9px] text-[#67E8F9] hover:bg-[#22D3EE]/20"
                          >
                            Focus node →
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Document List & Live Status */}
        <div className="flex min-h-[144px] min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#94A3B8]">
              Indexed Documents ({documents.length})
            </span>
          </div>

          {documents.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-6 text-center text-xs text-[#64748B]">
              <FileText className="mb-2 h-5 w-5 text-white/20" />
              <p>No processed documents in PostgreSQL yet.</p>
            </div>
          ) : (
            <ul data-lenis-prevent className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="rounded-xl border border-white/[0.07] bg-[#0B1021]/85 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[#F8FAFC]">{doc.filename}</p>
                      <p className="mt-0.5 break-words font-mono text-[10px] text-[#64748B]">
                        {formatBytes(doc.file_size)} • {doc.chunk_count} chunks •{" "}
                        {doc.entity_count} entities • {doc.relationship_count} edges
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(doc.id)}
                      aria-label={`Delete ${doc.filename}`}
                      className="shrink-0 rounded-lg p-1 text-[#64748B] transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex min-w-0 items-center gap-1.5 break-words font-mono text-[10px]",
                        doc.status === "completed"
                          ? "text-emerald-300"
                          : doc.status === "failed"
                            ? "text-rose-300"
                            : "text-[#22D3EE]"
                      )}
                    >
                      {doc.status === "completed" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : doc.status === "failed" ? (
                        <AlertCircle className="h-3 w-3" />
                      ) : (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      {doc.stage}
                    </span>
                    <span className="font-mono text-[10px] text-[#64748B]">{doc.progress}%</span>
                  </div>

                  {doc.status !== "completed" && doc.status !== "failed" && (
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-[width] duration-300"
                        style={{ width: `${doc.progress}%` }}
                      />
                    </div>
                  )}

                  {doc.error_message && (
                    <p className="mt-1.5 text-[11px] text-rose-300">{doc.error_message}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
