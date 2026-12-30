"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import cytoscape, { type Core, type EventObject, type NodeSingular } from "cytoscape";
import {
  CATEGORY_META,
  KNOWLEDGE_EDGES,
  KNOWLEDGE_NODES,
  type KnowledgeNodeData,
} from "@/lib/graph-data";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { GraphToolbar, NodeInspector, type GraphLayoutMode } from "./GraphControls";

interface HoverTooltip {
  x: number;
  y: number;
  flipped: boolean;
  node: KnowledgeNodeData;
  degree: number;
}

const NODE_COLORS: Record<KnowledgeNodeData["category"], { fill: string; border: string; glow: string }> = {
  core: { fill: "#4C239E", border: "#DDD6FE", glow: "#8B5CF6" },
  discipline: { fill: "#13326B", border: "#60A5FA", glow: "#3B82F6" },
  architecture: { fill: "#0C3F59", border: "#22D3EE", glow: "#22D3EE" },
  frontier: { fill: "#2E1C6B", border: "#A78BFA", glow: "#8B5CF6" },
};

export function KnowledgeGraph() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const reducedMotion = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string | null>("ai");
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>("preset");
  const [query, setQuery] = useState("");
  const [tooltip, setTooltip] = useState<HoverTooltip | null>(null);
  const [ready, setReady] = useState(false);

  const selectedNode = selectedId
    ? KNOWLEDGE_NODES.find((n) => n.id === selectedId) ?? null
    : null;

  const applySelectionHighlight = useCallback((cy: Core, id: string | null) => {
    cy.batch(() => {
      cy.elements().removeClass("highlighted dimmed neighbor selected-node");
      if (!id) return;

      const node = cy.getElementById(id);
      if (node.empty()) return;

      const neighborhood = node.closedNeighborhood();
      cy.elements().not(neighborhood).addClass("dimmed");
      neighborhood.addClass("highlighted");
      node.addClass("selected-node");
      node.connectedEdges().addClass("highlighted");
      node.neighborhood("node").addClass("neighbor");
    });
  }, []);

  const focusNode = useCallback(
    (id: string) => {
      setSelectedId(id);
      const cy = cyRef.current;
      if (!cy) return;
      const target = cy.getElementById(id);
      if (target.empty()) return;

      applySelectionHighlight(cy, id);
      cy.animate(
        {
          center: { eles: target },
          zoom: Math.max(cy.zoom(), 1.02),
        },
        { duration: 520, easing: "ease-in-out-cubic" }
      );
    },
    [applySelectionHighlight]
  );

  const runLayout = useCallback((mode: GraphLayoutMode) => {
    setLayoutMode(mode);
    const cy = cyRef.current;
    if (!cy) return;

    if (mode === "preset") {
      cy.layout({
        name: "preset",
        animate: true,
        animationDuration: 620,
        animationEasing: "ease-in-out-cubic",
        fit: true,
        padding: 72,
      }).run();
    } else if (mode === "cose") {
      cy.layout({
        name: "cose",
        animate: true,
        animationDuration: 700,
        fit: true,
        padding: 72,
        nodeRepulsion: () => 22000,
        idealEdgeLength: () => 145,
        gravity: 0.4,
        randomize: false,
      }).run();
    } else {
      cy.layout({
        name: "concentric",
        animate: true,
        animationDuration: 650,
        fit: true,
        padding: 72,
        minNodeSpacing: 60,
        concentric: (node: NodeSingular) => {
          const cat = node.data("category");
          if (cat === "core") return 4;
          if (cat === "discipline") return 3;
          if (cat === "frontier") return 2;
          return 1;
        },
        levelWidth: () => 1,
      }).run();
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const elements = [
      ...KNOWLEDGE_NODES.map((n) => ({
        data: {
          id: n.id,
          label: n.label,
          category: n.category,
          fill: NODE_COLORS[n.category].fill,
          border: NODE_COLORS[n.category].border,
          glow: NODE_COLORS[n.category].glow,
          size: n.category === "core" ? 44 : n.category === "discipline" ? 28 : 24,
        },
        position: { x: n.position.x * 1.12, y: n.position.y * 1.06 },
      })),
      ...KNOWLEDGE_EDGES.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          relation: e.relation,
          weight: e.weight,
        },
      })),
    ];

    const cy = cytoscape({
      container,
      elements,
      layout: { name: "preset", fit: true, padding: 68 },
      minZoom: 0.48,
      maxZoom: 2.4,
      wheelSensitivity: 0.22,
      boxSelectionEnabled: false,
      style: [
        {
          selector: "node",
          style: {
            width: "data(size)",
            height: "data(size)",
            "background-color": "data(fill)",
            "background-opacity": 0.96,
            "border-width": 2.4,
            "border-color": "data(border)",
            "border-opacity": 0.95,
            label: "data(label)",
            color: "#E2E8F0",
            "font-family": "var(--font-space-grotesk), Inter, sans-serif",
            "font-size": 11,
            "font-weight": 500,
            "text-wrap": "wrap",
            "text-max-width": "132px",
            "text-valign": "bottom",
            "text-halign": "center",
            "text-margin-y": 9,
            "text-background-color": "#070B18",
            "text-background-opacity": 0.82,
            "text-background-padding": "4px",
            "text-background-shape": "roundrectangle",
            "overlay-opacity": 0,
            "shadow-blur": 18,
            "shadow-color": "data(glow)",
            "shadow-opacity": 0.45,
            "transition-property":
              "opacity, border-color, border-width, background-color, width, height",
            "transition-duration": 260,
          } as unknown as cytoscape.Css.Node,
        },
        {
          selector: 'node[category = "core"]',
          style: {
            "font-size": 12.5,
            "font-weight": 600,
            color: "#FFFFFF",
            "border-width": 3.5,
            "border-color": "#DDD6FE",
            "background-color": "#5B21B6",
            "shadow-blur": 32,
            "shadow-color": "#8B5CF6",
            "shadow-opacity": 0.85,
          } as unknown as cytoscape.Css.Node,
        },
        {
          selector: "edge",
          style: {
            width: 1.5,
            "line-color": "#38BDF8",
            "line-opacity": 0.22,
            "curve-style": "bezier",
            "target-arrow-shape": "none",
            "overlay-opacity": 0,
            "transition-property": "opacity, line-color, line-opacity, width",
            "transition-duration": 260,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "border-width": 4,
            "border-color": "#22D3EE",
            color: "#FFFFFF",
            opacity: 1,
            "shadow-blur": 36,
            "shadow-color": "#22D3EE",
            "shadow-opacity": 0.88,
            "z-index": 25,
          } as unknown as cytoscape.Css.Node,
        },
        {
          selector: "node.neighbor",
          style: {
            opacity: 1,
            "border-width": 3,
            "border-color": "#C4B5FD",
            "shadow-blur": 24,
            "shadow-color": "#8B5CF6",
            "shadow-opacity": 0.65,
            "z-index": 15,
          } as unknown as cytoscape.Css.Node,
        },
        {
          selector: "edge.highlighted",
          style: {
            width: 2.35,
            "line-color": "#22D3EE",
            "line-opacity": 0.9,
            "line-style": "dashed",
            "line-dash-pattern": [8, 6],
            "line-dash-offset": 0,
            label: "data(relation)",
            color: "#BAE6FD",
            "font-size": 9.5,
            "font-family": "ui-monospace, SFMono-Regular, monospace",
            "text-background-color": "#050711",
            "text-background-opacity": 0.9,
            "text-background-padding": "3px",
            "text-background-shape": "roundrectangle",
            "text-rotation": "autorotate",
            "z-index": 12,
          },
        },
        {
          selector: ".dimmed",
          style: {
            opacity: 0.14,
          },
        },
      ],
    });

    cyRef.current = cy;
    applySelectionHighlight(cy, "ai");
    setReady(true);

    // Subtle animated energy dash flow on highlighted edges
    let dashOffset = 0;
    let dashRaf = 0;
    const animateEdges = () => {
      if (!reducedMotion) {
        dashOffset -= 0.42;
        const activeEdges = cy.edges(".highlighted");
        if (activeEdges.length > 0) {
          activeEdges.style("line-dash-offset", dashOffset);
        }
        dashRaf = requestAnimationFrame(animateEdges);
      }
    };
    if (!reducedMotion) {
      dashRaf = requestAnimationFrame(animateEdges);
    }

    const handleTapNode = (evt: EventObject) => {
      const id = evt.target.id();
      setSelectedId(id);
      applySelectionHighlight(cy, id);
    };

    const handleTapBg = (evt: EventObject) => {
      if (evt.target === cy) {
        setSelectedId(null);
        applySelectionHighlight(cy, null);
      }
    };

    const handleMouseOver = (evt: EventObject) => {
      const n = evt.target as NodeSingular;
      const meta = KNOWLEDGE_NODES.find((item) => item.id === n.id());
      if (!meta) return;

      if (canvasWrapRef.current) {
        canvasWrapRef.current.dataset.cursorText = "INSPECT";
      }

      const rendered = n.renderedPosition();
      const canvasW = container.clientWidth || 720;
      const halfH = n.renderedOuterHeight() / 2;
      const aboveY = rendered.y - halfH - 22;
      const flipped = aboveY < 72;

      setTooltip({
        x: Math.max(105, Math.min(rendered.x, canvasW - 105)),
        y: flipped ? rendered.y + halfH + 38 : aboveY,
        flipped,
        node: meta,
        degree: n.degree(false),
      });
    };

    const handleMouseOut = () => {
      if (canvasWrapRef.current) {
        canvasWrapRef.current.dataset.cursorText = "EXPLORE";
      }
      setTooltip(null);
    };

    const handleMove = () => {
      setTooltip(null);
    };

    cy.on("tap", "node", handleTapNode);
    cy.on("tap", handleTapBg);
    cy.on("mouseover", "node", handleMouseOver);
    cy.on("mouseout", "node", handleMouseOut);
    cy.on("drag pan zoom", handleMove);

    const handleResize = () => {
      cy.resize();
      cy.fit(undefined, 68);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(dashRaf);
      window.removeEventListener("resize", handleResize);
      cy.destroy();
      cyRef.current = null;
    };
  }, [applySelectionHighlight, reducedMotion]);

  const handleZoomIn = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.animate({ zoom: Math.min(cy.zoom() * 1.25, 2.4) }, { duration: 220 });
  };

  const handleZoomOut = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.animate({ zoom: Math.max(cy.zoom() * 0.8, 0.48) }, { duration: 220 });
  };

  const handleFit = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.animate({ fit: { eles: cy.elements(), padding: 68 } }, { duration: 420 });
  };

  const handleReset = () => {
    const cy = cyRef.current;
    if (!cy) return;
    setSelectedId("ai");
    setLayoutMode("preset");
    setQuery("");
    cy.layout({
      name: "preset",
      animate: true,
      animationDuration: 520,
      fit: true,
      padding: 68,
    }).run();
    applySelectionHighlight(cy, "ai");
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#070B18]/88 shadow-[0_32px_90px_-30px_rgba(0,0,0,0.88),0_0_0_1px_rgba(139,92,246,0.09)] backdrop-blur-2xl">
      <GraphToolbar
        query={query}
        onQueryChange={setQuery}
        layoutMode={layoutMode}
        onLayoutChange={runLayout}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFit={handleFit}
        onReset={handleReset}
        onSelectNode={focusNode}
      />

      <div className="sr-only" aria-live="polite">
        {selectedNode ? `Selected node: ${selectedNode.label}` : "No node selected"}
      </div>

      <div className="relative z-10 grid grid-cols-1 lg:h-[620px] lg:grid-cols-[1fr_348px]">
        {/* Interactive Canvas Area */}
        <div
          ref={canvasWrapRef}
          className="relative h-[470px] w-full overflow-hidden sm:h-[540px] lg:h-full"
          data-cursor="graph"
          data-cursor-text="EXPLORE"
        >
          {/* Ambient radial glows & subtle coordinate grid */}
          <div className="atlas-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.16),rgba(59,130,246,0.07)_36%,transparent_72%)]"
          />

          <div ref={containerRef} className="relative z-10 h-full w-full" />

          {/* Loading shimmer before Cytoscape mounts */}
          {!ready && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#070B18]">
              <span className="font-mono text-xs tracking-[0.2em] text-[#94A3B8]">
                RENDERING KNOWLEDGE GRAPH...
              </span>
            </div>
          )}

          {/* Hover Tooltip (dynamically clamped & smart-flipped) */}
          {tooltip && (
            <div
              className={`pointer-events-none absolute z-30 -translate-x-1/2 rounded-xl border border-white/[0.16] bg-[#0B1021]/95 px-3 py-2 shadow-2xl backdrop-blur-xl ${
                tooltip.flipped ? "" : "-translate-y-full"
              }`}
              style={{
                left: tooltip.x,
                top: tooltip.y,
              }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: CATEGORY_META[tooltip.node.category].color }}
                />
                <span className="whitespace-nowrap font-display text-xs font-semibold text-[#F8FAFC]">
                  {tooltip.node.label}
                </span>
              </div>
              <p className="mt-0.5 whitespace-nowrap font-mono text-[10px] text-[#94A3B8]">
                {CATEGORY_META[tooltip.node.category].label} • {tooltip.degree} connections
              </p>
            </div>
          )}

          {/* Bottom legend overlay */}
          <div className="pointer-events-none absolute bottom-3.5 left-3.5 right-3.5 z-20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 rounded-full border border-white/[0.08] bg-[#070B18]/88 px-3.5 py-1.5 backdrop-blur-md">
              {(
                [
                  { label: "Core Hub", color: "#DDD6FE" },
                  { label: "Discipline", color: "#60A5FA" },
                  { label: "Architecture", color: "#22D3EE" },
                  { label: "Frontier", color: "#A78BFA" },
                ] as const
              ).map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1.5 text-[10px] text-[#94A3B8]"
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
              ))}
            </div>
            <span className="hidden rounded-full border border-white/[0.07] bg-[#070B18]/82 px-3 py-1 font-mono text-[10px] text-[#64748B] backdrop-blur-md sm:inline-block">
              Drag nodes • Scroll to zoom • Click to inspect
            </span>
          </div>
        </div>

        {/* Right Detail Panel */}
        <NodeInspector
          node={selectedNode}
          onSelectNode={focusNode}
          onClear={() => {
            setSelectedId(null);
            if (cyRef.current) applySelectionHighlight(cyRef.current, null);
          }}
        />
      </div>
    </div>
  );
}
