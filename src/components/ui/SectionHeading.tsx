"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { ATLAS_EASE, ATLAS_VIEWPORT } from "@/lib/animations";

interface SectionHeadingProps {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  align?: "left" | "center";
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "center",
  className,
}: SectionHeadingProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={ATLAS_VIEWPORT}
      transition={{ duration: 0.75, ease: ATLAS_EASE }}
      className={cn(
        "max-w-3xl",
        align === "center" ? "mx-auto text-center" : "text-left",
        className
      )}
    >
      <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-medium tracking-[0.2em] text-[#94A3B8] uppercase backdrop-blur-md">
        <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE] shadow-[0_0_8px_#22D3EE] atlas-pulse-dot" />
        {eyebrow}
      </span>

      <h2 className="font-display mt-6 text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#F8FAFC] sm:text-4xl lg:text-5xl">
        {title}
      </h2>

      {description && (
        <p className="mt-5 text-base leading-relaxed text-[#94A3B8] sm:text-lg">
          {description}
        </p>
      )}
    </motion.div>
  );
}
