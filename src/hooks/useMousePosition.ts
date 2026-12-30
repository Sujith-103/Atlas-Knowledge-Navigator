"use client";

import { useEffect, useRef } from "react";

export interface MousePositionRef {
  x: number;
  y: number;
  nx: number; // normalized -1 to 1
  ny: number; // normalized -1 to 1
  active: boolean;
}

/**
 * Ref-based pointer tracker so high-frequency mouse updates never trigger React re-renders.
 */
export function useMousePosition() {
  const posRef = useRef<MousePositionRef>({
    x: 0,
    y: 0,
    nx: 0,
    ny: 0,
    active: false,
  });

  useEffect(() => {
    const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFinePointer) return;

    const handleMove = (event: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      posRef.current.x = event.clientX;
      posRef.current.y = event.clientY;
      posRef.current.nx = (event.clientX / w) * 2 - 1;
      posRef.current.ny = -(event.clientY / h) * 2 + 1;
      posRef.current.active = true;
    };

    const handleLeave = () => {
      posRef.current.active = false;
      posRef.current.nx = 0;
      posRef.current.ny = 0;
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerleave", handleLeave, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerleave", handleLeave);
    };
  }, []);

  return posRef;
}
