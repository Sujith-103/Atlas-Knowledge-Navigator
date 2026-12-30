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
    nodeCount: 240,
    ambientParticles: 1800,
    maxDistance: 1.55,
    maxConnectionsPerNode: 5,
    dpr: [1, 1.75],
  },
  tablet: {
    tier: "tablet",
    nodeCount: 150,
    ambientParticles: 950,
    maxDistance: 1.85,
    maxConnectionsPerNode: 4,
    dpr: [1, 1.5],
  },
  mobile: {
    tier: "mobile",
    nodeCount: 84,
    ambientParticles: 450,
    maxDistance: 2.25,
    maxConnectionsPerNode: 3,
    dpr: [1, 1.25],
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
