"use client";

import React, { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Line } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import {
  Search,
  RotateCcw,
  Maximize2,
  X,
  TrendingUp,
  Database,
  Layers,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { NodeLineGraph } from "./NodeLineGraph";
import {
  GRAPH_CATEGORY_COLORS,
  type GraphEdge3D,
  type GraphNode3D,
  type GraphPayload,
} from "@/lib/graph-types";
import {
  buildGalaxyLayout,
  type ComputedGalaxy,
  type ComputedGalaxyNode,
  type GalaxyCluster,
} from "@/lib/galaxy-layout";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useMousePosition } from "@/hooks/useMousePosition";
import { ATLAS_EASE } from "@/lib/animations";

interface KnowledgeGraph3DProps {
  graph: GraphPayload;
  focusNodeId?: string | null;
  onFocusHandled?: () => void;
  isolatedCluster?: string | null;
  collapsedClusters?: Set<string>;
  highlightedNodeIds?: Set<string> | null;
  highlightedEdgeIds?: Set<string> | null;
  selectedEdgeId?: string | null;
  onSelectEdge?: (edgeId: string) => void;
  onSelectNodeChange?: (nodeId: string | null) => void;
  hideInspector?: boolean;
  heightClassName?: string;
}

interface CurveInfo {
  edge: GraphEdge3D;
  curve: THREE.QuadraticBezierCurve3;
  points: [number, number, number][];
  colorHex: string;
}

const NODE_ALIASES_3D: Record<string, string[]> = {
  ai: ["ai", "artificial"],
  ml: ["ml", "machine"],
  dl: ["dl", "deep"],
  nn: ["nn", "neural", "nets"],
  nlp: ["nlp", "language"],
  cv: ["cv", "vision"],
  genai: ["genai", "gen ai", "generative"],
  llm: ["llm", "llms", "foundation", "qwen"],
  rag: ["rag", "retrieval", "augmented"],
  emb: ["embedding", "embeddings", "vector", "pgvector"],
  kg: ["kg", "knowledge graph", "graph"],
  trans: ["transformer", "attention"],
};

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildCurves(nodes: ComputedGalaxyNode[], edges: GraphEdge3D[]): CurveInfo[] {
  const byId = new Map<string, ComputedGalaxyNode>();
  nodes.forEach((n) => byId.set(n.id, n));

  const out: CurveInfo[] = [];
  edges.forEach((edge, idx) => {
    const a = byId.get(edge.source);
    const b = byId.get(edge.target);
    if (!a || !b) return;

    const start = new THREE.Vector3(a.galaxyPos.x, a.galaxyPos.y, a.galaxyPos.z);
    const end = new THREE.Vector3(b.galaxyPos.x, b.galaxyPos.y, b.galaxyPos.z);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dir = end.clone().sub(start);
    const perp = new THREE.Vector3(-dir.y, dir.x, dir.z * 0.45).normalize();
    if (perp.lengthSq() < 0.001) perp.set(0, 1, 0);
    const bend = (idx % 2 === 0 ? 1 : -1) * Math.min(dir.length() * 0.14, 0.78);
    mid.addScaledVector(perp, bend);

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const sampled = curve.getPoints(22).map((p) => [p.x, p.y, p.z] as [number, number, number]);
    const colorHex = a.tier === "hub" ? b.domainColor.hex : a.domainColor.hex;
    out.push({ edge, curve, points: sampled, colorHex });
  });

  return out;
}

function createLabelTexture(text: string, borderHex: string, isHighlighted: boolean): {
  texture: THREE.CanvasTexture;
  aspect: number;
} {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `600 28px "Space Grotesk", Inter, system-ui, sans-serif`;
  if (ctx) ctx.font = font;
  const textWidth = ctx ? Math.ceil(ctx.measureText(text).width) : text.length * 15;
  const padX = 22;
  const width = Math.max(textWidth + padX * 2, 108);
  const height = 50;
  canvas.width = width;
  canvas.height = height;

  if (ctx) {
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const r = 12;
    ctx.beginPath();
    ctx.moveTo(r, 1);
    ctx.lineTo(width - r, 1);
    ctx.quadraticCurveTo(width - 1, 1, width - 1, r);
    ctx.lineTo(width - 1, height - r);
    ctx.quadraticCurveTo(width - 1, height - 1, width - r, height - 1);
    ctx.lineTo(r, height - 1);
    ctx.quadraticCurveTo(1, height - 1, 1, height - r);
    ctx.lineTo(1, r);
    ctx.quadraticCurveTo(1, 1, r, 1);
    ctx.closePath();

    ctx.fillStyle = isHighlighted ? "rgba(5, 7, 17, 0.94)" : "rgba(7, 11, 24, 0.84)";
    ctx.fill();
    ctx.lineWidth = isHighlighted ? 2.4 : 1.4;
    ctx.strokeStyle = isHighlighted ? "#22D3EE" : borderHex;
    ctx.globalAlpha = isHighlighted ? 1 : 0.65;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = isHighlighted ? "#F8FAFC" : "#E2E8F0";
    ctx.fillText(text, width / 2, height / 2 + 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, aspect: width / height };
}

function createNebulaTexture(hex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `${hex}42`);
    grad.addColorStop(0.35, `${hex}1F`);
    grad.addColorStop(0.7, `${hex}08`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ── Layer 1: Neural Galaxy Spiral Dust Disk ── */
const GALAXY_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(-mvPos.z, 1.0);
    gl_PointSize = aSize * uPixelRatio * (110.0 / dist);
    vAlpha = smoothstep(32.0, 6.0, dist);
  }
`;

const GALAXY_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.3);
    gl_FragColor = vec4(vColor, glow * vAlpha * 0.42);
  }
`;

function GalaxyDustDisk({
  radius,
  reducedMotion,
}: {
  radius: number;
  reducedMotion: boolean;
}) {
  const ref = useRef<THREE.Points>(null);

  const { geo, mat } = useMemo(() => {
    const rand = createRng(9090);
    const count = 900;
    const arms = 3;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    const cInner = new THREE.Color("#C4B5FD");
    const cMid = new THREE.Color("#3B82F6");
    const cOuter = new THREE.Color("#22D3EE");
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = 0.8 + Math.pow(rand(), 0.78) * radius;
      const arm = i % arms;
      const spinAngle = r * 0.52;
      const armAngle = (arm / arms) * Math.PI * 2;
      const spread = (rand() - 0.5) * 0.58 * (0.45 + r / radius);

      positions[i * 3] = Math.cos(armAngle + spinAngle + spread) * r;
      positions[i * 3 + 1] = (rand() - 0.5) * 0.75 * (1 - r / (radius * 1.45));
      positions[i * 3 + 2] = Math.sin(armAngle + spinAngle + spread) * r;

      const t = Math.min(r / radius, 1);
      if (t < 0.5) tmp.copy(cInner).lerp(cMid, t * 2);
      else tmp.copy(cMid).lerp(cOuter, (t - 0.5) * 2);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;

      sizes[i] = 0.7 + rand() * 1.25;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: {
          value: Math.min(typeof window !== "undefined" ? window.devicePixelRatio : 1, 2),
        },
      },
      vertexShader: GALAXY_VERT,
      fragmentShader: GALAXY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { geo: geometry, mat: material };
  }, [radius]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  useFrame((_, delta) => {
    if (!ref.current || reducedMotion) return;
    ref.current.rotation.y += Math.min(delta, 0.05) * 0.032;
  });

  return <points ref={ref} geometry={geo} material={mat} rotation={[0.16, 0, -0.06]} />;
}

/* ── Layer 3: Constellation Domain Nebula Cloud ── */
const ClusterNebula = React.memo(function ClusterNebula({
  cluster,
  dimmed,
}: {
  cluster: GalaxyCluster;
  dimmed: boolean;
}) {
  const tex = useMemo(() => createNebulaTexture(cluster.color.emissive), [cluster.color.emissive]);
  useEffect(() => () => tex.dispose(), [tex]);

  const size = cluster.radius * 2.15;
  return (
    <sprite
      position={[cluster.centroid.x, cluster.centroid.y, cluster.centroid.z]}
      scale={[size, size, 1]}
      renderOrder={-1}
    >
      <spriteMaterial
        map={tex}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        opacity={dimmed ? 0.16 : 0.72}
      />
    </sprite>
  );
});

/* ── Multi-Stream Information-Flow Particles Along Edges ── */
const PULSE_VERT = /* glsl */ `
  attribute vec3 aColor;
  uniform float uPixelRatio;
  uniform float uSize;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(-mvPos.z, 1.0);
    gl_PointSize = uSize * uPixelRatio * (165.0 / dist);
  }
`;

const PULSE_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = smoothstep(0.22, 0.0, d);
    float halo = pow(1.0 - d * 2.0, 2.2);
    vec3 col = mix(vColor, vec3(1.0), core * 0.78);
    gl_FragColor = vec4(col, (core + halo * 0.85) * uOpacity);
  }
`;

function EdgeFlowParticles({
  curves,
  activeEdgeIds,
  hasSelection,
  reducedMotion,
}: {
  curves: CurveInfo[];
  activeEdgeIds: Set<string>;
  hasSelection: boolean;
  reducedMotion: boolean;
}) {
  const streams = useMemo(() => {
    const selected = hasSelection
      ? curves.filter((c) => activeEdgeIds.has(c.edge.id))
      : curves.slice(0, Math.min(curves.length, 28));
    // 2 staggered particles per active semantic edge for continuous info-flow feel
    const expanded: Array<{ curve: THREE.QuadraticBezierCurve3; phase: number; speed: number; color: string }> = [];
    selected.forEach((item, i) => {
      const spd = 0.24 + (i % 5) * 0.045;
      expanded.push({ curve: item.curve, phase: (i * 0.19) % 1, speed: spd, color: item.colorHex });
      expanded.push({ curve: item.curve, phase: (i * 0.19 + 0.5) % 1, speed: spd, color: "#67E8F9" });
    });
    return expanded;
  }, [curves, activeEdgeIds, hasSelection]);

  const count = streams.length;
  const pointsRef = useRef<THREE.Points>(null);

  const { geo, mat } = useMemo(() => {
    const positions = new Float32Array(Math.max(count, 1) * 3);
    const colors = new Float32Array(Math.max(count, 1) * 3);
    const tmpColor = new THREE.Color();
    streams.forEach((s, i) => {
      tmpColor.set(hasSelection ? "#67E8F9" : s.color);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    });

    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", posAttr);
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: hasSelection ? 0.96 : 0.72 },
        uSize: { value: hasSelection ? 1.15 : 0.85 },
        uPixelRatio: {
          value: Math.min(typeof window !== "undefined" ? window.devicePixelRatio : 1, 2),
        },
      },
      vertexShader: PULSE_VERT,
      fragmentShader: PULSE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return { geo: geometry, mat: material };
  }, [count, streams, hasSelection]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  const tempVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const pts = pointsRef.current;
    if (!pts || count === 0 || reducedMotion) return;
    const attr = pts.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const s = streams[i];
      const u = (t * s.speed + s.phase) % 1;
      s.curve.getPointAt(u, tempVec);
      arr[i * 3] = tempVec.x;
      arr[i * 3 + 1] = tempVec.y;
      arr[i * 3 + 2] = tempVec.z;
    }
    attr.needsUpdate = true;
  });

  if (count === 0) return null;
  return <points ref={pointsRef} geometry={geo} material={mat} />;
}

/* ── Hybrid Tiered Node: Galactic Hub / Molecular Node / Constellation Starlet ── */
function buildHubFilaments(radius: number): THREE.TubeGeometry[] {
  const rand = createRng(4441);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const tubes: THREE.TubeGeometry[] = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const y = 1 - 2 * t;
    const rP = Math.sqrt(Math.max(0, 1 - y * y));
    const th = golden * i;
    const dir = new THREE.Vector3(Math.cos(th) * rP, y, Math.sin(th) * rP).normalize();
    const perp = new THREE.Vector3(-dir.y, dir.x, 0.2).normalize();
    const p0 = dir.clone().multiplyScalar(radius * 0.45);
    const p1 = dir.clone().multiplyScalar(radius * 1.1).addScaledVector(perp, (rand() - 0.5) * 0.25);
    const p2 = dir.clone().multiplyScalar(radius * 1.75).addScaledVector(perp, (rand() - 0.5) * 0.35);
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, p1, p2]), 10, 0.022, 5, false));
  }
  return tubes;
}

interface HybridNodeProps {
  node: ComputedGalaxyNode;
  isSelected: boolean;
  isNeighbor: boolean;
  isHovered: boolean;
  isDimmed: boolean;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onHoverChange: (id: string | null) => void;
}

const HybridGalaxyNode = React.memo(function HybridGalaxyNode({
  node,
  isSelected,
  isNeighbor,
  isHovered,
  isDimmed,
  reducedMotion,
  onSelect,
  onHoverChange,
}: HybridNodeProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ring3Ref = useRef<THREE.Mesh>(null);
  const electronRef = useRef<THREE.Group>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const scaleTarget = useMemo(() => new THREE.Vector3(1, 1, 1), []);

  const isHub = node.tier === "hub";
  const isPrimary = node.tier === "primary";
  const isSecondary = node.tier === "secondary";

  const radius = isHub ? 0.58 : isPrimary ? 0.34 : isSecondary ? 0.23 : 0.14;
  const colorHex = isSelected ? "#22D3EE" : node.domainColor.hex;
  const emissiveHex = isSelected ? "#0891B2" : node.domainColor.emissive;

  const filaments = useMemo(() => (isHub ? buildHubFilaments(radius) : []), [isHub, radius]);
  useEffect(() => () => filaments.forEach((f) => f.dispose()), [filaments]);

  const phaseOffset = useMemo(() => {
    let h = 0;
    for (let i = 0; i < node.id.length; i++) h = (h * 31 + node.id.charCodeAt(i)) % 628;
    return h / 100;
  }, [node.id]);

  const showLabel = isSelected || isHovered || isNeighbor || (!isDimmed && (isHub || isPrimary));
  const isHighlightedLabel = isSelected || isHovered;
  const labelData = useMemo(
    () => createLabelTexture(node.label, node.domainColor.hex, isHighlightedLabel),
    [node.label, node.domainColor.hex, isHighlightedLabel]
  );
  useEffect(() => () => labelData.texture.dispose(), [labelData]);

  useFrame((state, delta) => {
    if (!groupRef.current || reducedMotion) return;
    const t = state.clock.elapsedTime + phaseOffset;
    const dt = Math.min(delta, 0.05);
    const s = isSelected ? 1.24 : isHovered ? 1.18 : isNeighbor ? 1.08 : 1;
    scaleTarget.set(s, s, s);
    groupRef.current.scale.lerp(scaleTarget, 0.14);

    if (coreRef.current && (isHub || isSelected)) {
      const pulse = 1 + Math.sin(t * 2.4) * 0.05;
      coreRef.current.scale.setScalar(pulse);
    }
    if (ring1Ref.current) ring1Ref.current.rotation.z += dt * (isSelected ? 1.15 : 0.55);
    if (ring2Ref.current) ring2Ref.current.rotation.z -= dt * (isSelected ? 0.85 : 0.4);
    if (ring3Ref.current) ring3Ref.current.rotation.y += dt * 0.35;
    if (electronRef.current) electronRef.current.rotation.y = t * (isSelected ? 2.1 : 1.15);
  });

  const labelHeight = isHub ? 0.4 : isSelected ? 0.39 : 0.32;
  const labelWidth = labelHeight * labelData.aspect;
  const labelY = isHub ? -1.18 : isPrimary ? -0.78 : isSecondary ? -0.56 : -0.44;
  const emissiveIntensity = isSelected ? 0.85 : isHovered ? 0.68 : isNeighbor ? 0.5 : isDimmed ? 0.08 : 0.36;

  return (
    <group position={[node.galaxyPos.x, node.galaxyPos.y, node.galaxyPos.z]}>
      <group ref={groupRef}>
        {/* Effortless click/hover hit target */}
        <mesh
          onClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            onSelect(node.id);
          }}
          onPointerOver={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            onHoverChange(node.id);
            document.body.style.cursor = "pointer";
          }}
          onPointerOut={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            onHoverChange(null);
            document.body.style.cursor = "";
          }}
        >
          <sphereGeometry args={[Math.max(radius * 1.9, 0.44), 14, 14]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Bright inner nucleus */}
        <mesh>
          <sphereGeometry args={[radius * 0.46, 16, 16]} />
          <meshBasicMaterial
            color={isSelected ? "#FFFFFF" : "#F8FAFC"}
            transparent
            opacity={isDimmed ? 0.16 : 0.96}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Primary node body: singularity core (hub) / molecular orb (primary & secondary) / star crystal (tertiary) */}
        <mesh ref={coreRef}>
          {isHub || isPrimary || isSecondary ? (
            <sphereGeometry args={[radius, 18, 18]} />
          ) : (
            <octahedronGeometry args={[radius * 1.2, 0]} />
          )}
          <meshStandardMaterial
            color={colorHex}
            emissive={emissiveHex}
            emissiveIntensity={emissiveIntensity}
            roughness={0.24}
            metalness={0.42}
            transparent
            opacity={isDimmed ? 0.2 : 0.92}
          />
        </mesh>

        {/* Soft halo glow */}
        <mesh>
          <sphereGeometry args={[radius * (isHub ? 1.75 : 1.55), 14, 14]} />
          <meshBasicMaterial
            color={emissiveHex}
            transparent
            opacity={isSelected ? 0.26 : isHub ? 0.2 : isDimmed ? 0.02 : 0.12}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Neural filaments on Central Galactic Hub */}
        {isHub &&
          filaments.map((tube, idx) => (
            <mesh key={idx} geometry={tube}>
              <meshBasicMaterial
                color={isSelected ? "#67E8F9" : node.domainColor.hex}
                transparent
                opacity={isDimmed ? 0.08 : 0.52}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          ))}

        {/* Molecular electron orbital rings */}
        {(isHub || isPrimary || isSecondary || isSelected || isHovered) && (
          <mesh ref={ring1Ref} rotation={[Math.PI * 0.44, 0.24, 0]}>
            <torusGeometry args={[radius * 1.78, isHub ? 0.02 : 0.013, 6, 36]} />
            <meshBasicMaterial
              color={isSelected ? "#22D3EE" : colorHex}
              transparent
              opacity={isSelected ? 0.92 : isHub ? 0.72 : isDimmed ? 0.05 : 0.44}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        )}

        {(isHub || isPrimary || isSelected) && (
          <mesh ref={ring2Ref} rotation={[Math.PI * 0.2, -0.62, 0.4]}>
            <torusGeometry args={[radius * 2.15, isHub ? 0.015 : 0.01, 6, 36]} />
            <meshBasicMaterial
              color={isSelected ? "#A78BFA" : "#22D3EE"}
              transparent
              opacity={isSelected ? 0.8 : isHub ? 0.52 : isDimmed ? 0.04 : 0.34}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        )}

        {isHub && (
          <mesh ref={ring3Ref} rotation={[Math.PI * 0.52, 0.15, -0.2]}>
            <torusGeometry args={[radius * 2.58, 0.012, 6, 44]} />
            <meshBasicMaterial
              color="#A78BFA"
              transparent
              opacity={isDimmed ? 0.04 : 0.36}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        )}

        {/* Orbiting electron bead on Hub & Primary molecular nodes */}
        {(isHub || isPrimary || isSelected) && !isDimmed && (
          <group ref={electronRef} rotation={[0.32, 0, 0.25]}>
            <mesh position={[radius * 1.78, 0, 0]}>
              <sphereGeometry args={[isHub ? 0.07 : 0.046, 12, 12]} />
              <meshBasicMaterial color={isSelected ? "#FFFFFF" : colorHex} />
            </mesh>
            {isHub && (
              <mesh position={[-radius * 2.15, 0, 0]}>
                <sphereGeometry args={[0.055, 10, 10]} />
                <meshBasicMaterial color="#22D3EE" />
              </mesh>
            )}
          </group>
        )}
      </group>

      {/* Crisp native WebGL Sprite label */}
      <sprite
        position={[0, labelY, 0]}
        scale={[labelWidth, labelHeight, 1]}
        visible={showLabel}
        renderOrder={10}
      >
        <spriteMaterial
          map={labelData.texture}
          transparent
          depthTest={false}
          depthWrite={false}
          opacity={showLabel ? 1 : 0}
        />
      </sprite>
    </group>
  );
});

/* ── Smooth Camera Controller ── */
function CameraController({
  targetNode,
  resetSignal,
  defaultZ,
  mouseRef,
  reducedMotion,
}: {
  targetNode: ComputedGalaxyNode | null;
  resetSignal: number;
  defaultZ: number;
  mouseRef: React.MutableRefObject<{ nx: number; ny: number }>;
  reducedMotion: boolean;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const goalPos = useRef<THREE.Vector3 | null>(null);
  const goalTarget = useRef<THREE.Vector3 | null>(null);
  const isUserInteracting = useRef(false);
  const parallax = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!targetNode) return;
    const target = new THREE.Vector3(
      targetNode.galaxyPos.x,
      targetNode.galaxyPos.y,
      targetNode.galaxyPos.z
    );
    const currentDir = camera.position
      .clone()
      .sub(controlsRef.current?.target ?? new THREE.Vector3())
      .normalize();
    if (currentDir.lengthSq() < 0.01) currentDir.set(0, 0.25, 1).normalize();
    const distance = targetNode.tier === "hub" ? defaultZ * 0.72 : 6.4;
    goalTarget.current = target;
    goalPos.current = target.clone().addScaledVector(currentDir, distance);
    isUserInteracting.current = false;
  }, [targetNode, camera, defaultZ]);

  useEffect(() => {
    if (resetSignal === 0) return;
    goalTarget.current = new THREE.Vector3(0, 0, 0);
    goalPos.current = new THREE.Vector3(0, 2.2, defaultZ);
    isUserInteracting.current = false;
  }, [resetSignal, defaultZ]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);

    if (goalPos.current && goalTarget.current && !isUserInteracting.current) {
      const alpha = reducedMotion ? 1 : Math.min(dt * 4.5, 1);
      controls.object.position.lerp(goalPos.current, alpha);
      controls.target.lerp(goalTarget.current, alpha);
      controls.update();

      if (
        controls.object.position.distanceTo(goalPos.current) < 0.04 &&
        controls.target.distanceTo(goalTarget.current) < 0.04
      ) {
        goalPos.current = null;
        goalTarget.current = null;
      }
      return;
    }

    if (!reducedMotion && !isUserInteracting.current) {
      const tx = mouseRef.current.nx * 0.24;
      const ty = mouseRef.current.ny * 0.16;
      const dx = tx - parallax.current.x;
      const dy = ty - parallax.current.y;
      parallax.current.x += dx * 0.04;
      parallax.current.y += dy * 0.04;
      controls.target.x += dx * 0.008;
      controls.target.y += dy * 0.008;
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.68}
      zoomSpeed={0.85}
      minDistance={3.4}
      maxDistance={34}
      onStart={() => {
        isUserInteracting.current = true;
        goalPos.current = null;
        goalTarget.current = null;
      }}
      onEnd={() => {
        isUserInteracting.current = false;
      }}
    />
  );
}

/* ── Full Scene ── */
function GalaxyScene3D({
  galaxy,
  selectedId,
  hoveredId,
  resetSignal,
  defaultZ,
  mouseRef,
  reducedMotion,
  isolatedCluster,
  collapsedClusters,
  highlightedNodeIds,
  highlightedEdgeIds,
  selectedEdgeId,
  onSelectNode,
  onHoverNode,
  onSelectEdge,
}: {
  galaxy: ComputedGalaxy;
  selectedId: string | null;
  hoveredId: string | null;
  resetSignal: number;
  defaultZ: number;
  mouseRef: React.MutableRefObject<{ nx: number; ny: number }>;
  reducedMotion: boolean;
  isolatedCluster?: string | null;
  collapsedClusters?: Set<string>;
  highlightedNodeIds?: Set<string> | null;
  highlightedEdgeIds?: Set<string> | null;
  selectedEdgeId?: string | null;
  onSelectNode: (id: string | null) => void;
  onHoverNode: (id: string | null) => void;
  onSelectEdge?: (edgeId: string) => void;
}) {
  const visibleNodes = useMemo(() => {
    return galaxy.nodes.filter((n) => {
      const cl = n.cluster.trim();
      if (isolatedCluster && cl !== isolatedCluster) return false;
      if (collapsedClusters && collapsedClusters.has(cl)) return false;
      return true;
    });
  }, [galaxy.nodes, isolatedCluster, collapsedClusters]);

  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      galaxy.edges.filter(
        (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
      ),
    [galaxy.edges, visibleNodeIds]
  );

  const curves = useMemo(
    () => buildCurves(visibleNodes, visibleEdges),
    [visibleNodes, visibleEdges]
  );

  const { neighborIds, activeEdgeIds } = useMemo(() => {
    const nSet = new Set<string>();
    const eSet = new Set<string>();
    const active = selectedId ?? hoveredId;
    if (highlightedNodeIds && highlightedNodeIds.size > 0) {
      highlightedNodeIds.forEach((id) => nSet.add(id));
    }
    if (highlightedEdgeIds && highlightedEdgeIds.size > 0) {
      highlightedEdgeIds.forEach((id) => eSet.add(id));
    }
    if (selectedEdgeId) {
      eSet.add(selectedEdgeId);
      const selEdge = visibleEdges.find((e) => e.id === selectedEdgeId);
      if (selEdge) {
        nSet.add(selEdge.source);
        nSet.add(selEdge.target);
      }
    }
    if (!active) return { neighborIds: nSet, activeEdgeIds: eSet };
    visibleEdges.forEach((e) => {
      if (e.source === active) {
        nSet.add(e.target);
        eSet.add(e.id);
      } else if (e.target === active) {
        nSet.add(e.source);
        eSet.add(e.id);
      }
    });
    return { neighborIds: nSet, activeEdgeIds: eSet };
  }, [visibleEdges, selectedId, hoveredId, highlightedNodeIds, highlightedEdgeIds, selectedEdgeId]);

  const hasHighlight = Boolean(
    selectedId ||
      selectedEdgeId ||
      (highlightedNodeIds && highlightedNodeIds.size > 0)
  );
  const selectedCluster = selectedId
    ? galaxy.nodes.find((n) => n.id === selectedId)?.cluster.trim() ?? null
    : isolatedCluster ?? null;
  const targetNode = selectedId
    ? galaxy.nodes.find((n) => n.id === selectedId) ?? null
    : null;

  return (
    <>
      <ambientLight intensity={0.3} />
      <directionalLight position={[10, 14, 10]} intensity={2.2} color="#FFFFFF" />
      <pointLight position={[-12, -8, 8]} intensity={1.5} color="#22D3EE" />
      <pointLight position={[8, -8, -10]} intensity={1.4} color="#8B5CF6" />

      {/* Layer 1: Swirling Neural Galaxy Dust Disk */}
      <GalaxyDustDisk
        radius={visibleNodes.length > 20 ? 10.5 : 7.8}
        reducedMotion={reducedMotion}
      />

      {/* Layer 3: Constellation Cluster Domain Nebulae */}
      {galaxy.clusters.map((cluster) => {
        if (isolatedCluster && cluster.cluster !== isolatedCluster) return null;
        if (collapsedClusters && collapsedClusters.has(cluster.cluster)) return null;
        return (
          <ClusterNebula
            key={cluster.cluster}
            cluster={cluster}
            dimmed={hasHighlight && selectedCluster !== cluster.cluster}
          />
        );
      })}

      {/* Background deselect catcher */}
      <mesh position={[0, 0, -24]} scale={[80, 80, 1]} onClick={() => onSelectNode(null)}>
        <planeGeometry />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Semantic Relationship Bond Curves (clickable for v2 provenance inspection) */}
      {curves.map(({ edge, curve, points, colorHex }) => {
        const isActive = activeEdgeIds.has(edge.id);
        const isDimmed = hasHighlight && !isActive;
        const isEdgeSelected = selectedEdgeId === edge.id;
        const mid = onSelectEdge ? curve.getPoint(0.5) : null;
        return (
          <group key={edge.id}>
            <Line
              points={points}
              color={isEdgeSelected ? "#FDE047" : isActive ? "#22D3EE" : colorHex}
              lineWidth={isEdgeSelected ? 3.2 : isActive ? 2.3 : 1.05}
              transparent
              opacity={isEdgeSelected ? 1 : isActive ? 0.92 : isDimmed ? 0.08 : 0.34}
              onClick={
                onSelectEdge
                  ? (e) => {
                      e.stopPropagation();
                      onSelectEdge(edge.id);
                    }
                  : undefined
              }
            />
            {mid && onSelectEdge && (
              <mesh
                position={[mid.x, mid.y, mid.z]}
                onClick={(e: ThreeEvent<MouseEvent>) => {
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                }}
                onPointerOver={() => {
                  document.body.style.cursor = "pointer";
                }}
                onPointerOut={() => {
                  document.body.style.cursor = "";
                }}
              >
                <sphereGeometry args={[0.16, 8, 8]} />
                <meshBasicMaterial
                  color={isEdgeSelected ? "#FDE047" : isActive ? "#22D3EE" : colorHex}
                  transparent
                  opacity={isEdgeSelected ? 0.95 : isActive ? 0.65 : 0.0}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Multi-stream Animated Information-Flow Particles */}
      <EdgeFlowParticles
        curves={curves}
        activeEdgeIds={activeEdgeIds}
        hasSelection={hasHighlight}
        reducedMotion={reducedMotion}
      />

      {/* Hybrid Galaxy / Molecular / Constellation Nodes */}
      {visibleNodes.map((node) => {
        const isSelected = selectedId === node.id;
        const isNeighbor = neighborIds.has(node.id);
        const isHovered = hoveredId === node.id;
        const isDimmed = hasHighlight && !isSelected && !isNeighbor;
        return (
          <HybridGalaxyNode
            key={node.id}
            node={node}
            isSelected={isSelected}
            isNeighbor={isNeighbor}
            isHovered={isHovered}
            isDimmed={isDimmed}
            reducedMotion={reducedMotion}
            onSelect={(id) => onSelectNode(id)}
            onHoverChange={onHoverNode}
          />
        );
      })}

      <CameraController
        targetNode={targetNode}
        resetSignal={resetSignal}
        defaultZ={defaultZ}
        mouseRef={mouseRef}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

/* ── Main Exported Component ── */
export function KnowledgeGraph3D({
  graph,
  focusNodeId,
  onFocusHandled,
  isolatedCluster,
  collapsedClusters,
  highlightedNodeIds,
  highlightedEdgeIds,
  selectedEdgeId,
  onSelectEdge,
  onSelectNodeChange,
  hideInspector = false,
  heightClassName,
}: KnowledgeGraph3DProps) {
  const galaxy = useMemo(() => buildGalaxyLayout(graph), [graph]);
  const [rawSelectedId, setRawSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [resetSignal, setResetSignal] = useState(0);
  const [webglFailed, setWebglFailed] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const reducedMotion = useReducedMotion();
  const mouseRef = useMousePosition();

  const defaultZ = galaxy.nodes.length > 20 ? 18.8 : 14.8;

  const selectedId =
    focusNodeId && galaxy.nodes.some((n) => n.id === focusNodeId)
      ? focusNodeId
      : rawSelectedId && galaxy.nodes.some((n) => n.id === rawSelectedId)
        ? rawSelectedId
        : null;

  const setSelectedId = useCallback(
    (id: string | null) => {
      setRawSelectedId(id);
      onSelectNodeChange?.(id);
      if (focusNodeId) onFocusHandled?.();
    },
    [focusNodeId, onFocusHandled, onSelectNodeChange]
  );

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
      { rootMargin: "140px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      document.body.style.cursor = "";
    };
  }, []);

  const selectedNode = selectedId
    ? galaxy.nodes.find((n) => n.id === selectedId) ?? null
    : null;

  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? galaxy.nodes
        .filter((n) => {
          const aliases = NODE_ALIASES_3D[n.id] ?? [];
          return (
            n.id.toLowerCase().includes(normalizedQuery) ||
            n.label.toLowerCase().includes(normalizedQuery) ||
            n.cluster.toLowerCase().includes(normalizedQuery) ||
            n.category.toLowerCase().includes(normalizedQuery) ||
            aliases.some((alias) => alias.includes(normalizedQuery))
          );
        })
        .slice(0, 6)
    : [];

  const handleReset = useCallback(() => {
    setQuery("");
    setSelectedId(null);
    setResetSignal((s) => s + 1);
  }, [setSelectedId]);

  const handleFitHub = useCallback(() => {
    if (galaxy.hubId) setSelectedId(galaxy.hubId);
    else setResetSignal((s) => s + 1);
  }, [galaxy.hubId, setSelectedId]);

  // Feed galaxy coordinates into line graph inspector too
  const inspectorNodes: GraphNode3D[] = useMemo(
    () => galaxy.nodes.map((n) => ({ ...n, position: n.galaxyPos })),
    [galaxy.nodes]
  );

  return (
    <div
      ref={containerRef}
      className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#070B18]/86 shadow-[0_32px_90px_-30px_rgba(0,0,0,0.88),0_0_0_1px_rgba(139,92,246,0.09)] backdrop-blur-2xl"
    >
      {/* Toolbar */}
      <div className="relative z-40 flex flex-col gap-3 border-b border-white/[0.08] bg-[#080C18]/88 px-4 py-3.5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches.length > 0) {
                  e.preventDefault();
                  setSelectedId(matches[0].id);
                  setQuery("");
                } else if (e.key === "Escape") {
                  setQuery("");
                }
              }}
              placeholder="Search galaxy nodes..."
              aria-label="Search 3D knowledge graph nodes"
              className="h-9 w-full rounded-full border border-white/[0.09] bg-white/[0.035] pl-9 pr-8 text-xs text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-[#22D3EE]/50 focus:bg-white/[0.06] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#64748B] hover:text-[#F8FAFC]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            <AnimatePresence>
              {matches.length > 0 && (
                <motion.ul
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.16 }}
                  role="listbox"
                  aria-label="3D node suggestions"
                  className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B1021]/95 p-1.5 shadow-2xl backdrop-blur-2xl"
                >
                  {matches.map((node) => (
                    <li key={node.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(node.id);
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-[#E2E8F0] transition-colors hover:bg-white/[0.06]"
                      >
                        <span className="truncate font-medium">{node.label}</span>
                        <span
                          className="ml-2 shrink-0 rounded-full px-2 py-0.5 font-mono text-[9px] uppercase"
                          style={{
                            color: node.domainColor.hex,
                            backgroundColor: node.domainColor.bg,
                          }}
                        >
                          {node.tier}
                        </span>
                      </button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-medium tracking-[0.14em] uppercase ${
              graph.source === "live"
                ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                : "border-amber-400/30 bg-amber-500/10 text-amber-200"
            }`}
          >
            {graph.source === "live" ? (
              <>
                <Database className="h-3 w-3" />
                Live Extracted Knowledge
              </>
            ) : (
              <>
                <Layers className="h-3 w-3" />
                Demo Dataset
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleFitHub}
            aria-label="Focus primary hub"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/40 hover:text-[#22D3EE]"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Focus Hub</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset 3D camera"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/40 hover:text-[#22D3EE]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset View</span>
          </button>
        </div>
      </div>

      <div className="sr-only" aria-live="polite">
        {selectedNode ? `Selected node: ${selectedNode.label}` : "No node selected"}
      </div>

      <div
        className={`relative z-10 grid grid-cols-1 ${
          heightClassName ?? "lg:h-[620px]"
        } ${hideInspector ? "" : "lg:grid-cols-[1fr_348px]"}`}
      >
        {/* Interactive Three.js Neural Galaxy + Molecular + Constellation Canvas */}
        <div
          className="relative h-[470px] w-full overflow-hidden sm:h-[540px] lg:h-full"
          data-cursor="graph"
          data-cursor-text="ORBIT"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.14),rgba(59,130,246,0.06)_40%,transparent_76%)]"
          />

          {webglFailed ? (
            <div className="flex h-full w-full items-center justify-center p-6 text-center text-sm text-[#94A3B8]">
              WebGL context lost. Switch to the 2D Cytoscape view or reload the page.
            </div>
          ) : (
            <Canvas
              frameloop={inView && tabVisible ? (reducedMotion ? "demand" : "always") : "never"}
              dpr={[1, 1.5]}
              camera={{ position: [0, 2.2, defaultZ], fov: 46, near: 0.1, far: 150 }}
              gl={{
                antialias: true,
                alpha: true,
                powerPreference: "high-performance",
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.14,
              }}
              onCreated={({ gl }) => {
                const canvas = gl.domElement;
                const onLost = (e: Event) => {
                  e.preventDefault();
                  setWebglFailed(true);
                };
                canvas.addEventListener("webglcontextlost", onLost, false);
                cleanupRef.current = () => {
                  canvas.removeEventListener("webglcontextlost", onLost, false);
                };
              }}
            >
              <GalaxyScene3D
                galaxy={galaxy}
                selectedId={selectedId}
                hoveredId={hoveredId}
                resetSignal={resetSignal}
                defaultZ={defaultZ}
                mouseRef={mouseRef}
                reducedMotion={reducedMotion}
                isolatedCluster={isolatedCluster}
                collapsedClusters={collapsedClusters}
                highlightedNodeIds={highlightedNodeIds}
                highlightedEdgeIds={highlightedEdgeIds}
                selectedEdgeId={selectedEdgeId}
                onSelectNode={(id) => setSelectedId(id)}
                onHoverNode={setHoveredId}
                onSelectEdge={onSelectEdge}
              />
            </Canvas>
          )}

          {/* Bottom Tier Legend + Stats */}
          <div className="pointer-events-none absolute bottom-3.5 left-3.5 right-3.5 z-20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 rounded-full border border-white/[0.08] bg-[#070B18]/86 px-3.5 py-1.5 backdrop-blur-md">
              {[
                { label: "Hub", size: "h-2.5 w-2.5", color: "#C4B5FD" },
                { label: "Primary", size: "h-2 w-2", color: "#22D3EE" },
                { label: "Secondary", size: "h-1.5 w-1.5", color: "#60A5FA" },
                { label: "Tertiary", size: "h-1.5 w-1.5 rotate-45 rounded-none", color: "#F9A8D4" },
              ].map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5 text-[10px] text-[#94A3B8]">
                  <span
                    className={`rounded-full ${item.size}`}
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
              ))}
              <span className="hidden font-mono text-[10px] text-[#64748B] sm:inline">
                • {galaxy.clusters.length} domains
              </span>
            </div>
            <span className="hidden rounded-full border border-white/[0.07] bg-[#070B18]/82 px-3 py-1 font-mono text-[10px] text-[#64748B] backdrop-blur-md sm:inline-block">
              {galaxy.nodes.length} nodes • {galaxy.edges.length} edges
            </span>
          </div>
        </div>

        {/* Right Panel: Interactive Node Line Graph */}
        {!hideInspector && (
        <aside className="flex h-full min-h-0 flex-col border-t border-white/[0.08] bg-[#080C18]/78 backdrop-blur-xl lg:overflow-hidden lg:border-l lg:border-t-0">
          <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-[#94A3B8] uppercase">
              <TrendingUp className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>Node Line Graph</span>
            </div>
            {selectedNode && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Clear selected node"
                className="rounded-full p-1 text-[#64748B] transition-colors hover:bg-white/[0.06] hover:text-[#F8FAFC]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto p-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedNode?.id ?? "overview"}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: ATLAS_EASE }}
                className="flex flex-col gap-4"
              >
                {selectedNode ? (
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.12em]"
                          style={{
                            color: selectedNode.domainColor.hex,
                            backgroundColor: selectedNode.domainColor.bg,
                            borderColor: `${selectedNode.domainColor.hex}66`,
                          }}
                        >
                          {selectedNode.tier}
                        </span>
                        <span
                          className="font-mono text-[9.5px] text-[#94A3B8]"
                          title={selectedNode.cluster}
                        >
                          {selectedNode.cluster}
                        </span>
                      </div>
                      <span className="font-mono text-[9.5px] text-[#64748B]">
                        {(GRAPH_CATEGORY_COLORS[selectedNode.category] ?? GRAPH_CATEGORY_COLORS.concept).label}
                      </span>
                    </div>
                    <h3 className="font-display mt-2 text-lg font-semibold leading-tight tracking-[-0.02em] text-[#F8FAFC]">
                      {selectedNode.label}
                    </h3>
                    <p className="mt-1 font-mono text-[9.5px] text-[#64748B]">
                      XYZ ({selectedNode.galaxyPos.x.toFixed(2)}, {selectedNode.galaxyPos.y.toFixed(2)},{" "}
                      {selectedNode.galaxyPos.z.toFixed(2)})
                    </p>
                    {selectedNode.sourceDocuments && selectedNode.sourceDocuments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {selectedNode.sourceDocuments.map((doc) => (
                          <span
                            key={doc}
                            className="max-w-full truncate rounded-md border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-200"
                          >
                            {doc}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
                    <p className="font-display text-sm font-semibold text-[#F8FAFC]">
                      Neural Galaxy Overview
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      {galaxy.clusters.length} domain clusters • Click any hub, molecule, or starlet to trace its connections.
                    </p>
                  </div>
                )}

                <NodeLineGraph
                  graphNodes={inspectorNodes}
                  graphEdges={galaxy.edges}
                  selectedNode={
                    selectedNode ? { ...selectedNode, position: selectedNode.galaxyPos } : null
                  }
                  onSelectNode={(id) => setSelectedId(id)}
                />
              </motion.div>
            </AnimatePresence>
          </div>
        </aside>
        )}
      </div>
    </div>
  );
}
