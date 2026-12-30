import type { GraphEdge3D, GraphNode3D, GraphPayload } from "./graph-types";

export type NodeTier = "hub" | "primary" | "secondary" | "tertiary";

export interface DomainColor {
  name: string;
  hex: string;
  emissive: string;
  bg: string;
}

export interface GalaxyCluster {
  cluster: string;
  color: DomainColor;
  centroid: { x: number; y: number; z: number };
  radius: number;
  nodeIds: string[];
}

export interface ComputedGalaxyNode extends GraphNode3D {
  tier: NodeTier;
  domainColor: DomainColor;
  degree: number;
  galaxyPos: { x: number; y: number; z: number };
}

export interface ComputedGalaxy {
  nodes: ComputedGalaxyNode[];
  edges: GraphEdge3D[];
  clusters: GalaxyCluster[];
  hubId: string | null;
}

const DOMAIN_PALETTE: DomainColor[] = [
  { name: "Violet", hex: "#C4B5FD", emissive: "#8B5CF6", bg: "rgba(139,92,246,0.16)" },
  { name: "Cyan", hex: "#67E8F9", emissive: "#06B6D4", bg: "rgba(34,211,238,0.16)" },
  { name: "Cobalt", hex: "#93C5FD", emissive: "#3B82F6", bg: "rgba(59,130,246,0.16)" },
  { name: "Emerald", hex: "#6EE7B7", emissive: "#10B981", bg: "rgba(16,185,129,0.15)" },
  { name: "Magenta", hex: "#F9A8D4", emissive: "#EC4899", bg: "rgba(236,72,153,0.15)" },
  { name: "Amber", hex: "#FCD34D", emissive: "#F59E0B", bg: "rgba(245,158,11,0.15)" },
  { name: "Indigo", hex: "#A5B4FC", emissive: "#6366F1", bg: "rgba(99,102,241,0.16)" },
  { name: "Sky", hex: "#7DD3FC", emissive: "#0EA5E9", bg: "rgba(14,165,233,0.16)" },
];

function createSeededRng(seedStr: string) {
  let state = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    state ^= seedStr.charCodeAt(i);
    state = Math.imul(state, 16777619) >>> 0;
  }
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes a spacious, non-overlapping 3D hybrid layout combining:
 * - Central Hub anchored at origin (0, 0, 0)
 * - Spiral Neural Galaxy ring for Primary concepts
 * - Molecular shells around domain centroids for Secondary concepts
 * - Constellation starlet clusters for Tertiary supporting entities
 */
export function buildGalaxyLayout(graph: GraphPayload): ComputedGalaxy {
  const { nodes, edges } = graph;
  if (nodes.length === 0) {
    return { nodes: [], edges: [], clusters: [], hubId: null };
  }

  const degreeMap = new Map<string, number>();
  nodes.forEach((n) => degreeMap.set(n.id, 0));
  edges.forEach((e) => {
    if (degreeMap.has(e.source)) degreeMap.set(e.source, (degreeMap.get(e.source) ?? 0) + 1);
    if (degreeMap.has(e.target)) degreeMap.set(e.target, (degreeMap.get(e.target) ?? 0) + 1);
  });

  // Sort nodes by degree descending (breaking ties deterministically by id)
  const ranked = [...nodes].sort((a, b) => {
    const diff = (degreeMap.get(b.id) ?? 0) - (degreeMap.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    if (a.category === "core" && b.category !== "core") return -1;
    if (b.category === "core" && a.category !== "core") return 1;
    return a.id.localeCompare(b.id);
  });

  const hubId = ranked[0].id;
  const total = ranked.length;
  const primaryCutoff = Math.max(2, Math.min(Math.ceil(total * 0.28), 7));
  const secondaryCutoff = Math.max(primaryCutoff + 2, Math.ceil(total * 0.65));

  const tierMap = new Map<string, NodeTier>();
  ranked.forEach((n, idx) => {
    if (idx === 0) tierMap.set(n.id, "hub");
    else if (idx < primaryCutoff) tierMap.set(n.id, "primary");
    else if (idx < secondaryCutoff) tierMap.set(n.id, "secondary");
    else tierMap.set(n.id, "tertiary");
  });

  // Group non-hub nodes into deterministic knowledge domain clusters
  const uniqueClusters = Array.from(
    new Set(nodes.map((n) => (n.cluster || "General").trim()))
  ).sort((a, b) => a.localeCompare(b));

  const colorForCluster = new Map<string, DomainColor>();
  uniqueClusters.forEach((name, idx) => {
    colorForCluster.set(name, DOMAIN_PALETTE[idx % DOMAIN_PALETTE.length]);
  });

  // Arrange cluster islands cleanly along a tilted 3D spiral galaxy ring
  const clusterGroups = new Map<string, GraphNode3D[]>();
  nodes.forEach((n) => {
    const c = (n.cluster || "General").trim();
    const list = clusterGroups.get(c) ?? [];
    list.push(n);
    clusterGroups.set(c, list);
  });

  const clusterCount = Math.max(uniqueClusters.length, 1);
  const galaxyRadius = total > 20 ? 5.8 : 4.25;
  const clusterCentroids = new Map<string, { x: number; y: number; z: number }>();

  uniqueClusters.forEach((name, i) => {
    const angle = (i / clusterCount) * Math.PI * 2 + 0.35;
    const armOffset = total > 20 ? (i % 2 === 0 ? 1.0 : -0.65) : 0;
    const r = galaxyRadius + armOffset;
    const yWave = Math.sin(angle * 2) * (total > 20 ? 1.85 : 1.15);
    clusterCentroids.set(name, {
      x: Math.cos(angle) * r,
      y: yWave,
      z: Math.sin(angle) * r * 0.82,
    });
  });

  // Place each node clearly inside its tier + cluster shell (zero pile-ups)
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const computedNodes: ComputedGalaxyNode[] = [];
  const clusters: GalaxyCluster[] = [];

  uniqueClusters.forEach((clusterName) => {
    const members = (clusterGroups.get(clusterName) ?? []).sort(
      (a, b) => (degreeMap.get(b.id) ?? 0) - (degreeMap.get(a.id) ?? 0)
    );
    const color = colorForCluster.get(clusterName) ?? DOMAIN_PALETTE[0];
    const centroid = clusterCentroids.get(clusterName) ?? { x: 0, y: 0, z: 0 };
    const rand = createSeededRng(clusterName);

    let maxDist = 1.25;
    const memberIds: string[] = [];

    members.forEach((n, idx) => {
      const tier = tierMap.get(n.id) ?? "tertiary";
      const deg = degreeMap.get(n.id) ?? 0;
      memberIds.push(n.id);

      let gx = 0;
      let gy = 0;
      let gz = 0;

      if (n.id === hubId) {
        gx = 0;
        gy = 0;
        gz = 0;
      } else {
        const localCount = Math.max(members.length, 1);
        const frac = (idx + 0.5) / localCount;
        const ySphere = 1 - 2 * frac;
        const rPlane = Math.sqrt(Math.max(0, 1 - ySphere * ySphere));
        const theta = goldenAngle * idx + rand() * 0.45;

        const baseSpread =
          members.length === 1
            ? 0
            : tier === "primary"
              ? 0.95 + rand() * 0.35
              : tier === "secondary"
                ? 1.55 + Math.min(members.length, 10) * 0.12 + rand() * 0.35
                : 2.05 + Math.min(members.length, 10) * 0.16 + rand() * 0.4;

        gx = centroid.x + Math.cos(theta) * rPlane * baseSpread;
        gy = centroid.y + ySphere * baseSpread * 0.72;
        gz = centroid.z + Math.sin(theta) * rPlane * baseSpread;

        const distFromCentroid = Math.hypot(gx - centroid.x, gy - centroid.y, gz - centroid.z);
        if (distFromCentroid > maxDist) maxDist = distFromCentroid;
      }

      computedNodes.push({
        ...n,
        tier,
        domainColor: color,
        degree: deg,
        galaxyPos: {
          x: Number(gx.toFixed(3)),
          y: Number(gy.toFixed(3)),
          z: Number(gz.toFixed(3)),
        },
      });
    });

    // Compute true centroid over non-hub members for cluster nebula rendering
    const nonHubMembers = computedNodes.filter(
      (cn) => cn.cluster.trim() === clusterName && cn.id !== hubId
    );
    const nebulaCenter =
      nonHubMembers.length > 0
        ? {
            x: nonHubMembers.reduce((s, m) => s + m.galaxyPos.x, 0) / nonHubMembers.length,
            y: nonHubMembers.reduce((s, m) => s + m.galaxyPos.y, 0) / nonHubMembers.length,
            z: nonHubMembers.reduce((s, m) => s + m.galaxyPos.z, 0) / nonHubMembers.length,
          }
        : centroid;

    clusters.push({
      cluster: clusterName,
      color,
      centroid: nebulaCenter,
      radius: Math.max(1.5, Math.min(maxDist + 1.15, 3.8)),
      nodeIds: memberIds,
    });
  });

  // Sort nodes so rendering order stays stable
  computedNodes.sort((a, b) => a.id.localeCompare(b.id));
  return { nodes: computedNodes, edges, clusters, hubId };
}
