"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { AtlasLogo } from "@/components/ui/AtlasLogo";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { ATLAS_EASE } from "@/lib/animations";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Discover", href: "#discover", id: "discover" },
  { label: "Features", href: "#features", id: "features" },
  { label: "Experience", href: "#experience", id: "experience" },
  { label: "Technology", href: "#technology", id: "technology" },
] as const;

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState<string>("discover");
  const [mobileOpen, setMobileOpen] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);

  const scrollToHref = useCallback((href: string) => {
    setMobileOpen(false);
    const id = href.replace("#", "");
    const target = document.getElementById(id);
    if (!target) return;

    if (window.__atlasLenis) {
      window.__atlasLenis.scrollTo(target, { offset: -72, duration: 1.15 });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const scrollY = window.scrollY;
      setScrolled(scrollY > 36);

      // Update top hairline progress directly without React re-render
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (progressRef.current) {
        const pct = maxScroll > 0 ? Math.min(Math.max(scrollY / maxScroll, 0), 1) : 0;
        progressRef.current.style.transform = `scaleX(${pct.toFixed(4)})`;
      }

      // Deterministic scroll-spy strictly aligned to page order
      const marker = window.innerHeight * 0.38;
      let current: string = NAV_ITEMS[0].id;

      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= marker) {
          current = item.id;
        }
      }

      // Ensure final section activates cleanly at bottom of document
      if (maxScroll > 0 && scrollY >= maxScroll - 140) {
        current = NAV_ITEMS[NAV_ITEMS.length - 1].id;
      }

      setActiveId((prev) => (prev === current ? prev : current));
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
  }, []);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4 sm:pt-5 pointer-events-none">
        <motion.nav
          initial={{ y: -24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.75, ease: ATLAS_EASE, delay: 0.15 }}
          aria-label="Primary navigation"
          className={cn(
            "pointer-events-auto relative flex w-full max-w-5xl items-center justify-between overflow-hidden rounded-full border px-3.5 py-2 sm:px-5 sm:py-2.5 transition-all duration-300",
            scrolled
              ? "border-white/[0.13] bg-[#080C18]/82 shadow-[0_14px_45px_-18px_rgba(0,0,0,0.88),0_0_0_1px_rgba(139,92,246,0.09)] backdrop-blur-2xl"
              : "border-white/[0.08] bg-[#090D1B]/44 backdrop-blur-xl"
          )}
        >
          {/* Subtle scroll-progress hairline inside pill bottom edge */}
          <span
            ref={progressRef}
            aria-hidden="true"
            style={{ transform: "scaleX(0)" }}
            className="pointer-events-none absolute inset-x-8 bottom-0 h-[1.5px] origin-left bg-gradient-to-r from-[#8B5CF6] via-[#3B82F6] to-[#22D3EE] opacity-75"
          />

          {/* Left: Logo */}
          <a
            href="#discover"
            onClick={(e) => {
              e.preventDefault();
              scrollToHref("#discover");
            }}
            data-cursor="link"
            aria-label="Atlas home"
            className="rounded-full px-1 py-0.5 transition-opacity hover:opacity-90"
          >
            <AtlasLogo size="sm" />
          </a>

          {/* Center: Nav Links */}
          <div className="hidden md:flex items-center gap-1 rounded-full border border-white/[0.05] bg-white/[0.025] p-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToHref(item.href);
                  }}
                  data-cursor="link"
                  className={cn(
                    "group relative rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors duration-200",
                    isActive ? "text-[#F8FAFC]" : "text-[#94A3B8] hover:text-[#E2E8F0]"
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="atlas-nav-pill"
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className="absolute inset-0 rounded-full border border-white/[0.12] bg-gradient-to-r from-[#8B5CF6]/24 via-[#3B82F6]/18 to-[#22D3EE]/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                    />
                  )}
                  <span className="relative z-10">
                    {item.label}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -bottom-0.5 left-0 h-px bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300",
                        isActive ? "w-0" : "w-0 group-hover:w-full"
                      )}
                    />
                  </span>
                </a>
              );
            })}
          </div>

          {/* Right: CTA + Mobile Toggle */}
          <div className="flex items-center gap-2">
            <Link
              href="/studio"
              data-cursor="link"
              className="hidden rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-[12px] font-medium text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/45 hover:text-[#F8FAFC] sm:inline-flex"
            >
              Studio
            </Link>
            <div className="hidden sm:block">
              <MagneticButton
                href="#experience"
                variant="primary"
                size="sm"
                strength={0.22}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToHref("#experience");
                }}
              >
                <span>Launch Atlas</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </MagneticButton>
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-[#F8FAFC] transition-colors hover:bg-white/[0.09] md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </motion.nav>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            key="mobile-nav-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-40 bg-[#050711]/75 backdrop-blur-md md:hidden"
          >
            <motion.div
              key="mobile-nav-panel"
              initial={{ opacity: 0, y: -16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              transition={{ duration: 0.32, ease: ATLAS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="mx-4 mt-20 rounded-3xl border border-white/[0.1] bg-[#0B1021]/95 p-5 shadow-2xl backdrop-blur-2xl"
            >
              <nav className="flex flex-col gap-1.5" aria-label="Mobile navigation">
                {NAV_ITEMS.map((item) => {
                  const isActive = activeId === item.id;
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      onClick={(e) => {
                        e.preventDefault();
                        scrollToHref(item.href);
                      }}
                      className={cn(
                        "flex items-center justify-between rounded-2xl px-4 py-3 text-base font-medium transition-colors",
                        isActive
                          ? "border border-white/[0.1] bg-gradient-to-r from-[#8B5CF6]/20 to-[#22D3EE]/12 text-[#F8FAFC]"
                          : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-[#F8FAFC]"
                      )}
                    >
                      <span>{item.label}</span>
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isActive ? "bg-[#22D3EE]" : "bg-white/15"
                        )}
                      />
                    </a>
                  );
                })}
              </nav>

              <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.08] pt-4">
                <Link
                  href="/studio"
                  onClick={() => setMobileOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-5 py-2.5 text-sm font-medium text-[#E9D5FF]"
                >
                  <span>Open v2.0 Studio</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <a
                  href="#experience"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToHref("#experience");
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8B5CF6] via-[#5B6CF9] to-[#22D3EE] px-5 py-3 text-sm font-medium text-[#F8FAFC]"
                >
                  <span>Launch Atlas</span>
                  <ArrowUpRight className="h-4 w-4" />
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
