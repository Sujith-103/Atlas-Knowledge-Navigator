"use client";

import React, { useState } from "react";
import {
  FolderKanban,
  Plus,
  RefreshCw,
  Trash2,
  GitMerge,
  Undo2,
  Loader2,
  Tag,
} from "lucide-react";
import {
  mergeEntities,
  reprocessDocumentV2,
  safeDeleteDocumentV2,
  separateEntityMerge,
  updateDocumentMetadata,
  upsertCollection,
} from "@/lib/api";
import type {
  CollectionRecord,
  DuplicateCandidate,
  EntityMergeRecord,
  V2DocumentRecord,
} from "@/lib/graph-types";

interface CollectionsAndEntitiesPanelProps {
  workspaceId: string;
  collections: CollectionRecord[];
  documents: V2DocumentRecord[];
  duplicates: DuplicateCandidate[];
  merges: EntityMergeRecord[];
  onFilterCollection: (name: string | null) => void;
  onRefreshAll: () => Promise<void>;
}

export function CollectionsAndEntitiesPanel({
  workspaceId,
  collections,
  documents,
  duplicates,
  merges,
  onFilterCollection,
  onRefreshAll,
}: CollectionsAndEntitiesPanelProps) {
  const [newColName, setNewColName] = useState("");
  const [newColColor, setNewColColor] = useState("#8B5CF6");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});

  const runAction = async (key: string, fn: () => Promise<string>) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      const msg = await fn();
      setFeedback(msg);
      await onRefreshAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {feedback && (
        <div className="rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-3 py-2 text-[11px] text-[#BAE6FD]">
          {feedback}
        </div>
      )}

      {/* Collections */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
        <div className="flex items-center gap-2 font-mono text-[10.5px] tracking-[0.12em] text-[#C4B5FD] uppercase">
          <FolderKanban className="h-3.5 w-3.5" />
          <span>Collections ({collections.length})</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newColName.trim()) return;
            void runAction("create-col", async () => {
              await upsertCollection(
                { name: newColName.trim(), color: newColColor },
                workspaceId
              );
              setNewColName("");
              return `Saved collection "${newColName.trim()}".`;
            });
          }}
          className="mt-2.5 flex items-center gap-2"
        >
          <input
            type="text"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="New collection name..."
            className="h-8 flex-1 rounded-lg border border-white/[0.1] bg-[#070B18] px-2.5 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#22D3EE]/50 focus:outline-none"
          />
          <input
            type="color"
            value={newColColor}
            onChange={(e) => setNewColColor(e.target.value)}
            aria-label="Collection color"
            className="h-8 w-8 cursor-pointer rounded-lg border border-white/[0.1] bg-transparent p-0.5"
          />
          <button
            type="submit"
            disabled={!newColName.trim() || busyKey === "create-col"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/30 text-[#E9D5FF] hover:bg-[#8B5CF6]/45 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => onFilterCollection(null)}
            className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[10.5px] text-[#CBD5E1] hover:border-[#22D3EE]/40"
          >
            All Sources
          </button>
          {collections.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onFilterCollection(c.name)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[10.5px] text-[#E2E8F0] hover:border-[#22D3EE]/45"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
              <span>{c.name}</span>
              <span className="font-mono text-[9px] text-[#64748B]">{c.document_count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Documents with version / tags / safe delete */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
        <p className="font-mono text-[10px] tracking-[0.12em] text-[#94A3B8] uppercase">
          Indexed Sources ({documents.length})
        </p>
        <div className="mt-2 max-h-60 space-y-2 overflow-y-auto pr-1">
          {documents.map((doc) => {
            const draft = tagDrafts[doc.id] ?? (doc.tags || []).join(", ");
            return (
              <div
                key={doc.id}
                className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-medium text-[#F8FAFC]">
                      {doc.filename}
                    </p>
                    <p className="mt-0.5 font-mono text-[9.5px] text-[#64748B]">
                      v{doc.version} • {doc.chunk_count} chunks • {doc.status}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title="Reprocess document (increments version)"
                      disabled={busyKey === `reproc-${doc.id}`}
                      onClick={() =>
                        void runAction(`reproc-${doc.id}`, async () => {
                          await reprocessDocumentV2(doc.id, workspaceId);
                          return `Queued v${doc.version + 1} reprocessing for ${doc.filename}.`;
                        })
                      }
                      className="rounded-lg border border-white/[0.08] p-1.5 text-[#CBD5E1] hover:border-[#22D3EE]/40 hover:text-[#22D3EE]"
                    >
                      {busyKey === `reproc-${doc.id}` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Safe delete (preserves entities supported by other documents)"
                      disabled={busyKey === `del-${doc.id}`}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `Delete "${doc.filename}"? Entities and relationships still supported by other documents will be preserved.`
                          )
                        ) {
                          return;
                        }
                        void runAction(`del-${doc.id}`, async () => {
                          await safeDeleteDocumentV2(doc.id, workspaceId);
                          return `Safely deleted ${doc.filename}.`;
                        });
                      }}
                      className="rounded-lg border border-white/[0.08] p-1.5 text-[#94A3B8] hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex items-center gap-1.5">
                  <select
                    aria-label={`Collection for ${doc.filename}`}
                    value={doc.collection}
                    onChange={(e) =>
                      void runAction(`col-${doc.id}`, async () => {
                        await updateDocumentMetadata(
                          doc.id,
                          { collection: e.target.value },
                          workspaceId
                        );
                        return `Moved ${doc.filename} to ${e.target.value}.`;
                      })
                    }
                    className="h-7 rounded-lg border border-white/[0.09] bg-[#070B18] px-2 text-[10.5px] text-[#E2E8F0]"
                  >
                    {collections.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <div className="relative flex flex-1 items-center">
                    <Tag className="pointer-events-none absolute left-2 h-2.5 w-2.5 text-[#64748B]" />
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setTagDrafts((prev) => ({ ...prev, [doc.id]: e.target.value }))
                      }
                      onBlur={() => {
                        const tags = draft
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean);
                        void runAction(`tag-${doc.id}`, async () => {
                          await updateDocumentMetadata(doc.id, { tags }, workspaceId);
                          return `Updated tags for ${doc.filename}.`;
                        });
                      }}
                      placeholder="tags, comma, sep"
                      className="h-7 w-full rounded-lg border border-white/[0.09] bg-[#070B18] pl-6 pr-2 text-[10.5px] text-[#CBD5E1] placeholder-[#475569] focus:border-[#22D3EE]/40 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            );
          })}
          {documents.length === 0 && (
            <p className="text-[11px] text-[#64748B]">No documents indexed in this workspace.</p>
          )}
        </div>
      </div>

      {/* Duplicate Entity Resolution */}
      <div className="rounded-2xl border border-[#8B5CF6]/25 bg-[#8B5CF6]/[0.05] p-3.5">
        <div className="flex items-center gap-1.5 font-mono text-[10.5px] tracking-[0.12em] text-[#C4B5FD] uppercase">
          <GitMerge className="h-3.5 w-3.5" />
          <span>Duplicate Candidates ({duplicates.length})</span>
        </div>
        <p className="mt-1 text-[10px] text-[#94A3B8]">
          No auto-merging by name alone. Confirm merges manually; every merge is reversible.
        </p>

        <div className="mt-2.5 max-h-52 space-y-2 overflow-y-auto pr-1">
          {duplicates.map((cand) => (
            <div
              key={`${cand.entity_a_id}-${cand.entity_b_id}`}
              className="rounded-xl border border-white/[0.08] bg-[#070B18]/85 p-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#F8FAFC]">
                <span className="truncate">
                  {cand.entity_a_label} ≈ {cand.entity_b_label}
                </span>
                <span className="shrink-0 font-mono text-[9.5px] text-[#67E8F9]">
                  {Math.round(cand.combined_score * 100)}%
                </span>
              </div>
              <p className="mt-1 text-[10px] text-[#94A3B8]">
                {cand.reasons.join(" • ")}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busyKey === `merge-${cand.entity_a_id}-${cand.entity_b_id}`}
                  onClick={() =>
                    void runAction(`merge-${cand.entity_a_id}-${cand.entity_b_id}`, async () => {
                      await mergeEntities(
                        cand.entity_a_id,
                        cand.entity_b_id,
                        cand.combined_score,
                        workspaceId
                      );
                      return `Merged "${cand.entity_b_label}" into "${cand.entity_a_label}".`;
                    })
                  }
                  className="rounded-lg border border-[#8B5CF6]/45 bg-[#8B5CF6]/20 px-2 py-1 text-[10px] text-[#E9D5FF] hover:bg-[#8B5CF6]/35"
                >
                  Keep “{cand.entity_a_label}”
                </button>
                <button
                  type="button"
                  disabled={busyKey === `merge-${cand.entity_b_id}-${cand.entity_a_id}`}
                  onClick={() =>
                    void runAction(`merge-${cand.entity_b_id}-${cand.entity_a_id}`, async () => {
                      await mergeEntities(
                        cand.entity_b_id,
                        cand.entity_a_id,
                        cand.combined_score,
                        workspaceId
                      );
                      return `Merged "${cand.entity_a_label}" into "${cand.entity_b_label}".`;
                    })
                  }
                  className="rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 py-1 text-[10px] text-[#CBD5E1] hover:border-[#22D3EE]/40"
                >
                  Keep “{cand.entity_b_label}”
                </button>
              </div>
            </div>
          ))}
          {duplicates.length === 0 && (
            <p className="text-[11px] text-[#64748B]">
              No duplicate entity candidates above threshold.
            </p>
          )}
        </div>

        {/* Reversible Merge History */}
        {merges.length > 0 && (
          <div className="mt-3 border-t border-white/[0.08] pt-3">
            <p className="font-mono text-[10px] uppercase text-[#94A3B8]">
              Merge History ({merges.length})
            </p>
            <div className="mt-1.5 space-y-1.5">
              {merges.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-1.5 text-[10.5px]"
                >
                  <span className="truncate text-[#CBD5E1]">
                    {m.merged_label} → {m.canonical_label}
                  </span>
                  <button
                    type="button"
                    disabled={busyKey === `sep-${m.id}`}
                    onClick={() =>
                      void runAction(`sep-${m.id}`, async () => {
                        await separateEntityMerge(m.id, workspaceId);
                        return `Separated and restored "${m.merged_label}".`;
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-[#22D3EE]/35 px-2 py-0.5 text-[9.5px] text-[#67E8F9] hover:bg-[#22D3EE]/15"
                  >
                    <Undo2 className="h-2.5 w-2.5" />
                    <span>Separate</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
