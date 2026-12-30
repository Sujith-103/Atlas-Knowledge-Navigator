"use client";

import React from "react";
import { ArrowRight, FileText, ShieldCheck, Clock, Link2, Loader2 } from "lucide-react";
import type { GraphEdge3D, GraphNode3D, RelationshipDetail } from "@/lib/graph-types";

interface RelationshipInspectorProps {
  detail: RelationshipDetail | null;
  loading: boolean;
  error: string | null;
  nodes: GraphNode3D[];
  edges: GraphEdge3D[];
  onSelectEdge: (edgeId: string) => void;
}

export function RelationshipInspector({
  detail,
  loading,
  error,
  nodes,
  edges,
  onSelectEdge,
}: RelationshipInspectorProps) {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 text-xs text-[#94A3B8]">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#22D3EE]" />
        <span>Loading verified relationship provenance...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {detail ? (
        <div className="rounded-2xl border border-[#22D3EE]/35 bg-[#0B1021]/92 p-4">
          <div className="flex items-center gap-2 text-[10px] font-medium tracking-[0.14em] text-[#67E8F9] uppercase">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Relationship Provenance</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
            <span className="font-display text-xs font-semibold text-[#F8FAFC]">
              {detail.source.label}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#22D3EE]" />
            <span className="rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-2 py-0.5 font-mono text-[10px] text-[#67E8F9]">
              {detail.relation}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#22D3EE]" />
            <span className="font-display text-xs font-semibold text-[#F8FAFC]">
              {detail.target.label}
            </span>
          </div>

          <dl className="mt-3.5 space-y-2.5 text-xs">
            <div>
              <dt className="font-mono text-[10px] tracking-[0.1em] text-[#64748B] uppercase">
                Description
              </dt>
              <dd className="mt-0.5 text-[#CBD5E1]">
                {detail.description.trim()
                  ? detail.description
                  : "No separate description extracted by the LLM for this edge."}
              </dd>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                <dt className="font-mono text-[9.5px] text-[#64748B] uppercase">Confidence</dt>
                <dd className="mt-0.5 font-display text-base font-semibold text-[#F8FAFC]">
                  {Math.round(detail.confidence * 100)}%
                </dd>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                <dt className="font-mono text-[9.5px] text-[#64748B] uppercase">Weight</dt>
                <dd className="mt-0.5 font-display text-base font-semibold text-[#F8FAFC]">
                  {detail.weight.toFixed(2)}
                </dd>
              </div>
            </div>

            <div>
              <dt className="flex items-center gap-1 font-mono text-[10px] tracking-[0.1em] text-[#64748B] uppercase">
                <FileText className="h-3 w-3" />
                Supporting Document
              </dt>
              <dd className="mt-1 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                <span className="font-medium">{detail.source_document}</span>
                <span className="ml-2 font-mono text-[9.5px] text-emerald-300/80">
                  {detail.document_collection} • v{detail.document_version}
                </span>
              </dd>
            </div>

            <div>
              <dt className="font-mono text-[10px] tracking-[0.1em] text-[#64748B] uppercase">
                Original Supporting Text
              </dt>
              <dd className="mt-1 rounded-xl border border-white/[0.07] bg-[#070B18] p-2.5 text-[11px] italic leading-relaxed text-[#CBD5E1]">
                {detail.evidence
                  ? `“${detail.evidence}”`
                  : "No verbatim evidence quote was returned by the extractor for this relationship."}
              </dd>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#64748B]">
              <Clock className="h-3 w-3" />
              <span>
                Extracted:{" "}
                {detail.extracted_at ? new Date(detail.extracted_at).toLocaleString() : "Unknown"}
              </span>
            </div>
          </dl>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5 text-xs text-[#94A3B8]">
          Click any edge midpoint in the 3D galaxy, or pick a relationship below to inspect its exact source provenance.
        </div>
      )}

      {/* Relationship quick selector */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
        <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] text-[#94A3B8] uppercase">
          <Link2 className="h-3 w-3 text-[#22D3EE]" />
          <span>Edges in View ({edges.length})</span>
        </div>
        <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {edges.slice(0, 40).map((e) => {
            const s = nodeMap.get(e.source)?.label ?? e.source;
            const t = nodeMap.get(e.target)?.label ?? e.target;
            const active = detail?.id === e.id;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onSelectEdge(e.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[10.5px] transition-colors ${
                  active
                    ? "border-[#22D3EE]/50 bg-[#22D3EE]/12 text-[#F8FAFC]"
                    : "border-white/[0.06] bg-white/[0.02] text-[#CBD5E1] hover:border-white/20"
                }`}
              >
                <span className="truncate">
                  {s} → {t}
                </span>
                <span className="shrink-0 font-mono text-[9.5px] text-[#67E8F9]">{e.relation}</span>
              </button>
            );
          })}
          {edges.length === 0 && (
            <p className="py-2 text-[11px] text-[#64748B]">No relationships match active filters.</p>
          )}
        </div>
      </div>
    </div>
  );
}
