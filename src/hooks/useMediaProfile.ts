"use client";

import { useEffect, useState } from "react";

export type DeviceTier = "desktop" | "tablet" | "mobile";

export interface MediaProfile {
  tier: DeviceTier;
  nodeCount: number;
  ambientParticles: number;
  maxDistance: number;
  maxConnectionsPerNode: number;
  dpr: [number, number];
}

const PROFILES: Record<DeviceTier, MediaProfile> = {
  desktop: {
    tier: "desktop",
    nodeCount: 180,
    ambientParticles: 1100,
    maxDistance: 1.65,
    maxConnectionsPerNode: 4,
    dpr: [1, 1.5],
  },
  tablet: {
    tier: "tablet",
    nodeCount: 110,
    ambientParticles: 600,
    maxDistance: 1.95,
    maxConnectionsPerNode: 4,
    dpr: [1, 1.35],
  },
  mobile: {
    tier: "mobile",
    nodeCount: 64,
    ambientParticles: 300,
    maxDistance: 2.3,
    maxConnectionsPerNode: 3,
    dpr: [1, 1.15],
  },
};

export function useMediaProfile(): MediaProfile {
  const [tier, setTier] = useState<DeviceTier>("desktop");

  useEffect(() => {
    const updateTier = () => {
      const w = window.innerWidth;
      if (w < 768) setTier("mobile");
      else if (w < 1180) setTier("tablet");
      else setTier("desktop");
    };

    updateTier();
    window.addEventListener("resize", updateTier, { passive: true });
    return () => window.removeEventListener("resize", updateTier);
  }, []);

  return PROFILES[tier];
}
