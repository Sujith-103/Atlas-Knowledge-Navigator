"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import { AtlasLogo } from "@/components/ui/AtlasLogo";

const FOOTER_LINKS = [
  { label: "Discover", href: "#discover" },
  { label: "Features", href: "#features" },
  { label: "Technology", href: "#technology" },
  { label: "GitHub", href: "https://github.com", external: true },
] as const;

export function Footer() {
  const handleAnchor = (e: React.MouseEvent<HTMLAnchorElement>, href: string, external?: boolean) => {
    if (external) return;
    e.preventDefault();
    const id = href.replace("#", "");
    const el = document.getElementById(id);
    if (!el) return;
    if (window.__atlasLenis) {
      window.__atlasLenis.scrollTo(el, { offset: -72, duration: 1.1 });
    } else {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <footer className="relative border-t border-white/[0.08] bg-[#050711]/55 backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#8B5CF6]/45 to-transparent"
      />

      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-6 py-14 md:flex-row md:items-center md:justify-between lg:px-10">
        <div className="flex flex-col gap-3">
          <AtlasLogo size="md" />
          <p className="text-sm text-[#94A3B8]">
            Navigate the universe of knowledge.
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-6 text-sm text-[#94A3B8]"
        >
          {FOOTER_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target={"external" in link && link.external ? "_blank" : undefined}
              rel={"external" in link && link.external ? "noreferrer noopener" : undefined}
              onClick={(e) => handleAnchor(e, link.href, "external" in link && link.external)}
              data-cursor="link"
              className="group inline-flex items-center gap-1.5 transition-colors hover:text-[#F8FAFC]"
            >
              {"external" in link && link.external && (
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              )}
              <span className="relative">
                {link.label}
                <span className="absolute -bottom-0.5 left-0 h-px w-0 bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300 group-hover:w-full" />
              </span>
            </a>
          ))}
        </nav>
      </div>

      <div className="border-t border-white/[0.05]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-6 py-6 text-xs text-[#64748B] sm:flex-row sm:items-center lg:px-10">
          <p>© 2026 Atlas. Built for curious minds.</p>
          <p className="font-mono text-[11px] tracking-[0.12em] text-[#64748B]/80">
            KNOWLEDGE GRAPH INTELLIGENCE PLATFORM
          </p>
        </div>
      </div>
    </footer>
  );
}
