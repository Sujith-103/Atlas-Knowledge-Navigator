"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Sparkles, Compass } from "lucide-react";
import type { KnowledgeGapsPayload } from "@/lib/graph-types";

interface GapAnalysisPanelProps {
  gaps: KnowledgeGapsPayload | null;
  loading: boolean;
  onFocusNode: (nodeId: string) => void;
  onHighlightPair: (sourceId: string, targetId: string) => void;
  onIsolateCluster: (clusterName: string) => void;
}

export function GapAnalysisPanel({
  gaps,
  loading,
  onFocusNode,
  onHighlightPair,
  onIsolateCluster,
}: GapAnalysisPanelProps) {
  if (loading && !gaps) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-xs text-[#94A3B8]">
        Running experimental knowledge gap analysis...
      </div>
    );
  }

  if (!gaps) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-xs text-[#94A3B8]">
        Gap analysis requires a live PostgreSQL graph connection.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className="rounded-2xl border border-amber-400/25 bg-amber-500/8 p-3 text-[11px] leading-relaxed text-amber-100/90">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-[0.12em] uppercase text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>Experimental Analysis</span>
        </div>
        <p className="mt-1">
          Verified structural observations are separated from algorithmic link suggestions. Suggested links are never stored as facts.
        </p>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Isolated", value: gaps.summary.isolated_count, color: "text-rose-300" },
          { label: "Weak Clusters", value: gaps.summary.weak_cluster_count, color: "text-amber-200" },
          { label: "Suggestions", value: gaps.summary.suggestion_count, color: "text-[#67E8F9]" },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 text-center">
            <p className={`font-display text-lg font-semibold ${stat.color}`}>{stat.value}</p>
            <p className="font-mono text-[9px] uppercase text-[#64748B]">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Verified: Isolated Nodes */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
        <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] text-emerald-300 uppercase">
          <CheckCircle2 className="h-3 w-3" />
          <span>Verified: Isolated Nodes ({gaps.isolated_nodes.length})</span>
        </div>
        <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
          {gaps.isolated_nodes.map((node) => (
            <button
              key={node.node_id}
              type="button"
              onClick={() => onFocusNode(node.node_id)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5 text-left text-[11px] text-[#E2E8F0] hover:border-[#22D3EE]/40"
            >
              <span className="truncate font-medium">{node.label}</span>
              <span className="shrink-0 font-mono text-[9px] text-[#94A3B8]">{node.cluster}</span>
            </button>
          ))}
          {gaps.isolated_nodes.length === 0 && (
            <p className="text-[11px] text-[#64748B]">Every node has at least one verified edge.</p>
          )}
        </div>
      </div>

      {/* Verified: Weakly Connected Clusters */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
        <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] text-emerald-300 uppercase">
          <CheckCircle2 className="h-3 w-3" />
          <span>Verified: Weak Clusters ({gaps.weakly_connected_clusters.length})</span>
        </div>
        <div className="mt-2 space-y-1.5">
          {gaps.weakly_connected_clusters.map((wc) => (
            <button
              key={wc.cluster}
              type="button"
              onClick={() => onIsolateCluster(wc.cluster)}
              className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5 text-left text-[11px] text-[#E2E8F0] hover:border-amber-400/40"
            >
              <span className="truncate font-medium">{wc.cluster}</span>
              <span className="shrink-0 font-mono text-[9.5px] text-amber-200">
                {wc.node_count} nodes • {wc.bridge_edges} bridge(s)
              </span>
            </button>
          ))}
          {gaps.weakly_connected_clusters.length === 0 && (
            <p className="text-[11px] text-[#64748B]">All multi-node clusters are well bridged.</p>
          )}
        </div>
      </div>

      {/* Algorithmic Suggestions: Potential Missing Links */}
      <div className="rounded-2xl border border-[#22D3EE]/25 bg-[#22D3EE]/[0.05] p-3">
        <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] text-[#67E8F9] uppercase">
          <Sparkles className="h-3 w-3" />
          <span>Algorithmic Suggestions ({gaps.missing_relationship_suggestions.length})</span>
        </div>
        <p className="mt-1 text-[10px] text-[#94A3B8]">
          Computed from pgvector cosine similarity — investigate before trusting.
        </p>
        <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
          {gaps.missing_relationship_suggestions.map((s) => (
            <button
              key={`${s.source_id}-${s.target_id}`}
              type="button"
              onClick={() => onHighlightPair(s.source_id, s.target_id)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#22D3EE]/20 bg-[#070B18]/75 px-2.5 py-2 text-left text-[11px] text-[#E2E8F0] hover:border-[#22D3EE]/50"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <Compass className="h-3 w-3 shrink-0 text-[#22D3EE]" />
                <span className="truncate">
                  {s.source_label} ↔ {s.target_label}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[9.5px] text-[#67E8F9]">
                {Math.round(s.similarity * 100)}%
              </span>
            </button>
          ))}
          {gaps.missing_relationship_suggestions.length === 0 && (
            <p className="text-[11px] text-[#64748B]">
              No high-similarity missing links detected yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
