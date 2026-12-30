"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { ATLAS_EASE, ATLAS_VIEWPORT } from "@/lib/animations";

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
    <section className="atlas-cv-auto relative flex min-h-[78vh] w-full items-center justify-center overflow-hidden bg-transparent py-28 sm:py-36">
      {/* Subtle atmospheric radial glow over global Hero animated 3D background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.2),rgba(59,130,246,0.09)_34%,rgba(34,211,238,0.04)_52%,transparent_72%)]"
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

        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#CBD5E1]/85 sm:text-lg">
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
