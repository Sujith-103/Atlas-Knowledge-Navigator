"use client";

import React, { useRef, useEffect } from "react";
import gsap from "gsap";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

interface MagneticButtonProps {
  children: React.ReactNode;
  className?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  strength?: number;
  cursorText?: string;
  href?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  type?: "button" | "submit" | "reset";
  ariaLabel?: string;
  target?: string;
  rel?: string;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-r from-[#8B5CF6] via-[#5B6CF9] to-[#22D3EE] text-[#F8FAFC] shadow-[0_0_28px_rgba(139,92,246,0.34)] hover:shadow-[0_0_40px_rgba(34,211,238,0.42)] border border-white/20",
  secondary:
    "bg-white/[0.045] hover:bg-white/[0.09] text-[#F8FAFC] border border-white/[0.12] hover:border-cyan-400/40 backdrop-blur-xl",
  ghost:
    "bg-transparent hover:bg-white/[0.05] text-[#CBD5E1] hover:text-[#F8FAFC] border border-transparent hover:border-white/[0.09]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-4 py-2 text-[13px] rounded-full gap-1.5",
  md: "px-6 py-3 text-sm rounded-full gap-2",
  lg: "px-8 py-4 text-[15px] rounded-full gap-2.5",
};

export function MagneticButton({
  children,
  className,
  variant = "primary",
  size = "md",
  strength = 0.28,
  cursorText,
  href,
  onClick,
  type = "button",
  ariaLabel,
  target,
  rel,
}: MagneticButtonProps) {
  const ref = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    const inner = innerRef.current;
    if (!el || !inner || reducedMotion) return;

    const isFine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFine) return;

    const moveX = gsap.quickTo(el, "x", { duration: 0.45, ease: "power3.out" });
    const moveY = gsap.quickTo(el, "y", { duration: 0.45, ease: "power3.out" });
    const innerX = gsap.quickTo(inner, "x", { duration: 0.45, ease: "power3.out" });
    const innerY = gsap.quickTo(inner, "y", { duration: 0.45, ease: "power3.out" });

    const handleMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const relX = e.clientX - (rect.left + rect.width / 2);
      const relY = e.clientY - (rect.top + rect.height / 2);
      moveX(relX * strength);
      moveY(relY * strength);
      innerX(relX * (strength * 0.45));
      innerY(relY * (strength * 0.45));
    };

    const handleLeave = () => {
      moveX(0);
      moveY(0);
      innerX(0);
      innerY(0);
    };

    el.addEventListener("mousemove", handleMove, { passive: true });
    el.addEventListener("mouseleave", handleLeave, { passive: true });

    return () => {
      el.removeEventListener("mousemove", handleMove);
      el.removeEventListener("mouseleave", handleLeave);
    };
  }, [strength, reducedMotion]);

  const sharedClasses = cn(
    "group relative inline-flex items-center justify-center font-medium tracking-[0.01em] transition-all duration-300 overflow-hidden select-none whitespace-nowrap",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className
  );

  const innerContent = (
    <>
      {variant === "primary" && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
        />
      )}
      <span ref={innerRef} className="relative z-10 inline-flex items-center gap-2">
        {children}
      </span>
    </>
  );

  return (
    <div ref={ref} className="inline-flex will-change-transform">
      {href ? (
        <a
          href={href}
          onClick={onClick}
          aria-label={ariaLabel}
          target={target}
          rel={rel}
          data-cursor="button"
          data-cursor-text={cursorText}
          className={sharedClasses}
        >
          {innerContent}
        </a>
      ) : (
        <button
          type={type}
          onClick={onClick}
          aria-label={ariaLabel}
          data-cursor="button"
          data-cursor-text={cursorText}
          className={sharedClasses}
        >
          {innerContent}
        </button>
      )}
    </div>
  );
}
