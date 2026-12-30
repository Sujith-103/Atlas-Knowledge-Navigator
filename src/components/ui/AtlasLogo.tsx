import React from "react";
import { cn } from "@/lib/utils";

interface AtlasLogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: "sm" | "md" | "lg";
}

export function AtlasLogo({ className, showWordmark = true, size = "md" }: AtlasLogoProps) {
  const iconDim = size === "sm" ? 24 : size === "lg" ? 36 : 28;
  const textSize = size === "sm" ? "text-sm" : size === "lg" ? "text-xl" : "text-[15px]";

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="atlas-node-grad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="52%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        {/* Outer subtle orbital ring */}
        <circle cx="18" cy="18" r="14.5" stroke="url(#atlas-node-grad)" strokeOpacity="0.32" strokeWidth="1" />
        {/* Connected neural triad */}
        <path
          d="M18 6.5L28.2 24.5H7.8L18 6.5Z"
          stroke="url(#atlas-node-grad)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <line x1="18" y1="18" x2="18" y2="6.5" stroke="#A78BFA" strokeOpacity="0.7" strokeWidth="1" />
        <line x1="18" y1="18" x2="28.2" y2="24.5" stroke="#22D3EE" strokeOpacity="0.7" strokeWidth="1" />
        <line x1="18" y1="18" x2="7.8" y2="24.5" stroke="#3B82F6" strokeOpacity="0.7" strokeWidth="1" />
        {/* Nodes */}
        <circle cx="18" cy="6.5" r="2.3" fill="#C4B5FD" />
        <circle cx="28.2" cy="24.5" r="2.3" fill="#22D3EE" />
        <circle cx="7.8" cy="24.5" r="2.3" fill="#60A5FA" />
        <circle cx="18" cy="18" r="2.6" fill="#F8FAFC" />
        <circle cx="18" cy="18" r="4.6" stroke="url(#atlas-node-grad)" strokeOpacity="0.55" strokeWidth="0.9" />
      </svg>
      {showWordmark && (
        <span
          className={cn(
            "font-display font-semibold tracking-[0.22em] text-[#F8FAFC] uppercase",
            textSize
          )}
        >
          ATLAS
        </span>
      )}
    </span>
  );
}
