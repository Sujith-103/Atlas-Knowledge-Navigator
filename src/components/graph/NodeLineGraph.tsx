"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import type { GraphEdge3D, GraphNode3D } from "@/lib/graph-types";
import { GRAPH_CATEGORY_COLORS } from "@/lib/graph-types";
import { ATLAS_EASE } from "@/lib/animations";

interface DataPoint {
  id: string;
  label: string;
  shortLabel: string;
  relation: string;
  value: number; // 0..100
  category: GraphNode3D["category"];
}

interface NodeLineGraphProps {
  graphNodes: GraphNode3D[];
  graphEdges: GraphEdge3D[];
  selectedNode: GraphNode3D | null;
  onSelectNode: (id: string) => void;
}

const CHART_W = 300;
const CHART_H = 176;
const PAD_LEFT = 28;
const PAD_RIGHT = 14;
const PAD_TOP = 18;
const PAD_BOTTOM = 30;

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(2)} ${p0.y.toFixed(2)}, ${cx.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function truncateLabel(text: string, max = 9): string {
  const firstWord = text.split(/\s+/)[0] || text;
  if (firstWord.length <= max) return firstWord;
  return `${firstWord.slice(0, max - 1)}…`;
}

export function NodeLineGraph({
  graphNodes,
  graphEdges,
  selectedNode,
  onSelectNode,
}: NodeLineGraphProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const { points, title, subtitle } = useMemo<{
    points: DataPoint[];
    title: string;
    subtitle: string;
  }>(() => {
    if (selectedNode) {
      const linked = graphEdges
        .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
        .map((edge) => {
          const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
          const other = graphNodes.find((n) => n.id === otherId);
          if (!other) return null;
          return {
            id: other.id,
            label: other.label,
            shortLabel: truncateLabel(other.label),
            relation: edge.relation,
            value: Math.round(Math.max(0.1, Math.min(1, edge.weight)) * 100),
            category: other.category,
          } satisfies DataPoint;
        })
        .filter((x): x is DataPoint => x !== null)
        .sort((a, b) => b.value - a.value);

      if (linked.length > 0) {
        return {
          points: linked,
          title: "Connection Strength",
          subtitle: `${linked.length} linked ${linked.length === 1 ? "relationship" : "relationships"} • weight %`,
        };
      }

      // Isolated node fallback: show confidence vs category avg
      return {
        points: [
          {
            id: selectedNode.id,
            label: selectedNode.label,
            shortLabel: truncateLabel(selectedNode.label),
            relation: "confidence",
            value: Math.round(selectedNode.confidence * 100),
            category: selectedNode.category,
          },
        ],
        title: "Confidence Profile",
        subtitle: "No direct edges extracted yet",
      };
    }

    // Overview mode: degree connectivity profile across top nodes
    const degMap = new Map<string, number>();
    graphEdges.forEach((e) => {
      degMap.set(e.source, (degMap.get(e.source) ?? 0) + 1);
      degMap.set(e.target, (degMap.get(e.target) ?? 0) + 1);
    });
    const maxDeg = Math.max(1, ...Array.from(degMap.values()));

    const top = [...graphNodes]
      .sort((a, b) => (degMap.get(b.id) ?? 0) - (degMap.get(a.id) ?? 0))
      .slice(0, 7)
      .map((node) => {
        const d = degMap.get(node.id) ?? 0;
        return {
          id: node.id,
          label: node.label,
          shortLabel: truncateLabel(node.label),
          relation: `${d} ${d === 1 ? "edge" : "edges"}`,
          value: Math.round((d / maxDeg) * 100),
          category: node.category,
        } satisfies DataPoint;
      });

    return {
      points: top,
      title: "Network Connectivity",
      subtitle: "Normalized degree across top nodes",
    };
  }, [graphNodes, graphEdges, selectedNode]);

  const innerW = CHART_W - PAD_LEFT - PAD_RIGHT;
  const innerH = CHART_H - PAD_TOP - PAD_BOTTOM;

  const coords = useMemo(() => {
    if (points.length === 0) return [];
    return points.map((pt, i) => {
      const x =
        points.length === 1
          ? PAD_LEFT + innerW / 2
          : PAD_LEFT + (i / (points.length - 1)) * innerW;
      const y = PAD_TOP + innerH - (pt.value / 100) * innerH;
      return { x, y, pt };
    });
  }, [points, innerW, innerH]);

  const linePath = useMemo(() => buildSmoothPath(coords), [coords]);
  const areaPath = useMemo(() => {
    if (coords.length === 0) return "";
    if (coords.length === 1) {
      const { x, y } = coords[0];
      return `M ${x - 24} ${PAD_TOP + innerH} L ${x} ${y} L ${x + 24} ${PAD_TOP + innerH} Z`;
    }
    const baseY = PAD_TOP + innerH;
    const first = coords[0];
    const last = coords[coords.length - 1];
    return `${linePath} L ${last.x.toFixed(2)} ${baseY.toFixed(2)} L ${first.x.toFixed(2)} ${baseY.toFixed(2)} Z`;
  }, [coords, linePath, innerH]);

  const hovered = hoveredIdx !== null ? coords[hoveredIdx] : null;
  const chartKey = selectedNode?.id ?? "overview";

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-[#22D3EE]">
            {title}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">{subtitle}</p>
        </div>
        {selectedNode && (
          <span className="shrink-0 rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-2 py-0.5 font-mono text-[10px] text-[#67E8F9]">
            {Math.round(selectedNode.confidence * 100)}% conf
          </span>
        )}
      </div>

      {/* Luminous animated SVG Line Graph */}
      <div className="relative rounded-2xl border border-white/[0.08] bg-[#060A16]/80 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        {hovered && (
          <div
            className="pointer-events-none absolute top-2 right-2.5 z-20 rounded-lg border border-[#22D3EE]/40 bg-[#0B1021]/95 px-2.5 py-1 text-right shadow-lg backdrop-blur-md"
          >
            <p className="font-display text-[11px] font-semibold text-[#F8FAFC]">
              {hovered.pt.label}
            </p>
            <p className="font-mono text-[9.5px] text-[#67E8F9]">
              {hovered.pt.relation} • {hovered.pt.value}%
            </p>
          </div>
        )}

        <svg
          key={chartKey}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="h-[190px] w-full overflow-visible"
          role="img"
          aria-label={`${title} line graph`}
        >
          <defs>
            <linearGradient id="atlas-line-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="50%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
            <linearGradient id="atlas-line-fill" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#050711" stopOpacity="0" />
            </linearGradient>
            <filter id="atlas-line-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Horizontal grid lines */}
          {[0, 50, 100].map((tick) => {
            const y = PAD_TOP + innerH - (tick / 100) * innerH;
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray={tick === 0 ? undefined : "3 4"}
                  strokeWidth="1"
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="8.5"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Area fill */}
          {areaPath && (
            <motion.path
              d={areaPath}
              fill="url(#atlas-line-fill)"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.65, ease: ATLAS_EASE }}
            />
          )}

          {/* Animated glowing spline */}
          {linePath && (
            <motion.path
              d={linePath}
              fill="none"
              stroke="url(#atlas-line-stroke)"
              strokeWidth="2.4"
              strokeLinecap="round"
              filter="url(#atlas-line-glow)"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.85, ease: ATLAS_EASE }}
            />
          )}

          {/* Data points */}
          {coords.map(({ x, y, pt }, idx) => {
            const isHot = hoveredIdx === idx;
            const catColor = (
              GRAPH_CATEGORY_COLORS[pt.category] ?? GRAPH_CATEGORY_COLORS.concept
            ).hex;
            return (
              <g
                key={`${pt.id}-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => onSelectNode(pt.id)}
              >
                {/* Vertical guide line on hover */}
                {isHot && (
                  <line
                    x1={x}
                    x2={x}
                    y1={PAD_TOP}
                    y2={PAD_TOP + innerH}
                    stroke="rgba(34,211,238,0.35)"
                    strokeDasharray="2 3"
                    strokeWidth="1"
                  />
                )}
                {/* Generous hit target */}
                <circle cx={x} cy={y} r="13" fill="transparent" />
                {/* Outer pulse halo */}
                <circle
                  cx={x}
                  cy={y}
                  r={isHot ? 7.5 : 5.2}
                  fill={isHot ? "rgba(34,211,238,0.28)" : "rgba(139,92,246,0.2)"}
                />
                {/* Crisp point dot */}
                <circle
                  cx={x}
                  cy={y}
                  r={isHot ? 3.8 : 2.8}
                  fill="#050711"
                  stroke={isHot ? "#22D3EE" : catColor}
                  strokeWidth="2"
                />
                {/* Bottom axis label (show smart subset if crowded) */}
                {(coords.length <= 5 || idx % 2 === 0 || idx === coords.length - 1 || isHot) && (
                  <text
                    x={x}
                    y={CHART_H - 9}
                    textAnchor="middle"
                    fill={isHot ? "#F8FAFC" : "#64748B"}
                    fontSize="8"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {pt.shortLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive legend / clickable node jumps */}
      <div className="space-y-1.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#64748B]">
          {selectedNode ? `Linked Points (${points.length})` : "Top Connected Hubs"}
        </p>
        <div className="flex flex-col gap-1.5">
          {points.map((pt, idx) => {
            const cat = GRAPH_CATEGORY_COLORS[pt.category] ?? GRAPH_CATEGORY_COLORS.concept;
            const isHot = hoveredIdx === idx;
            return (
              <button
                key={`${pt.id}-row-${idx}`}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => onSelectNode(pt.id)}
                className={`group flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-all ${
                  isHot
                    ? "border-[#22D3EE]/45 bg-[#22D3EE]/[0.08]"
                    : "border-white/[0.06] bg-white/[0.025] hover:border-[#22D3EE]/35 hover:bg-white/[0.055]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: cat.hex, boxShadow: `0 0 8px ${cat.emissive}` }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[#E2E8F0] group-hover:text-[#F8FAFC]">
                      {pt.label}
                    </p>
                    <p className="font-mono text-[9.5px] text-[#64748B]">
                      {pt.relation} • {pt.value}%
                    </p>
                  </div>
                </div>
                <ArrowRight className="ml-2 h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#22D3EE]" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
