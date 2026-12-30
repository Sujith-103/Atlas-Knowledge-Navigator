"use client";

import React from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { ATLAS_EASE, ATLAS_VIEWPORT } from "@/lib/animations";

const NeuralCanvas = dynamic(
  () => import("@/components/3d/NeuralCanvas").then((mod) => mod.NeuralCanvas),
  { ssr: false }
);

export function FinalCTA() {
  const scrollToGraph = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    const target = document.getElementById("experience");
    if (!target) return;
    if (window.__atlasLenis) {
      window.__atlasLenis.scrollTo(target, { offset: -64, duration: 1.25 });
    } else {
      target.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <section className="relative flex min-h-[78vh] w-full items-center justify-center overflow-hidden bg-[#050711] py-28 sm:py-36">
      {/* Subtle 3D Neural background */}
      <div className="pointer-events-none absolute inset-0 z-0 opacity-90">
        <NeuralCanvas variant="cta" className="h-full w-full" />
      </div>

      {/* Atmospheric radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.22),rgba(59,130,246,0.1)_32%,rgba(34,211,238,0.05)_50%,transparent_72%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,transparent_25%,#050711_86%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-28 bg-gradient-to-b from-[#050711] to-transparent"
      />

      <motion.div
        initial={{ opacity: 0, y: 28 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={ATLAS_VIEWPORT}
        transition={{ duration: 0.85, ease: ATLAS_EASE }}
        className="relative z-10 mx-auto max-w-4xl px-6 text-center"
      >
        <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.11] bg-[#0B1021]/65 px-4 py-1.5 font-mono text-[11px] tracking-[0.2em] text-[#CBD5E1] uppercase backdrop-blur-xl">
          <span className="h-1.5 w-1.5 rounded-full bg-[#8B5CF6] shadow-[0_0_8px_#8B5CF6] atlas-pulse-dot" />
          Begin Discovery
        </span>

        <h2 className="font-display mt-8 text-4xl font-semibold leading-[1.04] tracking-[-0.035em] text-[#F8FAFC] sm:text-5xl lg:text-6xl">
          Every answer starts
          <br />
          <span className="atlas-gradient-text-animated">with a connection.</span>
        </h2>

        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#94A3B8] sm:text-lg">
          Build your knowledge universe. Discover relationships. Think beyond boundaries.
        </p>

        <div className="mt-10 flex justify-center">
          <MagneticButton
            variant="primary"
            size="lg"
            href="#experience"
            cursorText="ENTER"
            onClick={scrollToGraph}
            className="px-9 py-4"
          >
            <span>Enter the Atlas Universe</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
          </MagneticButton>
        </div>
      </motion.div>
    </section>
  );
}
