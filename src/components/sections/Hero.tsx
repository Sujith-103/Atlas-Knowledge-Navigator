"use client";

import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Sparkles, ChevronDown } from "lucide-react";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { useReducedMotion } from "@/hooks/useReducedMotion";

gsap.registerPlugin(ScrollTrigger);

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (window.__atlasLenis) {
      window.__atlasLenis.scrollTo(el, { offset: -64, duration: 1.2 });
    } else {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (reducedMotion) return;

    const ctx = gsap.context(() => {
      gsap.from(".hero-reveal", {
        y: 28,
        opacity: 0,
        duration: 0.92,
        ease: "power3.out",
        stagger: 0.085,
        delay: 0.52,
        clearProps: "transform",
      });

      if (contentRef.current && sectionRef.current) {
        gsap.to(contentRef.current, {
          yPercent: 18,
          opacity: 0.25,
          ease: "none",
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });
      }
    }, sectionRef);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <section
      id="discover"
      ref={sectionRef}
      className="relative flex min-h-screen w-full items-center overflow-hidden bg-transparent pt-24 pb-16"
    >
      {/* Interactive cursor exploration region over the global Hero 3D universe */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-0"
        data-cursor="graph"
        data-cursor-text="EXPLORE"
      />

      {/* Foreground Content */}
      <div
        ref={contentRef}
        className="relative z-10 mx-auto w-full max-w-7xl px-6 lg:px-10 will-change-transform"
      >
        <div className="max-w-2xl">
          <div className="hero-reveal inline-flex items-center gap-2.5 rounded-full border border-white/[0.11] bg-[#0B1022]/65 px-4 py-1.5 shadow-[0_0_24px_rgba(139,92,246,0.12)] backdrop-blur-xl">
            <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" />
            <span className="text-[11px] font-medium tracking-[0.22em] text-[#CBD5E1] uppercase">
              Introducing Atlas Intelligence
            </span>
          </div>

          <h1 className="hero-reveal font-display mt-7 text-[clamp(2.55rem,5.2vw,4.65rem)] font-semibold leading-[1.03] tracking-[-0.038em] text-[#F8FAFC]">
            Your Knowledge.
            <br />
            <span className="sm:whitespace-nowrap">
              <span className="atlas-gradient-text-animated">Without Boundaries</span>
              <span className="text-[#22D3EE]">.</span>
            </span>
          </h1>

          <p className="hero-reveal mt-7 max-w-xl text-base leading-[1.7] text-[#94A3B8] sm:text-lg">
            Transform scattered information into an intelligent universe of connected
            knowledge. Discover relationships, explore ideas and uncover what you
            didn&apos;t know you were missing.
          </p>

          <div className="hero-reveal mt-10 flex flex-wrap items-center gap-4">
            <MagneticButton
              variant="primary"
              size="lg"
              href="#experience"
              cursorText="ENTER"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("experience");
              }}
            >
              <span>Explore Atlas</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
            </MagneticButton>

            <MagneticButton
              variant="secondary"
              size="lg"
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("features");
              }}
            >
              <span>Discover How It Works</span>
            </MagneticButton>
          </div>

          <p className="hero-reveal mt-9 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium tracking-[0.06em] text-[#64748B] sm:text-[13px]">
            <span>AI-powered knowledge discovery</span>
            <span className="h-1 w-1 rounded-full bg-[#8B5CF6]/70" aria-hidden="true" />
            <span>Intelligent connections</span>
            <span className="h-1 w-1 rounded-full bg-[#3B82F6]/70" aria-hidden="true" />
            <span>Infinite possibilities</span>
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => scrollTo("features")}
        aria-label="Scroll to features"
        className="hero-reveal absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-1.5 text-[#64748B] transition-colors hover:text-[#CBD5E1] sm:flex"
      >
        <span className="font-mono text-[10px] tracking-[0.26em] uppercase">Scroll</span>
        <ChevronDown className="h-4 w-4 animate-bounce" />
      </button>
    </section>
  );
}
