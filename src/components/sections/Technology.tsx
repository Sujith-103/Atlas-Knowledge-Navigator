"use client";

import React from "react";
import { motion } from "framer-motion";
import { Cpu, Network, Server } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ATLAS_EASE, ATLAS_VIEWPORT } from "@/lib/animations";

const STACK_GROUPS = [
  {
    index: "01",
    category: "AI ENGINE",
    headline: "Local-first reasoning power",
    description:
      "Private, high-throughput inference orchestrated through open-weight foundation models with full data sovereignty.",
    icon: Cpu,
    accent: "#A78BFA",
    glow: "rgba(139, 92, 246, 0.16)",
    footerNote: "Designed for private local execution and controllable model selection.",
    items: [
      { name: "Ollama", role: "Local model runtime & serving" },
      { name: "Qwen", role: "Multilingual reasoning & synthesis" },
    ],
  },
  {
    index: "02",
    category: "KNOWLEDGE ENGINE",
    headline: "From raw text to living graphs",
    description:
      "A multi-stage semantic pipeline that parses documents, links entities, embeds meaning, and constructs queryable structure.",
    icon: Network,
    accent: "#60A5FA",
    glow: "rgba(59, 130, 246, 0.16)",
    footerNote: null,
    items: [
      { name: "Entity Extraction", role: "Identifies key concepts & terms" },
      { name: "Relationship Detection", role: "Maps semantic dependencies" },
      { name: "Vector Embeddings", role: "Continuous similarity space" },
      { name: "Graph Construction", role: "Builds connected topology" },
    ],
  },
  {
    index: "03",
    category: "INFRASTRUCTURE",
    headline: "Modern, resilient foundation",
    description:
      "Engineered end-to-end for responsive visualization, fast asynchronous ingestion, and hybrid relational-vector persistence.",
    icon: Server,
    accent: "#22D3EE",
    glow: "rgba(34, 211, 238, 0.14)",
    footerNote: null,
    items: [
      { name: "Next.js", role: "App Router & edge interface" },
      { name: "FastAPI", role: "High-speed Python AI API" },
      { name: "PostgreSQL", role: "Transactional graph metadata" },
      { name: "pgvector", role: "Indexed vector recall" },
    ],
  },
] as const;

export function Technology() {
  return (
    <section
      id="technology"
      className="atlas-cv-auto relative w-full overflow-hidden bg-transparent py-24 sm:py-32 lg:py-36"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/4 top-1/2 h-[480px] w-[520px] -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.09),transparent_68%)] blur-3xl"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-6 lg:px-10">
        <SectionHeading
          eyebrow="Architecture & Stack"
          title={
            <>
              Intelligence engineered
              <br />
              <span className="atlas-gradient-text">to connect.</span>
            </>
          }
          description="Every layer of Atlas is purpose-built to turn complex knowledge bases into fast, explainable, interactive discovery."
        />

        <div className="relative mt-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-10 right-10 top-12 hidden h-px bg-gradient-to-r from-[#8B5CF6]/40 via-[#3B82F6]/40 to-[#22D3EE]/40 lg:block"
          />

          <div className="grid gap-6 lg:grid-cols-3 lg:gap-7">
            {STACK_GROUPS.map((group, idx) => {
              const Icon = group.icon;
              return (
                <motion.div
                  key={group.category}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={ATLAS_VIEWPORT}
                  transition={{ duration: 0.72, delay: idx * 0.12, ease: ATLAS_EASE }}
                  className="flex"
                >
                  <GlassCard tilt maxTilt={5.5} className="flex w-full flex-col p-6 sm:p-7">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full opacity-70 blur-3xl"
                      style={{ backgroundColor: group.glow }}
                    />

                    <div className="relative flex items-center justify-between">
                      <span className="font-mono text-[11px] font-medium tracking-[0.2em] text-[#94A3B8]">
                        <span style={{ color: group.accent }}>{group.index}</span>
                        <span className="mx-2 text-white/20">•</span>
                        {group.category}
                      </span>
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0B1021]/90"
                        style={{ color: group.accent }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>

                    <h3 className="font-display relative mt-6 text-xl font-semibold tracking-[-0.02em] text-[#F8FAFC]">
                      {group.headline}
                    </h3>
                    <p className="relative mt-2.5 text-sm leading-relaxed text-[#94A3B8]">
                      {group.description}
                    </p>

                    {/* Clean two-line stacked rows so long names & descriptions never truncate */}
                    <div className="relative mt-6 flex flex-1 flex-col gap-2.5 border-t border-white/[0.07] pt-5">
                      {group.items.map((item) => (
                        <div
                          key={item.name}
                          className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5 transition-colors hover:border-white/[0.14] hover:bg-white/[0.05]"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: group.accent,
                                boxShadow: `0 0 8px ${group.accent}`,
                              }}
                            />
                            <span className="font-display text-sm font-medium text-[#F8FAFC]">
                              {item.name}
                            </span>
                          </div>
                          <p className="mt-0.5 pl-4 text-[12px] text-[#64748B]">
                            {item.role}
                          </p>
                        </div>
                      ))}

                      {group.footerNote && (
                        <div className="mt-auto rounded-xl border border-[#8B5CF6]/20 bg-[#8B5CF6]/[0.06] px-3.5 py-3 text-[12px] leading-relaxed text-[#CBD5E1]/90">
                          {group.footerNote}
                        </div>
                      )}
                    </div>
                  </GlassCard>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
