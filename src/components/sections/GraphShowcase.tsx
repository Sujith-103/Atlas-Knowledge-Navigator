"use client";

import React, { useState, useCallback, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { Box, Network, ArrowUpRight } from "lucide-react";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { DocumentUploadPanel } from "@/components/graph/DocumentUploadPanel";
import { ATLAS_EASE, ATLAS_VIEWPORT } from "@/lib/animations";
import { getDemoGraph3D } from "@/lib/graph-data";
import { fetchLiveGraph } from "@/lib/api";
import type { GraphPayload } from "@/lib/graph-types";
import { cn } from "@/lib/utils";

const KnowledgeGraph3D = dynamic(
  () => import("@/components/graph/KnowledgeGraph3D").then((mod) => mod.KnowledgeGraph3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[620px] w-full items-center justify-center rounded-3xl border border-white/[0.09] bg-[#070B18]/80">
        <span className="font-mono text-xs tracking-[0.2em] text-[#94A3B8]">
          INITIALIZING 3D KNOWLEDGE GRAPH...
        </span>
      </div>
    ),
  }
);

const KnowledgeGraph2D = dynamic(
  () => import("@/components/graph/KnowledgeGraph").then((mod) => mod.KnowledgeGraph),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[620px] w-full items-center justify-center rounded-3xl border border-white/[0.09] bg-[#070B18]/80">
        <span className="font-mono text-xs tracking-[0.2em] text-[#94A3B8]">
          LOADING 2D CYTOSCAPE GRAPH...
        </span>
      </div>
    ),
  }
);

export function GraphShowcase() {
  const demoGraph = useMemo(() => getDemoGraph3D(), []);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [liveGraph, setLiveGraph] = useState<GraphPayload | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);

  const loadLiveGraph = useCallback(async () => {
    try {
      const payload = await fetchLiveGraph();
      if (payload.nodes.length > 0) {
        setLiveGraph(payload);
      } else {
        setLiveGraph(null);
      }
    } catch {
      // Backend offline or DB unreachable: keep demo fallback explicitly labeled as Demo Dataset
      setLiveGraph(null);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadLiveGraph();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadLiveGraph]);

  const activeGraph = liveGraph && liveGraph.nodes.length > 0 ? liveGraph : demoGraph;

  const clusterCount = useMemo(
    () => new Set(activeGraph.nodes.map((n) => n.cluster)).size,
    [activeGraph.nodes]
  );

  return (
    <section
      id="experience"
      className="atlas-cv-auto relative w-full overflow-hidden bg-transparent py-24 sm:py-32 lg:py-36"
    >
      {/* Subtle section boundary glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#22D3EE]/35 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-1/3 h-[500px] w-[600px] rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.08),transparent_68%)] blur-3xl"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-6 lg:px-10">
        <SectionHeading
          eyebrow="Interactive Experience"
          title={
            <>
              See the connections.
              <br />
              <span className="atlas-gradient-text">Understand the bigger picture.</span>
            </>
          }
          description="Upload documents to extract entities and relationships with Ollama Qwen, or explore the 3D knowledge universe interactively."
        />

        {/* Quick live stats + 3D / 2D view switcher */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={ATLAS_VIEWPORT}
          transition={{ duration: 0.6, delay: 0.1, ease: ATLAS_EASE }}
          className="mt-10 flex flex-col items-center justify-between gap-4 sm:flex-row"
        >
          <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2.5 text-center sm:justify-start">
            {[
              { value: `${activeGraph.nodes.length}`, label: "Nodes" },
              { value: `${activeGraph.edges.length}`, label: "Relationships" },
              { value: `${clusterCount}`, label: "Clusters" },
              {
                value: activeGraph.source === "live" ? "Live DB" : "Demo",
                label: activeGraph.source === "live" ? "PostgreSQL" : "Preview Data",
              },
            ].map((stat) => (
              <div key={stat.label} className="flex items-baseline gap-2">
                <span className="font-display text-lg font-semibold text-[#F8FAFC]">
                  {stat.value}
                </span>
                <span className="font-mono text-[11px] tracking-[0.14em] text-[#64748B] uppercase">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-end">
            <Link
              href="/studio"
              data-cursor="link"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3.5 py-1.5 text-xs font-medium text-[#E9D5FF] transition-all hover:border-[#22D3EE]/50 hover:bg-[#22D3EE]/15 hover:text-[#F8FAFC]"
            >
              <span>Open v2.0 Studio</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <div
              role="group"
              aria-label="Graph renderer mode"
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-[#0B1021]/80 p-1 backdrop-blur-md"
            >
              <button
                type="button"
                onClick={() => setViewMode("3d")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all",
                  viewMode === "3d"
                    ? "bg-gradient-to-r from-[#8B5CF6]/35 to-[#22D3EE]/25 text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                )}
              >
                <Box className="h-3.5 w-3.5" />
                <span>3D Universe</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("2d")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all",
                  viewMode === "2d"
                    ? "bg-gradient-to-r from-[#8B5CF6]/35 to-[#22D3EE]/25 text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                )}
              >
                <Network className="h-3.5 w-3.5" />
                <span>2D Cytoscape</span>
              </button>
            </div>
          </div>
        </motion.div>

        {/* Real Document Upload & Semantic Search Panel */}
        <div className="mt-8">
          <DocumentUploadPanel
            onGraphUpdated={() => void loadLiveGraph()}
            onFocusEntity={(eid) => {
              setViewMode("3d");
              setFocusNodeId(eid);
            }}
          />
        </div>

        {/* Interactive Graph Canvas (True 3D default + preserved 2D Cytoscape) */}
        <motion.div
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={ATLAS_VIEWPORT}
          transition={{ duration: 0.85, ease: ATLAS_EASE }}
          className="mt-2"
        >
          {viewMode === "3d" ? (
            <KnowledgeGraph3D
              graph={activeGraph}
              focusNodeId={focusNodeId}
              onFocusHandled={() => setFocusNodeId(null)}
            />
          ) : (
            <KnowledgeGraph2D />
          )}
        </motion.div>
      </div>
    </section>
  );
}
