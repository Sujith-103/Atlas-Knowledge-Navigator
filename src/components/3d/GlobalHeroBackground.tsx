"use client";

import React, { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const NeuralCanvas = dynamic(
  () => import("@/components/3d/NeuralCanvas").then((mod) => mod.NeuralCanvas),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="h-full w-full bg-[radial-gradient(circle_at_68%_46%,rgba(139,92,246,0.16),rgba(59,130,246,0.08)_34%,transparent_68%)]"
      />
    ),
  }
);

/**
 * Single fixed full-viewport animated Hero 3D neural constellation running
 * continuously behind every section of the site (1 WebGL context total).
 */
export function GlobalHeroBackground() {
  const layerRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const layer = layerRef.current;
    const scrim = scrimRef.current;
    if (!layer || !scrim) return;

    let rafId = 0;

    const update = () => {
      const scrollY = window.scrollY;
      const vh = window.innerHeight || 900;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
      const t = Math.min(Math.max(scrollY / maxScroll, 0), 1);

      // Keep crisp 100% hero brilliance at top, softly attenuate behind middle cards,
      // and subtly bloom back for the final CTA section.
      const heroFade = Math.min(Math.max(scrollY / (vh * 0.9), 0), 1);
      const ctaBloom = Math.max(0, (t - 0.72) / 0.28);

      const opacity = 1 - heroFade * 0.42 + ctaBloom * 0.3;
      const scale = reducedMotion ? 1 : 1 + heroFade * 0.08 - ctaBloom * 0.04;
      const translateY = reducedMotion ? 0 : -heroFade * 22;

      layer.style.opacity = Math.min(opacity, 1).toFixed(3);
      layer.style.transform = `translate3d(0, ${translateY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;

      // Darken middle scroll reading scrim slightly so text contrast stays ultra-crisp
      const scrimOpacity = 0.08 + heroFade * 0.36 - ctaBloom * 0.22;
      scrim.style.opacity = Math.max(0.05, Math.min(scrimOpacity, 0.5)).toFixed(3);
    };

    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reducedMotion]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050711]"
    >
      {/* Live Hero 3D Neural Universe */}
      <div
        ref={layerRef}
        className="absolute inset-0 will-change-transform transition-opacity duration-150"
      >
        <NeuralCanvas variant="hero" className="h-full w-full" />
      </div>

      {/* Atmospheric radial color illumination */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_46%,rgba(139,92,246,0.16),rgba(59,130,246,0.08)_30%,rgba(34,211,238,0.04)_48%,transparent_72%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_75%_at_18%_52%,rgba(5,7,17,0.72)_0%,rgba(5,7,17,0.42)_46%,transparent_100%)]" />

      {/* Dynamic scroll reading scrim (keeps cards & copy razor legible) */}
      <div
        ref={scrimRef}
        style={{ opacity: 0.08 }}
        className="pointer-events-none absolute inset-0 bg-[#050711] transition-opacity duration-150"
      />
    </div>
  );
}
