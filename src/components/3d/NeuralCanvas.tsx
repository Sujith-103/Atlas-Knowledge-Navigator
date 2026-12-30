"use client";

import React, { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { NeuralNetwork } from "./NeuralNetwork";
import { FloatingParticles } from "./FloatingParticles";
import { useMediaProfile } from "@/hooks/useMediaProfile";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useMousePosition } from "@/hooks/useMousePosition";

interface NeuralCanvasProps {
  variant?: "hero" | "cta";
  className?: string;
}

export function NeuralCanvas({ variant = "hero", className }: NeuralCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const profile = useMediaProfile();
  const reducedMotion = useReducedMotion();
  const mouseRef = useMousePosition();

  useEffect(() => {
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setInView(entry ? entry.isIntersecting : true);
      },
      { rootMargin: "120px" }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        ref={containerRef}
        className={className}
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(circle at 68% 46%, rgba(139,92,246,0.24), rgba(59,130,246,0.12) 32%, rgba(34,211,238,0.06) 52%, transparent 72%)",
        }}
      />
    );
  }

  const isHero = variant === "hero";
  const nodeCount = isHero ? profile.nodeCount : Math.round(profile.nodeCount * 0.65);
  const ambientCount = isHero
    ? profile.ambientParticles
    : Math.round(profile.ambientParticles * 0.55);

  return (
    <div ref={containerRef} className={className} aria-hidden="true">
      <Canvas
        frameloop={inView && tabVisible ? (reducedMotion ? "demand" : "always") : "never"}
        dpr={profile.dpr}
        camera={{ position: [0, 0, isHero ? 10.2 : 10.8], fov: 46, near: 0.1, far: 60 }}
        gl={{
          antialias: profile.tier !== "mobile",
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.15,
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handleContextLost = (e: Event) => {
            e.preventDefault();
            setWebglFailed(true);
          };
          canvas.addEventListener("webglcontextlost", handleContextLost, false);
          cleanupRef.current = () => {
            canvas.removeEventListener("webglcontextlost", handleContextLost, false);
          };
        }}
      >
        <NeuralNetwork
          nodeCount={nodeCount}
          maxDistance={isHero ? profile.maxDistance : profile.maxDistance * 1.18}
          maxConnectionsPerNode={profile.maxConnectionsPerNode}
          variant={variant}
          opacity={isHero ? 1 : 0.76}
          reducedMotion={reducedMotion}
          mouseRef={mouseRef}
        />
        <FloatingParticles
          count={ambientCount}
          spread={isHero ? 19 : 16}
          reducedMotion={reducedMotion}
        />
      </Canvas>
    </div>
  );
}
