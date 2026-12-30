"use client";

import React from "react";
import { motion } from "framer-motion";
import { FileText, Network, MessageSquareText, Sparkles } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ATLAS_EASE, ATLAS_VIEWPORT } from "@/lib/animations";

function DiscoverVisual() {
  return (
    <div className="relative flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#070B18]/80">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.16),transparent_70%)]" />

      <div className="relative flex w-full max-w-[276px] items-center justify-between px-4">
        <div className="flex flex-col gap-2">
          {[
            { w: "w-[74px]", delay: 0, label: "PDF" },
            { w: "w-[82px]", delay: 0.25, label: "Notes" },
            { w: "w-[74px]", delay: 0.5, label: "Paper" },
          ].map((doc) => (
            <motion.div
              key={doc.label}
              animate={{ x: [0, 5, 0], opacity: [0.74, 1, 0.74] }}
              transition={{ duration: 3.4, repeat: Infinity, delay: doc.delay, ease: "easeInOut" }}
              className={`flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#101629]/90 px-2.5 py-1.5 shadow-lg ${doc.w}`}
            >
              <FileText className="h-3 w-3 shrink-0 text-[#A78BFA]" />
              <span className="whitespace-nowrap font-mono text-[9.5px] text-[#CBD5E1]">
                {doc.label}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Flowing connector beams with animated pulses on all 3 paths */}
        <svg className="h-24 w-20 shrink-0" viewBox="0 0 80 96" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="beam-disc" x1="0" y1="0" x2="80" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path d="M0 16 C 35 16, 40 48, 80 48" stroke="url(#beam-disc)" strokeWidth="1.2" strokeOpacity="0.5" />
          <path d="M0 48 L 80 48" stroke="url(#beam-disc)" strokeWidth="1.2" strokeOpacity="0.65" />
          <path d="M0 80 C 35 80, 40 48, 80 48" stroke="url(#beam-disc)" strokeWidth="1.2" strokeOpacity="0.5" />
          <motion.circle
            r="2.2"
            fill="#A78BFA"
            animate={{ cx: [0, 38, 80], cy: [16, 28, 48], opacity: [0, 1, 0] }}
            transition={{ duration: 2.3, repeat: Infinity, delay: 0.4, ease: "easeInOut" }}
          />
          <motion.circle
            r="2.5"
            fill="#22D3EE"
            animate={{ cx: [0, 80], cy: [48, 48], opacity: [0, 1, 0] }}
            transition={{ duration: 2.0, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.circle
            r="2.2"
            fill="#60A5FA"
            animate={{ cx: [0, 38, 80], cy: [80, 68, 48], opacity: [0, 1, 0] }}
            transition={{ duration: 2.3, repeat: Infinity, delay: 0.9, ease: "easeInOut" }}
          />
        </svg>

        {/* Extracted concept cluster */}
        <div className="relative h-24 w-24 shrink-0">
          <motion.div
            animate={{ scale: [1, 1.09, 1] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#22D3EE]/50 bg-[#22D3EE]/15 shadow-[0_0_24px_rgba(34,211,238,0.35)]"
          >
            <Sparkles className="h-4 w-4 text-[#67E8F9]" />
          </motion.div>
          <motion.span
            animate={{ y: [0, -3, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
            className="absolute left-1 top-2 rounded-full border border-[#8B5CF6]/45 bg-[#8B5CF6]/20 px-1.5 py-0.5 font-mono text-[8px] text-[#DDD6FE]"
          >
            Entity
          </motion.span>
          <motion.span
            animate={{ y: [0, 3, 0] }}
            transition={{ duration: 3.1, repeat: Infinity, delay: 0.4, ease: "easeInOut" }}
            className="absolute bottom-2 right-0 rounded-full border border-[#3B82F6]/45 bg-[#3B82F6]/20 px-1.5 py-0.5 font-mono text-[8px] text-[#BFDBFE]"
          >
            Topic
          </motion.span>
        </div>
      </div>
    </div>
  );
}

function ConnectVisual() {
  const nodes = [
    { x: 135, y: 66, r: 10, color: "#8B5CF6" },
    { x: 64, y: 40, r: 6.5, color: "#3B82F6" },
    { x: 206, y: 38, r: 6.5, color: "#22D3EE" },
    { x: 74, y: 108, r: 6, color: "#22D3EE" },
    { x: 198, y: 112, r: 7, color: "#3B82F6" },
    { x: 135, y: 126, r: 5, color: "#A78BFA" },
  ];

  const edges = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [0, 5],
    [1, 3],
    [2, 4],
    [3, 5],
    [4, 5],
  ];

  return (
    <div className="relative flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#070B18]/80">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(59,130,246,0.16),transparent_70%)]" />
      <svg viewBox="0 0 270 155" className="h-full w-full" aria-hidden="true">
        {edges.map(([a, b], idx) => (
          <motion.line
            key={`${a}-${b}`}
            x1={nodes[a].x}
            y1={nodes[a].y}
            x2={nodes[b].x}
            y2={nodes[b].y}
            stroke={idx % 2 === 0 ? "#22D3EE" : "#8B5CF6"}
            strokeOpacity="0.45"
            strokeWidth="1.2"
            animate={{ strokeOpacity: [0.22, 0.78, 0.22] }}
            transition={{ duration: 2.8, repeat: Infinity, delay: idx * 0.24, ease: "easeInOut" }}
          />
        ))}
        {nodes.map((n, i) => (
          <g key={i}>
            <motion.circle
              cx={n.x}
              cy={n.y}
              r={n.r + 7}
              fill={n.color}
              fillOpacity="0.16"
              animate={{ r: [n.r + 4, n.r + 10, n.r + 4], fillOpacity: [0.1, 0.26, 0.1] }}
              transition={{ duration: 3, repeat: Infinity, delay: i * 0.3, ease: "easeInOut" }}
            />
            <circle cx={n.x} cy={n.y} r={n.r} fill="#0B1021" stroke={n.color} strokeWidth="2" />
            <circle cx={n.x} cy={n.y} r={Math.max(2, n.r * 0.36)} fill={n.color} />
          </g>
        ))}
      </svg>
    </div>
  );
}

function ExploreVisual() {
  return (
    <div className="relative flex h-52 w-full flex-col justify-center gap-3 overflow-hidden rounded-xl border border-white/[0.06] bg-[#070B18]/80 px-4 py-4">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_30%,rgba(34,211,238,0.14),transparent_68%)]" />

      {/* User query */}
      <motion.div
        animate={{ opacity: [0.84, 1, 0.84] }}
        transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
        className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm border border-white/[0.1] bg-white/[0.06] px-3 py-2 text-[11px] leading-snug text-[#E2E8F0]"
      >
        How do Transformers connect to RAG?
      </motion.div>

      {/* AI answer */}
      <motion.div
        animate={{ y: [0, -2, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        className="mr-auto max-w-[92%] rounded-2xl rounded-bl-sm border border-[#22D3EE]/28 bg-gradient-to-br from-[#8B5CF6]/16 via-[#101629]/95 to-[#22D3EE]/12 px-3.5 py-3 shadow-[0_8px_24px_-12px_rgba(34,211,238,0.35)]"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[9px] tracking-[0.14em] text-[#67E8F9] uppercase">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE]" />
            Atlas Synthesis
          </span>
          <span className="inline-flex items-center gap-0.5" aria-hidden="true">
            {[0, 0.2, 0.4].map((d) => (
              <motion.span
                key={d}
                className="h-1 w-1 rounded-full bg-[#67E8F9]"
                animate={{ opacity: [0.25, 1, 0.25] }}
                transition={{ duration: 1.2, repeat: Infinity, delay: d }}
              />
            ))}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-[#CBD5E1]">
          Transformers power dense embeddings and reasoning, while RAG grounds outputs in retrieved graph passages.
        </p>
        <div className="mt-2.5 flex items-center gap-1.5">
          <span className="rounded-md border border-[#8B5CF6]/35 bg-[#8B5CF6]/15 px-2 py-0.5 font-mono text-[8.5px] text-[#DDD6FE]">
            #Transformers
          </span>
          <span className="rounded-md border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-2 py-0.5 font-mono text-[8.5px] text-[#CFFAFE]">
            #RAG
          </span>
        </div>
      </motion.div>
    </div>
  );
}

const FEATURES = [
  {
    index: "01",
    tag: "DISCOVER",
    title: "Turn documents into intelligence.",
    description:
      "Upload research papers, PDFs and notes. Atlas identifies important entities, topics and concepts.",
    icon: FileText,
    visual: DiscoverVisual,
  },
  {
    index: "02",
    tag: "CONNECT",
    title: "See what others miss.",
    description:
      "Explore relationships between concepts through an interactive knowledge graph.",
    icon: Network,
    visual: ConnectVisual,
  },
  {
    index: "03",
    tag: "EXPLORE",
    title: "Ask better questions.",
    description:
      "Discover new connections and interact with your knowledge base through intelligent conversations.",
    icon: MessageSquareText,
    visual: ExploreVisual,
  },
] as const;

export function Features() {
  return (
    <section
      id="features"
      className="atlas-cv-auto relative w-full overflow-hidden bg-transparent py-24 sm:py-32 lg:py-36"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(139,92,246,0.09),rgba(59,130,246,0.04)_42%,transparent_70%)] blur-3xl"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-6 lg:px-10">
        <SectionHeading
          eyebrow="Introducing Atlas"
          title={
            <>
              Information is everywhere.
              <br />
              <span className="atlas-gradient-text">Understanding is everything.</span>
            </>
          }
          description="Atlas turns disconnected information into an interconnected intelligence layer."
        />

        <div className="mt-16 grid gap-6 lg:grid-cols-3 lg:gap-7">
          {FEATURES.map((feature, idx) => {
            const Visual = feature.visual;
            const Icon = feature.icon;
            return (
              <motion.div
                key={feature.tag}
                initial={{ opacity: 0, y: 32 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={ATLAS_VIEWPORT}
                transition={{ duration: 0.72, delay: idx * 0.12, ease: ATLAS_EASE }}
                className="flex"
              >
                <GlassCard tilt maxTilt={4.5} className="flex w-full flex-col p-6 sm:p-7">
                  {/* Header row */}
                  <div className="mb-5 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.18em] text-[#94A3B8]">
                      <span className="text-[#22D3EE]">{feature.index}</span>
                      <span className="text-white/20">/</span>
                      <span>{feature.tag}</span>
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-[#C4B5FD] transition-colors group-hover:border-[#22D3EE]/40 group-hover:text-[#22D3EE]">
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>

                  {/* Animated custom visual */}
                  <Visual />

                  {/* Copy with aligned baseline rhythm across all 3 cards */}
                  <h3 className="font-display mt-6 text-xl font-semibold leading-[1.28] tracking-[-0.02em] text-[#F8FAFC] lg:min-h-[3.35rem]">
                    {feature.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#94A3B8] sm:text-[15px]">
                    {feature.description}
                  </p>
                </GlassCard>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
