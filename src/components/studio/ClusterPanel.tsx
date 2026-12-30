"use client";

import React, { useState } from "react";
import { Layers, Eye, EyeOff, Focus, GitBranch } from "lucide-react";
import type { ClustersPayload } from "@/lib/graph-types";
import { cn } from "@/lib/utils";

interface ClusterPanelProps {
  clusters: ClustersPayload | null;
  loading: boolean;
  isolatedCluster: string | null;
  collapsedClusters: Set<string>;
  onIsolateCluster: (clusterName: string | null) => void;
  onToggleCollapse: (clusterName: string) => void;
  onHighlightCommunity: (nodeIds: string[]) => void;
  onInspectEdge: (edgeId: string) => void;
}

export function ClusterPanel({
  clusters,
  loading,
  isolatedCluster,
  collapsedClusters,
  onIsolateCluster,
  onToggleCollapse,
  onHighlightCommunity,
  onInspectEdge,
}: ClusterPanelProps) {
  const [mode, setMode] = useState<"domain" | "community">("domain");

  if (loading && !clusters) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-xs text-[#94A3B8]">
        Computing graph clusters...
      </div>
    );
  }

  if (!clusters) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-xs text-[#94A3B8]">
        Connect to the backend to compute live domain and community clusters.
      </div>
    );
  }

  const list = mode === "domain" ? clusters.domain_clusters : clusters.communities;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-white/[0.1] bg-[#070B18] p-0.5">
          <button
            type="button"
            onClick={() => setMode("domain")}
            className={cn(
              "rounded-full px-3 py-1 text-[11px] font-medium transition-colors",
              mode === "domain"
                ? "bg-[#8B5CF6]/30 text-[#F8FAFC]"
                : "text-[#94A3B8] hover:text-[#F8FAFC]"
            )}
          >
            Domain ({clusters.domain_clusters.length})
          </button>
          <button
            type="button"
            onClick={() => setMode("community")}
            className={cn(
              "rounded-full px-3 py-1 text-[11px] font-medium transition-colors",
              mode === "community"
                ? "bg-[#22D3EE]/25 text-[#F8FAFC]"
                : "text-[#94A3B8] hover:text-[#F8FAFC]"
            )}
          >
            Community ({clusters.communities.length})
          </button>
        </div>

        {isolatedCluster && (
          <button
            type="button"
            onClick={() => onIsolateCluster(null)}
            className="text-[10.5px] font-medium text-[#22D3EE] hover:underline"
          >
            Show all
          </button>
        )}
      </div>

      <div className="space-y-2">
        {list.map((cluster) => {
          const isDomain = mode === "domain";
          const isIsolated = isDomain && isolatedCluster === cluster.name;
          const isCollapsed = isDomain && collapsedClusters.has(cluster.name);

          return (
            <div
              key={cluster.id}
              className={cn(
                "rounded-2xl border p-3 transition-colors",
                isIsolated
                  ? "border-[#22D3EE]/50 bg-[#22D3EE]/10"
                  : "border-white/[0.07] bg-white/[0.025]"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: cluster.color, boxShadow: `0 0 8px ${cluster.color}` }}
                  />
                  <span className="truncate font-display text-xs font-semibold text-[#F8FAFC]">
                    {cluster.name}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-[#94A3B8]">
                  {cluster.node_count} nodes
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-[#64748B]">
                <span>{cluster.internal_edges} internal</span>
                <span>{cluster.bridge_edges} bridges</span>
                <span>density {cluster.density}</span>
              </div>

              <div className="mt-2.5 flex items-center gap-1.5">
                {isDomain ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onIsolateCluster(isIsolated ? null : cluster.name)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] transition-colors",
                        isIsolated
                          ? "border-[#22D3EE]/50 bg-[#22D3EE]/20 text-[#BAE6FD]"
                          : "border-white/[0.09] bg-white/[0.03] text-[#CBD5E1] hover:border-[#22D3EE]/40"
                      )}
                    >
                      <Focus className="h-3 w-3" />
                      <span>{isIsolated ? "Isolated" : "Isolate"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCollapse(cluster.name)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2 py-1 text-[10.5px] text-[#CBD5E1] transition-colors hover:border-white/25"
                    >
                      {isCollapsed ? (
                        <>
                          <Eye className="h-3 w-3" />
                          <span>Expand</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" />
                          <span>Collapse</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onHighlightCommunity(cluster.node_ids)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2 py-1 text-[10.5px] text-[#CBD5E1] hover:border-[#22D3EE]/40"
                  >
                    <Layers className="h-3 w-3" />
                    <span>Highlight Community</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Cross-cluster bridge relationships */}
      {clusters.cross_cluster_edges.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] text-[#A78BFA] uppercase">
            <GitBranch className="h-3 w-3" />
            <span>Cross-Cluster Bridges ({clusters.cross_cluster_edges.length})</span>
          </div>
          <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {clusters.cross_cluster_edges.slice(0, 16).map((b) => (
              <button
                key={b.edge_id}
                type="button"
                onClick={() => onInspectEdge(b.edge_id)}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5 text-left text-[10.5px] text-[#CBD5E1] hover:border-[#22D3EE]/40"
              >
                <span className="truncate">
                  {b.source_cluster} → {b.target_cluster}
                </span>
                <span className="shrink-0 font-mono text-[9.5px] text-[#67E8F9]">{b.relation}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
