"use client";

import React, { useState } from "react";
import { Sparkles, Route, Search, ArrowRight, FileText, Loader2 } from "lucide-react";
import { fetchShortestPath, queryGraphExplorer } from "@/lib/api";
import type {
  ExplorerQueryResult,
  GraphNode3D,
  ShortestPathResult,
} from "@/lib/graph-types";

interface ExplorerPanelProps {
  nodes: GraphNode3D[];
  workspaceId: string;
  onHighlight: (opts: {
    nodeIds: string[];
    edgeIds: string[];
    focusNodeId?: string | null;
  }) => void;
  onInspectEdge: (edgeId: string) => void;
  onClearHighlight: () => void;
}

const PRESET_QUERIES = [
  "What connects RAG and Machine Learning?",
  "Find concepts shared across multiple documents.",
  "Show all concepts related to PostgreSQL.",
  "Which documents discuss semantic search?",
];

export function ExplorerPanel({
  nodes,
  workspaceId,
  onHighlight,
  onInspectEdge,
  onClearHighlight,
}: ExplorerPanelProps) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExplorerQueryResult | null>(null);

  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [pathLoading, setPathLoading] = useState(false);
  const [pathResult, setPathResult] = useState<ShortestPathResult | null>(null);

  const sortedNodes = [...nodes].sort((a, b) => a.label.localeCompare(b.label));

  const runQuery = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setLoading(true);
    setError(null);
    setPathResult(null);
    try {
      const res = await queryGraphExplorer(trimmed, { workspaceId });
      setResult(res);
      onHighlight({
        nodeIds: res.node_ids,
        edgeIds: res.edge_ids,
        focusNodeId: res.focus_node_id,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
    } finally {
      setLoading(false);
    }
  };

  const runShortestPath = async () => {
    if (!sourceId || !targetId) return;
    setPathLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetchShortestPath(sourceId, targetId, workspaceId);
      setPathResult(res);
      if (res.found) {
        onHighlight({
          nodeIds: res.node_ids,
          edgeIds: res.edge_ids,
          focusNodeId: res.node_ids[0] ?? null,
        });
      } else {
        onHighlight({ nodeIds: [sourceId, targetId], edgeIds: [], focusNodeId: sourceId });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Path query failed.");
    } finally {
      setPathLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Natural Language Explorer */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.12em] text-[#C4B5FD] uppercase">
          <Sparkles className="h-3.5 w-3.5" />
          <span>AI Graph Explorer</span>
        </div>
        <p className="mt-1 text-[11px] text-[#94A3B8]">
          Ask natural-language questions against real PostgreSQL + pgvector graph data.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runQuery(query);
          }}
          className="mt-3 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about connections, docs, concepts..."
              className="h-9 w-full rounded-xl border border-white/[0.1] bg-[#070B18]/80 pl-8 pr-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#22D3EE]/50 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex h-9 items-center justify-center rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] px-3 text-xs font-medium text-white transition-opacity disabled:opacity-40"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Ask"}
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {PRESET_QUERIES.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => void runQuery(preset)}
              className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-left text-[10.5px] text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/40 hover:text-[#22D3EE]"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Shortest Path Finder */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.12em] text-[#22D3EE] uppercase">
          <Route className="h-3.5 w-3.5" />
          <span>Shortest Path Finder</span>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2">
          <select
            aria-label="Source concept"
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="h-9 rounded-xl border border-white/[0.1] bg-[#070B18] px-2.5 text-xs text-[#F8FAFC] focus:border-[#22D3EE]/50 focus:outline-none"
          >
            <option value="">Select source entity...</option>
            {sortedNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Target concept"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="h-9 rounded-xl border border-white/[0.1] bg-[#070B18] px-2.5 text-xs text-[#F8FAFC] focus:border-[#22D3EE]/50 focus:outline-none"
          >
            <option value="">Select target entity...</option>
            {sortedNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!sourceId || !targetId || pathLoading}
            onClick={() => void runShortestPath()}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/12 text-xs font-medium text-[#BAE6FD] transition-colors hover:bg-[#22D3EE]/20 disabled:opacity-40"
          >
            {pathLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Route className="h-3.5 w-3.5" />}
            <span>Trace Shortest Path</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="rounded-2xl border border-[#8B5CF6]/30 bg-[#0B1021]/90 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9.5px] uppercase text-emerald-300">
              {result.intent} • grounded
            </span>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                onClearHighlight();
              }}
              className="text-[10.5px] text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              Clear highlight
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#E2E8F0]">{result.explanation}</p>

          {result.citations.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <p className="font-mono text-[10px] tracking-[0.12em] text-[#64748B] uppercase">
                Citations ({result.citations.length})
              </p>
              {result.citations.map((c, idx) => (
                <button
                  key={`${c.id}-${idx}`}
                  type="button"
                  onClick={() => {
                    if (c.kind === "relationship") onInspectEdge(c.id);
                    else if (c.kind === "entity") {
                      onHighlight({ nodeIds: [c.id], edgeIds: [], focusNodeId: c.id });
                    }
                  }}
                  className="block w-full rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 text-left transition-colors hover:border-[#22D3EE]/35"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E2E8F0]">
                    <FileText className="h-3 w-3 shrink-0 text-[#22D3EE]" />
                    <span className="truncate">{c.label}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10.5px] text-[#94A3B8]">{c.snippet}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {pathResult && (
        <div className="rounded-2xl border border-[#22D3EE]/30 bg-[#0B1021]/90 p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase text-[#67E8F9]">
              {pathResult.found ? `${pathResult.hops} hop(s) found` : "No path found"}
            </span>
            <button
              type="button"
              onClick={() => {
                setPathResult(null);
                onClearHighlight();
              }}
              className="text-[10.5px] text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              Clear
            </button>
          </div>
          {pathResult.steps.length > 0 && (
            <div className="mt-2.5 space-y-2">
              {pathResult.steps.map((step) => (
                <button
                  key={step.edge_id}
                  type="button"
                  onClick={() => onInspectEdge(step.edge_id)}
                  className="flex w-full items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2 text-left text-[11px] text-[#E2E8F0] hover:border-[#22D3EE]/40"
                >
                  <span className="truncate font-medium">{step.from_label}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-[#22D3EE]" />
                  <span className="shrink-0 font-mono text-[9.5px] text-[#67E8F9]">
                    {step.relation}
                  </span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-[#22D3EE]" />
                  <span className="truncate font-medium">{step.to_label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
