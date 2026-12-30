"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ATLAS_EASE } from "@/lib/animations";
import { useReducedMotion } from "@/hooks/useReducedMotion";

export function LoadingScreen() {
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;

    let alreadySeen = false;
    try {
      alreadySeen = window.sessionStorage.getItem("atlas_loader_seen") === "1";
    } catch {
      alreadySeen = false;
    }

    if (alreadySeen) {
      const fastId = requestAnimationFrame(() => setVisible(false));
      return () => cancelAnimationFrame(fastId);
    }

    const start = performance.now();
    const duration = 360;
    let rafId = 0;
    let hideTimer = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - pct, 3);
      setProgress(Math.round(eased * 100));

      if (pct < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        try {
          window.sessionStorage.setItem("atlas_loader_seen", "1");
        } catch {
          // ignore storage quota errors
        }
        hideTimer = window.setTimeout(() => setVisible(false), 40);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, [reducedMotion]);

  const shouldShow = visible && !reducedMotion;

  return (
    <AnimatePresence>
      {shouldShow && (
        <motion.div
          key="atlas-loader"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: ATLAS_EASE }}
          aria-hidden="true"
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#050711]"
        >
          <div className="relative flex flex-col items-center">
            {/* Ambient radial glow */}
            <div className="pointer-events-none absolute -inset-24 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.18)_0%,rgba(34,211,238,0.06)_45%,transparent_72%)] blur-2xl" />

            <motion.svg
              width="68"
              height="68"
              viewBox="0 0 36 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              initial={{ scale: 0.88, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.5, ease: ATLAS_EASE }}
              className="relative"
            >
              <defs>
                <linearGradient id="loader-grad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#8B5CF6" />
                  <stop offset="50%" stopColor="#3B82F6" />
                  <stop offset="100%" stopColor="#22D3EE" />
                </linearGradient>
              </defs>
              <motion.circle
                cx="18"
                cy="18"
                r="14.5"
                stroke="url(#loader-grad)"
                strokeWidth="0.9"
                strokeOpacity="0.4"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.85, ease: ATLAS_EASE }}
              />
              <motion.path
                d="M18 6.5L28.2 24.5H7.8L18 6.5Z"
                stroke="url(#loader-grad)"
                strokeWidth="1.25"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.8, ease: ATLAS_EASE, delay: 0.08 }}
              />
              <circle cx="18" cy="6.5" r="2.1" fill="#C4B5FD" />
              <circle cx="28.2" cy="24.5" r="2.1" fill="#22D3EE" />
              <circle cx="7.8" cy="24.5" r="2.1" fill="#60A5FA" />
              <circle cx="18" cy="18" r="2.3" fill="#F8FAFC" />
            </motion.svg>

            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.15, ease: ATLAS_EASE }}
              className="font-display relative mt-5 text-xs font-medium tracking-[0.38em] text-[#F8FAFC] uppercase"
            >
              ATLAS
            </motion.p>

            <div className="relative mt-5 h-[1.5px] w-44 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] via-[#3B82F6] to-[#22D3EE] transition-[width] duration-75"
                style={{ width: `${progress}%` }}
              />
            </div>

            <span className="mt-3 font-mono text-[10px] tracking-[0.22em] text-[#64748B]">
              INITIALIZING GRAPH • {progress}%
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
