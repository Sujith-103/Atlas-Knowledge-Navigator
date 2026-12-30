"use client";

import React from "react";
import {
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  X,
  Compass,
  FileText,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CATEGORY_META,
  KNOWLEDGE_EDGES,
  KNOWLEDGE_NODES,
  type KnowledgeNodeData,
} from "@/lib/graph-data";
import { ATLAS_EASE } from "@/lib/animations";
import { cn } from "@/lib/utils";

export type GraphLayoutMode = "preset" | "cose" | "concentric";

interface GraphControlsProps {
  query: string;
  onQueryChange: (val: string) => void;
  layoutMode: GraphLayoutMode;
  onLayoutChange: (mode: GraphLayoutMode) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onReset: () => void;
  onSelectNode: (id: string) => void;
}

const NODE_ALIASES: Record<string, string[]> = {
  ai: ["ai", "artificial"],
  ml: ["ml", "machine"],
  dl: ["dl", "deep"],
  nn: ["nn", "neural", "nets"],
  nlp: ["nlp", "language"],
  cv: ["cv", "vision"],
  genai: ["genai", "gen ai", "generative"],
  llm: ["llm", "llms", "foundation", "qwen"],
  rag: ["rag", "retrieval", "augmented"],
  emb: ["embedding", "embeddings", "vector", "pgvector"],
  kg: ["kg", "knowledge graph", "graph"],
  trans: ["transformer", "attention"],
};

export function GraphToolbar({
  query,
  onQueryChange,
  layoutMode,
  onLayoutChange,
  onZoomIn,
  onZoomOut,
  onFit,
  onReset,
  onSelectNode,
}: GraphControlsProps) {
  const normalizedQuery = query.trim().toLowerCase();
  const matches =
    normalizedQuery.length > 0
      ? KNOWLEDGE_NODES.filter((n) => {
          const aliases = NODE_ALIASES[n.id] ?? [];
          return (
            n.id.toLowerCase().includes(normalizedQuery) ||
            n.label.toLowerCase().includes(normalizedQuery) ||
            n.cluster.toLowerCase().includes(normalizedQuery) ||
            aliases.some((alias) => alias.includes(normalizedQuery))
          );
        }).slice(0, 5)
      : [];

  return (
    <div className="relative z-40 flex flex-col gap-3 border-b border-white/[0.08] bg-[#080C18]/88 px-4 py-3.5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:px-5">
      {/* Search box */}
      <div className="relative w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches.length > 0) {
              e.preventDefault();
              onSelectNode(matches[0].id);
              onQueryChange("");
            } else if (e.key === "Escape") {
              onQueryChange("");
            }
          }}
          placeholder="Search concepts (e.g. RAG, Neural)..."
          aria-label="Search knowledge graph nodes"
          className="h-9 w-full rounded-full border border-white/[0.09] bg-white/[0.035] pl-9 pr-8 text-xs text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-[#22D3EE]/50 focus:bg-white/[0.06] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#64748B] hover:text-[#F8FAFC]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        <AnimatePresence>
          {matches.length > 0 && (
            <motion.ul
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.18 }}
              role="listbox"
              aria-label="Search suggestions"
              className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B1021]/95 p-1.5 shadow-2xl backdrop-blur-2xl"
            >
              {matches.map((node) => {
                const meta = CATEGORY_META[node.category];
                return (
                  <li key={node.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectNode(node.id);
                        onQueryChange("");
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-[#E2E8F0] transition-colors hover:bg-white/[0.06]"
                    >
                      <span className="truncate font-medium">{node.label}</span>
                      <span
                        className="ml-2 shrink-0 rounded-full px-2 py-0.5 font-mono text-[9px] uppercase"
                        style={{ color: meta.color, backgroundColor: meta.bg }}
                      >
                        {meta.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>

      {/* Layout + zoom controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
        <div
          className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.025] p-0.5"
          role="group"
          aria-label="Graph layout"
        >
          {(
            [
              { id: "preset", label: "Constellation" },
              { id: "cose", label: "Force" },
              { id: "concentric", label: "Orbit" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onLayoutChange(mode.id)}
              className={cn(
                "rounded-full px-3 py-1 text-[11px] font-medium transition-all",
                layoutMode === mode.id
                  ? "bg-gradient-to-r from-[#8B5CF6]/30 to-[#22D3EE]/22 text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  : "text-[#94A3B8] hover:text-[#F8FAFC]"
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.025] p-1">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#94A3B8] transition-colors hover:bg-white/[0.08] hover:text-[#F8FAFC]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#94A3B8] transition-colors hover:bg-white/[0.08] hover:text-[#F8FAFC]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onFit}
            aria-label="Fit graph to view"
            title="Fit view"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#94A3B8] transition-colors hover:bg-white/[0.08] hover:text-[#F8FAFC]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            aria-label="Reset graph view"
            title="Reset graph"
            className="flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.08] hover:text-[#22D3EE]"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface NodeInspectorProps {
  node: KnowledgeNodeData | null;
  onSelectNode: (id: string) => void;
  onClear: () => void;
}

export function NodeInspector({ node, onSelectNode, onClear }: NodeInspectorProps) {
  const connected = node
    ? KNOWLEDGE_EDGES.filter((e) => e.source === node.id || e.target === node.id).map((edge) => {
        const otherId = edge.source === node.id ? edge.target : edge.source;
        const otherNode = KNOWLEDGE_NODES.find((n) => n.id === otherId);
        return { edge, node: otherNode };
      })
    : [];

  return (
    <aside className="flex h-full min-h-0 flex-col border-t border-white/[0.08] bg-[#080C18]/78 backdrop-blur-xl lg:overflow-hidden lg:border-l lg:border-t-0">
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
        <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-[#94A3B8] uppercase">
          <Compass className="h-3.5 w-3.5 text-[#22D3EE]" />
          <span>Node Inspector</span>
        </div>
        {node && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Close selected node details"
            className="rounded-full p-1 text-[#64748B] transition-colors hover:bg-white/[0.06] hover:text-[#F8FAFC]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto p-5">
        <AnimatePresence mode="wait">
          {node ? (
            <motion.div
              key={node.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: ATLAS_EASE }}
              className="flex flex-col gap-5"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em]"
                    style={{
                      color: CATEGORY_META[node.category].color,
                      backgroundColor: CATEGORY_META[node.category].bg,
                      borderColor: CATEGORY_META[node.category].border,
                    }}
                  >
                    {CATEGORY_META[node.category].label}
                  </span>
                  <span className="font-mono text-[10px] text-[#64748B]">{node.cluster}</span>
                </div>
                <h3 className="font-display mt-3 text-xl font-semibold tracking-[-0.02em] text-[#F8FAFC]">
                  {node.label}
                </h3>
                <p className="mt-2.5 text-[13px] leading-relaxed text-[#94A3B8]">
                  {node.summary}
                </p>
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-[#64748B]">
                    <FileText className="h-3 w-3 text-[#8B5CF6]" />
                    Indexed Docs
                  </div>
                  <p className="font-display mt-1 text-lg font-semibold text-[#F8FAFC]">
                    {node.documentsIndexed.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-[#64748B]">
                    <Sparkles className="h-3 w-3 text-[#22D3EE]" />
                    Confidence
                  </div>
                  <p className="font-display mt-1 text-lg font-semibold text-[#F8FAFC]">
                    {Math.round(node.confidence * 100)}%
                  </p>
                </div>
              </div>

              {/* Key Insights */}
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#64748B]">
                  Key Insights
                </p>
                <ul className="mt-2.5 space-y-2">
                  {node.keyInsights.map((insight, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-[#CBD5E1]"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22D3EE]" />
                      <span>{insight}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Connected concepts */}
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#64748B]">
                  Connected Nodes ({connected.length})
                </p>
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {connected.map(({ edge, node: target }) => {
                    if (!target) return null;
                    return (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => onSelectNode(target.id)}
                        className="group flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-left transition-all hover:border-[#22D3EE]/35 hover:bg-white/[0.055]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[#E2E8F0] group-hover:text-[#F8FAFC]">
                            {target.label}
                          </p>
                          <p className="font-mono text-[9.5px] text-[#64748B]">
                            {edge.relation}
                          </p>
                        </div>
                        <ArrowRight className="ml-2 h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#22D3EE]" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex h-full min-h-[240px] flex-col items-center justify-center text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.03] text-[#8B5CF6]">
                <Compass className="h-5 w-5" />
              </div>
              <p className="font-display mt-4 text-sm font-medium text-[#F8FAFC]">
                Select any concept node
              </p>
              <p className="mt-1.5 max-w-[230px] text-xs leading-relaxed text-[#64748B]">
                Click a node to highlight its direct semantic neighbors, inspect insights, and traverse connections.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-1.5">
                {["ai", "llm", "rag", "kg"].map((id) => {
                  const n = KNOWLEDGE_NODES.find((item) => item.id === id);
                  if (!n) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectNode(id)}
                      className="rounded-full border border-white/[0.09] bg-white/[0.03] px-3 py-1 text-[11px] text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/45 hover:text-[#22D3EE]"
                    >
                      {n.label}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </aside>
  );
}
