"use client";

import React, { useEffect, useRef } from "react";
import { lerp } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type CursorMode = "default" | "button" | "link" | "card" | "graph" | "text";

export function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;

    const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFinePointer) return;

    const dot = dotRef.current;
    const ring = ringRef.current;
    const label = labelRef.current;
    if (!dot || !ring || !label) return;

    document.body.classList.add("has-custom-cursor");

    const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const ringPos = { x: mouse.x, y: mouse.y };
    let size = 34;
    let targetSize = 34;
    let dotScale = 1;
    let targetDotScale = 1;
    let isPressed = false;
    let visible = false;
    let mode: CursorMode = "default";
    let badgeText = "";
    let rafId = 0;

    const applyModeStyles = (nextMode: CursorMode, nextText: string) => {
      if (mode === nextMode && badgeText === nextText) return;
      mode = nextMode;
      badgeText = nextText;

      if (nextText) {
        label.textContent = nextText;
        label.style.opacity = "1";
      } else {
        label.style.opacity = "0";
      }

      if (nextMode === "button") {
        targetSize = nextText ? 74 : 58;
        targetDotScale = nextText ? 0 : 0.55;
        ring.style.borderColor = "rgba(34, 211, 238, 0.78)";
        ring.style.backgroundColor = "rgba(139, 92, 246, 0.14)";
        ring.style.boxShadow =
          "0 0 26px rgba(139, 92, 246, 0.34), 0 0 12px rgba(34, 211, 238, 0.25)";
      } else if (nextMode === "link") {
        targetSize = 48;
        targetDotScale = 0.7;
        ring.style.borderColor = "rgba(167, 139, 250, 0.72)";
        ring.style.backgroundColor = "rgba(139, 92, 246, 0.08)";
        ring.style.boxShadow = "0 0 16px rgba(139, 92, 246, 0.28)";
      } else if (nextMode === "graph") {
        targetSize = 72;
        targetDotScale = 0;
        ring.style.borderColor = "rgba(34, 211, 238, 0.75)";
        ring.style.backgroundColor = "rgba(10, 16, 34, 0.22)";
        ring.style.boxShadow =
          "0 0 24px rgba(34, 211, 238, 0.24), inset 0 0 12px rgba(139, 92, 246, 0.14)";
      } else if (nextMode === "card") {
        targetSize = nextText ? 68 : 44;
        targetDotScale = nextText ? 0 : 0.85;
        ring.style.borderColor = "rgba(139, 92, 246, 0.48)";
        ring.style.backgroundColor = nextText ? "rgba(10, 16, 34, 0.24)" : "rgba(139, 92, 246, 0.04)";
        ring.style.boxShadow = "0 0 18px rgba(139, 92, 246, 0.18)";
      } else if (nextMode === "text") {
        targetSize = 0;
        targetDotScale = 0;
        ring.style.boxShadow = "none";
      } else {
        targetSize = 34;
        targetDotScale = 1;
        ring.style.borderColor = "rgba(167, 139, 250, 0.5)";
        ring.style.backgroundColor = "transparent";
        ring.style.boxShadow = "0 0 12px rgba(139, 92, 246, 0.16)";
      }
    };

    const resolveTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) {
        applyModeStyles("default", "");
        return;
      }

      if (target.closest("input, textarea, [contenteditable='true']")) {
        applyModeStyles("text", "");
        return;
      }

      const explicit = target.closest<HTMLElement>("[data-cursor]");
      if (explicit) {
        const cursorType = (explicit.dataset.cursor || "default") as CursorMode;
        const customText =
          explicit.dataset.cursorText || (cursorType === "graph" ? "EXPLORE" : "");
        applyModeStyles(cursorType, customText);
        return;
      }

      if (target.closest("button, [role='button']")) {
        applyModeStyles("button", "");
        return;
      }

      if (target.closest("a")) {
        applyModeStyles("link", "");
        return;
      }

      applyModeStyles("default", "");
    };

    const handleMove = (e: PointerEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (!visible) {
        visible = true;
        ringPos.x = mouse.x;
        ringPos.y = mouse.y;
        dot.style.opacity = "1";
        ring.style.opacity = "1";
      }
      resolveTarget(e.target);
    };

    const handleDown = () => {
      isPressed = true;
    };

    const handleUp = () => {
      isPressed = false;
    };

    const handleLeave = () => {
      visible = false;
      dot.style.opacity = "0";
      ring.style.opacity = "0";
      label.style.opacity = "0";
    };

    const animate = () => {
      const pressFactor = isPressed ? 0.8 : 1;
      ringPos.x = lerp(ringPos.x, mouse.x, 0.18);
      ringPos.y = lerp(ringPos.y, mouse.y, 0.18);
      size = lerp(size, targetSize * pressFactor, 0.2);
      dotScale = lerp(dotScale, targetDotScale * pressFactor, 0.26);

      dot.style.transform = `translate3d(${mouse.x}px, ${mouse.y}px, 0) translate(-50%, -50%) scale(${dotScale.toFixed(3)})`;
      ring.style.width = `${size.toFixed(1)}px`;
      ring.style.height = `${size.toFixed(1)}px`;
      ring.style.transform = `translate3d(${ringPos.x}px, ${ringPos.y}px, 0) translate(-50%, -50%)`;
      label.style.transform = `translate3d(${ringPos.x}px, ${ringPos.y}px, 0) translate(-50%, -50%)`;

      rafId = requestAnimationFrame(animate);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerdown", handleDown, { passive: true });
    window.addEventListener("pointerup", handleUp, { passive: true });
    document.addEventListener("mouseleave", handleLeave, { passive: true });

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      document.body.classList.remove("has-custom-cursor");
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      document.removeEventListener("mouseleave", handleLeave);
    };
  }, [reducedMotion]);

  if (reducedMotion) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100] hidden md:block">
      {/* Crisp 1px trailing ring (sized directly, never blurry scaled) */}
      <div
        ref={ringRef}
        style={{ width: 34, height: 34 }}
        className="fixed left-0 top-0 rounded-full border border-[#A78BFA]/50 opacity-0 transition-[border-color,background-color,box-shadow,opacity] duration-200 will-change-transform"
      />
      {/* Sibling unscaled text badge so typography stays pixel-crisp */}
      <div
        ref={labelRef}
        className="fixed left-0 top-0 whitespace-nowrap font-display text-[9px] font-semibold tracking-[0.2em] text-[#E0F2FE] uppercase opacity-0 drop-shadow-[0_1px_6px_rgba(5,7,17,0.95)] transition-opacity duration-150 will-change-transform"
      />
      {/* Glowing primary pointer dot */}
      <div
        ref={dotRef}
        className="fixed left-0 top-0 h-2 w-2 rounded-full bg-[#22D3EE] opacity-0 shadow-[0_0_14px_rgba(34,211,238,0.85),0_0_24px_rgba(139,92,246,0.5)] transition-opacity duration-200 will-change-transform"
      />
    </div>
  );
}
