"use client";

import React, { useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/useReducedMotion";

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  tilt?: boolean;
  maxTilt?: number;
  cursorText?: string;
}

export function GlassCard({
  children,
  className,
  tilt = false,
  maxTilt = 6,
  cursorText,
}: GlassCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const isFine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFine) return;

    let rafId = 0;

    const handleMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        el.style.setProperty("--mouse-x", `${x}px`);
        el.style.setProperty("--mouse-y", `${y}px`);

        if (tilt && !reducedMotion) {
          const px = x / rect.width - 0.5;
          const py = y / rect.height - 0.5;
          const rotateY = px * maxTilt * 2;
          const rotateX = -py * maxTilt * 2;
          el.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translate3d(0, -3px, 0)`;
        }
      });
    };

    const handleLeave = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (tilt) {
        el.style.transform = "perspective(1000px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)";
      }
    };

    el.addEventListener("pointermove", handleMove, { passive: true });
    el.addEventListener("pointerleave", handleLeave, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      el.removeEventListener("pointermove", handleMove);
      el.removeEventListener("pointerleave", handleLeave);
    };
  }, [tilt, maxTilt, reducedMotion]);

  return (
    <div
      ref={ref}
      data-cursor="card"
      data-cursor-text={cursorText}
      className={cn(
        "glass-card-root group relative rounded-2xl border border-white/[0.09] bg-[#101629]/55 backdrop-blur-xl transition-[transform,border-color,box-shadow] duration-300 ease-out hover:border-white/[0.16] hover:shadow-[0_20px_60px_-20px_rgba(139,92,246,0.22)]",
        tilt && "will-change-transform",
        className
      )}
    >
      <div className="glass-card-radial-glow" aria-hidden="true" />
      <div className="glass-card-border-glow" aria-hidden="true" />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
