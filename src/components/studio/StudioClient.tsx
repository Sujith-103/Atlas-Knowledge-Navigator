"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  Box,
  Network,
  Sparkles,
  Layers,
  ShieldCheck,
  AlertTriangle,
  FolderKanban,
  SlidersHorizontal,
  RotateCcw,
  RefreshCw,
  GitBranch,
  Database,
} from "lucide-react";
import { AtlasLogo } from "@/components/ui/AtlasLogo";
import {
  fetchClusters,
  fetchCollections,
  fetchDuplicateCandidates,
  fetchEntityMerges,
  fetchKnowledgeGaps,
  fetchRelationshipDetail,
  fetchV2Documents,
  fetchV2Graph,
} from "@/lib/api";
import type {
  ClustersPayload,
  CollectionRecord,
  DuplicateCandidate,
  EntityMergeRecord,
  GraphPayload,
  KnowledgeGapsPayload,
  RelationshipDetail,
  V2DocumentRecord,
} from "@/lib/graph-types";
import { ExplorerPanel } from "./ExplorerPanel";
import { ClusterPanel } from "./ClusterPanel";
import { RelationshipInspector } from "./RelationshipInspector";
import { GapAnalysisPanel } from "./GapAnalysisPanel";
import { CollectionsAndEntitiesPanel } from "./CollectionsAndEntitiesPanel";
import { cn } from "@/lib/utils";

const KnowledgeGraph3D = dynamic(
  () => import("@/components/graph/KnowledgeGraph3D").then((m) => m.KnowledgeGraph3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[680px] items-center justify-center rounded-3xl border border-white/[0.09] bg-[#070B18]/80 font-mono text-xs tracking-[0.18em] text-[#94A3B8]">
        INITIALIZING 3D GALAXY STUDIO...
      </div>
    ),
  }
);

const KnowledgeGraph2D = dynamic(
  () => import("@/components/graph/KnowledgeGraph").then((m) => m.KnowledgeGraph),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[680px] items-center justify-center rounded-3xl border border-white/[0.09] bg-[#070B18]/80 font-mono text-xs tracking-[0.18em] text-[#94A3B8]">
        LOADING 2D CYTOSCAPE...
      </div>
    ),
  }
);

type StudioTab = "explorer" | "clusters" | "provenance" | "gaps" | "sources";

const TABS: Array<{ id: StudioTab; label: string; icon: React.ElementType }> = [
  { id: "explorer", label: "Explorer", icon: Sparkles },
  { id: "clusters", label: "Clusters", icon: Layers },
  { id: "provenance", label: "Provenance", icon: ShieldCheck },
  { id: "gaps", label: "Gaps", icon: AlertTriangle },
  { id: "sources", label: "Sources", icon: FolderKanban },
];

export function StudioClient() {
  const [workspaceId, setWorkspaceId] = useState("default");
  const [workspaceDraft, setWorkspaceDraft] = useState("default");
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [activeTab, setActiveTab] = useState<StudioTab>("explorer");

  // Live v2 payloads
  const [graph, setGraph] = useState<GraphPayload>({ source: "live", nodes: [], edges: [] });
  const [clusters, setClusters] = useState<ClustersPayload | null>(null);
  const [gaps, setGaps] = useState<KnowledgeGapsPayload | null>(null);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [documents, setDocuments] = useState<V2DocumentRecord[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [merges, setMerges] = useState<EntityMergeRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedNodeTypes, setSelectedNodeTypes] = useState<string[]>([]);
  const [relationType, setRelationType] = useState("");
  const [documentFilter, setDocumentFilter] = useState("");
  const [collectionFilter, setCollectionFilter] = useState("");
  const [minConfidence, setMinConfidence] = useState(0);

  // Interactive graph state
  const [isolatedCluster, setIsolatedCluster] = useState<string | null>(null);
  const [collapsedClusters, setCollapsedClusters] = useState<Set<string>>(new Set());
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<Set<string> | null>(null);
  const [highlightedEdgeIds, setHighlightedEdgeIds] = useState<Set<string> | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);

  // Relationship inspector state
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [edgeDetail, setEdgeDetail] = useState<RelationshipDetail | null>(null);
  const [edgeLoading, setEdgeLoading] = useState(false);
  const [edgeError, setEdgeError] = useState<string | null>(null);

  const loadGraphOnly = useCallback(async () => {
    const payload = await fetchV2Graph(
      {
        nodeTypes: selectedNodeTypes,
        relationTypes: relationType ? [relationType] : undefined,
        documentIds: documentFilter ? [documentFilter] : undefined,
        collection: collectionFilter || undefined,
        minConfidence,
      },
      workspaceId
    );
    setGraph(payload);
  }, [workspaceId, selectedNodeTypes, relationType, documentFilter, collectionFilter, minConfidence]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [g, cl, gp, cols, docs, dups, mgs] = await Promise.all([
        fetchV2Graph(
          {
            nodeTypes: selectedNodeTypes,
            relationTypes: relationType ? [relationType] : undefined,
            documentIds: documentFilter ? [documentFilter] : undefined,
            collection: collectionFilter || undefined,
            minConfidence,
          },
          workspaceId
        ),
        fetchClusters(workspaceId),
        fetchKnowledgeGaps(workspaceId),
        fetchCollections(workspaceId),
        fetchV2Documents({ workspaceId }),
        fetchDuplicateCandidates(0.62, workspaceId),
        fetchEntityMerges(workspaceId),
      ]);
      setGraph(g);
      setClusters(cl);
      setGaps(gp);
      setCollections(cols);
      setDocuments(docs);
      setDuplicates(dups.candidates);
      setMerges(mgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Atlas v2.0 Studio data.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, selectedNodeTypes, relationType, documentFilter, collectionFilter, minConfidence]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(id);
  }, [workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (loading) return;
    const t = window.setTimeout(() => {
      void loadGraphOnly().catch((err) =>
        setError(err instanceof Error ? err.message : "Filter update failed.")
      );
    }, 120);
    return () => window.clearTimeout(t);
  }, [selectedNodeTypes, relationType, documentFilter, collectionFilter, minConfidence, loadGraphOnly, loading]);

  const handleInspectEdge = useCallback(
    async (edgeId: string) => {
      setSelectedEdgeId(edgeId);
      setActiveTab("provenance");
      setEdgeLoading(true);
      setEdgeError(null);
      try {
        const detail = await fetchRelationshipDetail(edgeId, workspaceId);
        setEdgeDetail(detail);
      } catch (err) {
        setEdgeError(err instanceof Error ? err.message : "Could not load relationship provenance.");
        setEdgeDetail(null);
      } finally {
        setEdgeLoading(false);
      }
    },
    [workspaceId]
  );

  const handleExpandNeighbors = useCallback(() => {
    const seedIds = activeNodeId
      ? new Set([activeNodeId])
      : highlightedNodeIds && highlightedNodeIds.size > 0
        ? new Set(highlightedNodeIds)
        : null;
    if (!seedIds) return;
    const expandedNodes = new Set(seedIds);
    const expandedEdges = new Set<string>(highlightedEdgeIds ?? []);
    graph.edges.forEach((e) => {
      if (seedIds.has(e.source) || seedIds.has(e.target)) {
        expandedNodes.add(e.source);
        expandedNodes.add(e.target);
        expandedEdges.add(e.id);
      }
    });
    setHighlightedNodeIds(expandedNodes);
    setHighlightedEdgeIds(expandedEdges);
  }, [activeNodeId, highlightedNodeIds, highlightedEdgeIds, graph.edges]);

  const resetAllFilters = useCallback(() => {
    setSelectedNodeTypes([]);
    setRelationType("");
    setDocumentFilter("");
    setCollectionFilter("");
    setMinConfidence(0);
    setIsolatedCluster(null);
    setCollapsedClusters(new Set());
    setHighlightedNodeIds(null);
    setHighlightedEdgeIds(null);
    setSelectedEdgeId(null);
    setEdgeDetail(null);
    setFocusNodeId(null);
  }, []);

  const nodeTypeFacets = useMemo(
    () => graph.facets?.node_types ?? Array.from(new Set(graph.nodes.map((n) => n.category))).sort(),
    [graph.facets, graph.nodes]
  );
  const relationFacets = useMemo(
    () => graph.facets?.relation_types ?? Array.from(new Set(graph.edges.map((e) => e.relation))).sort(),
    [graph.facets, graph.edges]
  );

  return (
    <div className="min-h-screen bg-[#050711] text-[#F8FAFC]">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#070B18]/88 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-white/[0.03] px-3 py-1.5 text-xs text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/40 hover:text-[#F8FAFC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Landing</span>
            </Link>
            <AtlasLogo size="sm" />
            <span className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.14em] text-[#E9D5FF] uppercase">
              v2.0 Studio
            </span>
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300 md:inline-flex">
              <Database className="h-3 w-3" />
              {graph.nodes.length} nodes • {graph.edges.length} edges
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Workspace slug control */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = workspaceDraft.trim();
                if (cleaned) setWorkspaceId(cleaned);
              }}
              className="flex items-center gap-1.5"
            >
              <label htmlFor="atlas-ws" className="hidden font-mono text-[10px] text-[#64748B] uppercase sm:inline">
                Workspace
              </label>
              <input
                id="atlas-ws"
                type="text"
                value={workspaceDraft}
                onChange={(e) => setWorkspaceDraft(e.target.value)}
                className="h-8 w-28 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 font-mono text-[11px] text-[#E2E8F0] focus:border-[#22D3EE]/50 focus:outline-none"
              />
            </form>

            <button
              type="button"
              onClick={() => void loadAll()}
              title="Refresh live data"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-[#CBD5E1] hover:border-[#22D3EE]/45 hover:text-[#22D3EE]"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </button>

            <div className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.1] bg-[#0B1021] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("3d")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition-colors",
                  viewMode === "3d"
                    ? "bg-gradient-to-r from-[#8B5CF6]/35 to-[#22D3EE]/25 text-[#F8FAFC]"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                )}
              >
                <Box className="h-3 w-3" />
                <span>3D</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("2d")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition-colors",
                  viewMode === "2d"
                    ? "bg-gradient-to-r from-[#8B5CF6]/35 to-[#22D3EE]/25 text-[#F8FAFC]"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                )}
              >
                <Network className="h-3 w-3" />
                <span>2D</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {/* Error Banner */}
        {error && (
          <div className="mb-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Advanced Filter Bar */}
        <section
          aria-label="Advanced graph filters"
          className="mb-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#080C18]/80 px-4 py-3 backdrop-blur-xl"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] text-[#94A3B8] uppercase">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#22D3EE]" />
            Filters
          </span>

          {/* Node type chips */}
          <div className="flex flex-wrap items-center gap-1">
            {nodeTypeFacets.slice(0, 7).map((nt) => {
              const active = selectedNodeTypes.includes(nt);
              return (
                <button
                  key={nt}
                  type="button"
                  onClick={() =>
                    setSelectedNodeTypes((prev) =>
                      prev.includes(nt) ? prev.filter((x) => x !== nt) : [...prev, nt]
                    )
                  }
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[10.5px] capitalize transition-colors",
                    active
                      ? "border-[#22D3EE]/60 bg-[#22D3EE]/20 text-[#F8FAFC]"
                      : "border-white/[0.08] bg-white/[0.025] text-[#94A3B8] hover:text-[#F8FAFC]"
                  )}
                >
                  {nt}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by relationship type"
            value={relationType}
            onChange={(e) => setRelationType(e.target.value)}
            className="h-8 rounded-full border border-white/[0.1] bg-[#070B18] px-3 text-[11px] text-[#E2E8F0]"
          >
            <option value="">All relations</option>
            {relationFacets.map((rel) => (
              <option key={rel} value={rel}>
                {rel}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by document"
            value={documentFilter}
            onChange={(e) => setDocumentFilter(e.target.value)}
            className="h-8 max-w-[200px] rounded-full border border-white/[0.1] bg-[#070B18] px-3 text-[11px] text-[#E2E8F0]"
          >
            <option value="">All documents</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.filename}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by collection"
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            className="h-8 rounded-full border border-white/[0.1] bg-[#070B18] px-3 text-[11px] text-[#E2E8F0]"
          >
            <option value="">All collections</option>
            {collections.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1 font-mono text-[10px] text-[#CBD5E1]">
            <span>Conf ≥ {Math.round(minConfidence * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              className="w-16 accent-[#22D3EE]"
            />
          </label>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleExpandNeighbors}
              disabled={!activeNodeId && (!highlightedNodeIds || highlightedNodeIds.size === 0)}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 text-[11px] text-[#E9D5FF] disabled:opacity-35"
            >
              <GitBranch className="h-3 w-3" />
              <span>Expand Neighbors</span>
            </button>
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 text-[11px] text-[#CBD5E1] hover:border-[#22D3EE]/40"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </section>

        {/* Main Studio Grid */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_410px]">
          {/* Graph Viewport */}
          <div className="min-w-0">
            {viewMode === "3d" ? (
              <KnowledgeGraph3D
                graph={graph}
                focusNodeId={focusNodeId}
                onFocusHandled={() => setFocusNodeId(null)}
                isolatedCluster={isolatedCluster}
                collapsedClusters={collapsedClusters}
                highlightedNodeIds={highlightedNodeIds}
                highlightedEdgeIds={highlightedEdgeIds}
                selectedEdgeId={selectedEdgeId}
                onSelectEdge={(edgeId) => void handleInspectEdge(edgeId)}
                onSelectNodeChange={(id) => setActiveNodeId(id)}
                hideInspector
                heightClassName="lg:h-[680px]"
              />
            ) : (
              <div>
                <p className="mb-2 text-[11px] text-[#94A3B8]">
                  Preserved 2D Cytoscape prototype view (switch back to 3D for live PostgreSQL filters, cluster isolation &amp; provenance picking).
                </p>
                <KnowledgeGraph2D />
              </div>
            )}
          </div>

          {/* Right Tabbed Discovery Drawer */}
          <aside className="flex flex-col overflow-hidden rounded-3xl border border-white/[0.1] bg-[#080C18]/86 backdrop-blur-2xl xl:h-[736px]">
            <div className="grid grid-cols-5 border-b border-white/[0.08] bg-[#070B18]/85 p-1">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors",
                      active
                        ? "bg-gradient-to-b from-[#8B5CF6]/28 to-[#22D3EE]/16 text-[#F8FAFC]"
                        : "text-[#64748B] hover:text-[#CBD5E1]"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto p-4">
              {activeTab === "explorer" && (
                <ExplorerPanel
                  nodes={graph.nodes}
                  workspaceId={workspaceId}
                  onHighlight={({ nodeIds, edgeIds, focusNodeId: fId }) => {
                    setHighlightedNodeIds(new Set(nodeIds));
                    setHighlightedEdgeIds(new Set(edgeIds));
                    if (fId) setFocusNodeId(fId);
                  }}
                  onInspectEdge={(edgeId) => void handleInspectEdge(edgeId)}
                  onClearHighlight={() => {
                    setHighlightedNodeIds(null);
                    setHighlightedEdgeIds(null);
                    setFocusNodeId(null);
                  }}
                />
              )}

              {activeTab === "clusters" && (
                <ClusterPanel
                  clusters={clusters}
                  loading={loading}
                  isolatedCluster={isolatedCluster}
                  collapsedClusters={collapsedClusters}
                  onIsolateCluster={(cl) => setIsolatedCluster(cl)}
                  onToggleCollapse={(cl) =>
                    setCollapsedClusters((prev) => {
                      const next = new Set(prev);
                      if (next.has(cl)) next.delete(cl);
                      else next.add(cl);
                      return next;
                    })
                  }
                  onHighlightCommunity={(ids) => {
                    setHighlightedNodeIds(new Set(ids));
                    setHighlightedEdgeIds(null);
                    if (ids[0]) setFocusNodeId(ids[0]);
                  }}
                  onInspectEdge={(edgeId) => void handleInspectEdge(edgeId)}
                />
              )}

              {activeTab === "provenance" && (
                <RelationshipInspector
                  detail={edgeDetail}
                  loading={edgeLoading}
                  error={edgeError}
                  nodes={graph.nodes}
                  edges={graph.edges}
                  onSelectEdge={(edgeId) => void handleInspectEdge(edgeId)}
                />
              )}

              {activeTab === "gaps" && (
                <GapAnalysisPanel
                  gaps={gaps}
                  loading={loading}
                  onFocusNode={(nodeId) => {
                    setHighlightedNodeIds(new Set([nodeId]));
                    setFocusNodeId(nodeId);
                  }}
                  onHighlightPair={(a, b) => {
                    setHighlightedNodeIds(new Set([a, b]));
                    setHighlightedEdgeIds(null);
                    setFocusNodeId(a);
                  }}
                  onIsolateCluster={(cl) => {
                    setIsolatedCluster(cl);
                    setActiveTab("clusters");
                  }}
                />
              )}

              {activeTab === "sources" && (
                <CollectionsAndEntitiesPanel
                  workspaceId={workspaceId}
                  collections={collections}
                  documents={documents}
                  duplicates={duplicates}
                  merges={merges}
                  onFilterCollection={(col) => setCollectionFilter(col ?? "")}
                  onRefreshAll={loadAll}
                />
              )}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
