"use client";

import React, { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Sparkles, Line } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import {
  Search,
  RotateCcw,
  Maximize2,
  X,
  Compass,
  FileText,
  Sparkles as SparklesIcon,
  ArrowRight,
  Database,
  Layers,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import {
  GRAPH_CATEGORY_COLORS,
  type GraphEdge3D,
  type GraphNode3D,
  type GraphPayload,
} from "@/lib/graph-types";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useMousePosition } from "@/hooks/useMousePosition";
import { ATLAS_EASE } from "@/lib/animations";

interface KnowledgeGraph3DProps {
  graph: GraphPayload;
  focusNodeId?: string | null;
  onFocusHandled?: () => void;
}

interface CurveInfo {
  edge: GraphEdge3D;
  curve: THREE.QuadraticBezierCurve3;
  points: [number, number, number][];
}

function buildCurves(nodes: GraphNode3D[], edges: GraphEdge3D[]): CurveInfo[] {
  const byId = new Map<string, GraphNode3D>();
  nodes.forEach((n) => byId.set(n.id, n));

  const out: CurveInfo[] = [];
  edges.forEach((edge, idx) => {
    const a = byId.get(edge.source);
    const b = byId.get(edge.target);
    if (!a || !b) return;

    const start = new THREE.Vector3(a.position.x, a.position.y, a.position.z);
    const end = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dir = end.clone().sub(start);
    const perp = new THREE.Vector3(-dir.y, dir.x, dir.z * 0.4).normalize();
    if (perp.lengthSq() < 0.001) perp.set(0, 1, 0);
    const bend = (idx % 2 === 0 ? 1 : -1) * Math.min(dir.length() * 0.14, 0.72);
    mid.addScaledVector(perp, bend);

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const sampled = curve.getPoints(20).map((p) => [p.x, p.y, p.z] as [number, number, number]);
    out.push({ edge, curve, points: sampled });
  });

  return out;
}

interface CameraControllerProps {
  targetNode: GraphNode3D | null;
  resetSignal: number;
  mouseRef: React.MutableRefObject<{ nx: number; ny: number }>;
  reducedMotion: boolean;
}

function CameraController({
  targetNode,
  resetSignal,
  mouseRef,
  reducedMotion,
}: CameraControllerProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const goalPos = useRef<THREE.Vector3 | null>(null);
  const goalTarget = useRef<THREE.Vector3 | null>(null);
  const isUserInteracting = useRef(false);
  const parallaxGroup = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!targetNode) return;
    const target = new THREE.Vector3(
      targetNode.position.x,
      targetNode.position.y,
      targetNode.position.z
    );
    const currentDir = camera.position
      .clone()
      .sub(controlsRef.current?.target ?? new THREE.Vector3())
      .normalize();
    if (currentDir.lengthSq() < 0.01) currentDir.set(0, 0.15, 1).normalize();
    const distance = targetNode.category === "core" ? 10.6 : 7.4;
    goalTarget.current = target;
    goalPos.current = target.clone().addScaledVector(currentDir, distance);
    isUserInteracting.current = false;
  }, [targetNode, camera]);

  useEffect(() => {
    if (resetSignal === 0) return;
    goalTarget.current = new THREE.Vector3(0, 0, 0);
    goalPos.current = new THREE.Vector3(0, 0.9, 14.6);
    isUserInteracting.current = false;
  }, [resetSignal]);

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

    // Subtle idle mouse parallax when user is not dragging or transitioning
    if (!reducedMotion && !isUserInteracting.current) {
      const targetPx = mouseRef.current.nx * 0.25;
      const targetPy = mouseRef.current.ny * 0.18;
      const dx = targetPx - parallaxGroup.current.x;
      const dy = targetPy - parallaxGroup.current.y;
      parallaxGroup.current.x += dx * 0.04;
      parallaxGroup.current.y += dy * 0.04;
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
      minDistance={3.2}
      maxDistance={26}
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

interface PulseParticlesProps {
  curves: CurveInfo[];
  activeEdgeIds: Set<string>;
  hasSelection: boolean;
  reducedMotion: boolean;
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

const PULSE_VERT = /* glsl */ `
  uniform float uPixelRatio;
  uniform float uSize;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(-mvPos.z, 1.0);
    gl_PointSize = uSize * uPixelRatio * (180.0 / dist);
  }
`;

const PULSE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = smoothstep(0.2, 0.0, d);
    float halo = pow(1.0 - d * 2.0, 2.2);
    vec3 col = mix(uColor, vec3(1.0), core * 0.72);
    gl_FragColor = vec4(col, (core + halo * 0.85) * uOpacity);
  }
`;

function EdgePulses({ curves, activeEdgeIds, hasSelection, reducedMotion }: PulseParticlesProps) {
  const activeCurves = useMemo(
    () =>
      hasSelection
        ? curves.filter((c) => activeEdgeIds.has(c.edge.id))
        : curves.slice(0, Math.min(curves.length, 18)),
    [curves, activeEdgeIds, hasSelection]
  );

  const count = activeCurves.length;
  const pointsRef = useRef<THREE.Points>(null);

  const { geo, mat } = useMemo(() => {
    const positions = new Float32Array(Math.max(count, 1) * 3);
    const geometry = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", attr);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color("#22D3EE") },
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
  }, [count, hasSelection]);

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
      const speed = 0.26 + (i % 5) * 0.05;
      const u = (t * speed + i * 0.17) % 1;
      activeCurves[i].curve.getPointAt(u, tempVec);
      arr[i * 3] = tempVec.x;
      arr[i * 3 + 1] = tempVec.y;
      arr[i * 3 + 2] = tempVec.z;
    }
    attr.needsUpdate = true;
  });

  if (count === 0) return null;
  return <points ref={pointsRef} geometry={geo} material={mat} />;
}

interface NodeMeshProps {
  node: GraphNode3D;
  isSelected: boolean;
  isNeighbor: boolean;
  isHovered: boolean;
  isDimmed: boolean;
  degree: number;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onHoverChange: (id: string | null) => void;
}

function createLabelTexture(text: string, isHighlighted: boolean): {
  texture: THREE.CanvasTexture;
  aspect: number;
} {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `600 28px "Space Grotesk", Inter, system-ui, sans-serif`;
  if (ctx) ctx.font = font;
  const textWidth = ctx ? Math.ceil(ctx.measureText(text).width) : text.length * 15;
  const padX = 24;
  const width = Math.max(textWidth + padX * 2, 110);
  const height = 52;
  canvas.width = width;
  canvas.height = height;

  if (ctx) {
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Rounded pill backdrop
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

    ctx.fillStyle = isHighlighted ? "rgba(5, 7, 17, 0.92)" : "rgba(7, 11, 24, 0.84)";
    ctx.fill();
    ctx.lineWidth = isHighlighted ? 2.4 : 1.5;
    ctx.strokeStyle = isHighlighted ? "rgba(34, 211, 238, 0.82)" : "rgba(255, 255, 255, 0.18)";
    ctx.stroke();

    ctx.fillStyle = isHighlighted ? "#F8FAFC" : "#CBD5E1";
    ctx.fillText(text, width / 2, height / 2 + 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, aspect: width / height };
}

function GraphNodeOrb({
  node,
  isSelected,
  isNeighbor,
  isHovered,
  isDimmed,
  degree,
  reducedMotion,
  onSelect,
  onHoverChange,
}: NodeMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const meta = GRAPH_CATEGORY_COLORS[node.category] ?? GRAPH_CATEGORY_COLORS.concept;

  const baseRadius =
    node.category === "core" ? 0.56 : 0.28 + Math.min(degree, 8) * 0.024;

  const emissiveIntensity = isSelected
    ? 0.42
    : isHovered
      ? 0.36
      : isNeighbor
        ? 0.26
        : isDimmed
          ? 0.05
          : 0.2;

  const opacity = isDimmed ? 0.25 : 1;

  const showLabel =
    isSelected || isHovered || isNeighbor || (!isDimmed && (node.category === "core" || degree >= 3));
  const isHighlightedLabel = isSelected || isHovered;

  const labelData = useMemo(
    () => createLabelTexture(node.label, isHighlightedLabel),
    [node.label, isHighlightedLabel]
  );

  useEffect(() => {
    return () => {
      labelData.texture.dispose();
    };
  }, [labelData]);

  useFrame((state) => {
    if (!groupRef.current || reducedMotion) return;
    const targetScale = isSelected ? 1.18 : isHovered ? 1.14 : isNeighbor ? 1.06 : 1;
    groupRef.current.scale.lerp(
      new THREE.Vector3(targetScale, targetScale, targetScale),
      0.14
    );
    if (ringRef.current) {
      ringRef.current.rotation.z = state.clock.elapsedTime * (isSelected ? 1.1 : 0.45);
    }
  });

  const spriteHeight = isSelected ? 0.42 : 0.36;
  const spriteWidth = spriteHeight * labelData.aspect;

  return (
    <group position={[node.position.x, node.position.y, node.position.z]}>
      <group ref={groupRef}>
        {/* Invisible larger hit sphere for effortless raycast clicking */}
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
          <sphereGeometry args={[baseRadius * 1.48, 16, 16]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Dimensional shaded glowing sphere */}
        <mesh>
          <sphereGeometry args={[baseRadius, 32, 32]} />
          <meshStandardMaterial
            color={isSelected ? "#22D3EE" : meta.emissive}
            emissive={isSelected ? "#0891B2" : meta.emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.28}
            metalness={0.55}
            transparent={isDimmed}
            opacity={opacity}
          />
        </mesh>

        {/* Soft volumetric halo shell */}
        <mesh>
          <sphereGeometry args={[baseRadius * 1.38, 20, 20]} />
          <meshBasicMaterial
            color={isSelected ? "#22D3EE" : meta.hex}
            transparent
            opacity={isSelected ? 0.22 : isHovered ? 0.18 : isDimmed ? 0.02 : 0.11}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Selection / core orbital ring */}
        <mesh
          ref={ringRef}
          rotation={[Math.PI * 0.44, 0.2, 0]}
          visible={isSelected || node.category === "core" || isHovered}
        >
          <torusGeometry args={[baseRadius * 1.66, 0.018, 8, 48]} />
          <meshBasicMaterial
            color={isSelected ? "#22D3EE" : meta.hex}
            transparent
            opacity={isSelected ? 0.9 : 0.52}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Native WebGL Sprite label — zero DOM portals, zero React 19 removeChild errors */}
      <sprite
        position={[0, -baseRadius - 0.42, 0]}
        scale={[spriteWidth, spriteHeight, 1]}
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
}

interface SceneContentProps {
  graph: GraphPayload;
  selectedId: string | null;
  hoveredId: string | null;
  resetSignal: number;
  mouseRef: React.MutableRefObject<{ nx: number; ny: number }>;
  reducedMotion: boolean;
  onSelectNode: (id: string | null) => void;
  onHoverNode: (id: string | null) => void;
}

function GraphScene3D({
  graph,
  selectedId,
  hoveredId,
  resetSignal,
  mouseRef,
  reducedMotion,
  onSelectNode,
  onHoverNode,
}: SceneContentProps) {
  const curves = useMemo(
    () => buildCurves(graph.nodes, graph.edges),
    [graph.nodes, graph.edges]
  );

  const degrees = useMemo(() => {
    const map = new Map<string, number>();
    graph.edges.forEach((e) => {
      map.set(e.source, (map.get(e.source) ?? 0) + 1);
      map.set(e.target, (map.get(e.target) ?? 0) + 1);
    });
    return map;
  }, [graph.edges]);

  const { neighborIds, activeEdgeIds } = useMemo(() => {
    const nSet = new Set<string>();
    const eSet = new Set<string>();
    const active = selectedId ?? hoveredId;
    if (!active) return { neighborIds: nSet, activeEdgeIds: eSet };

    graph.edges.forEach((e) => {
      if (e.source === active) {
        nSet.add(e.target);
        eSet.add(e.id);
      } else if (e.target === active) {
        nSet.add(e.source);
        eSet.add(e.id);
      }
    });
    return { neighborIds: nSet, activeEdgeIds: eSet };
  }, [graph.edges, selectedId, hoveredId]);

  const hasSelection = Boolean(selectedId);
  const targetNode = selectedId
    ? graph.nodes.find((n) => n.id === selectedId) ?? null
    : null;

  return (
    <>
      <ambientLight intensity={0.28} />
      <directionalLight position={[8, 12, 10]} intensity={2.1} color="#FFFFFF" />
      <pointLight position={[-10, -6, 6]} intensity={1.3} color="#22D3EE" />
      <pointLight position={[6, -8, -8]} intensity={1.2} color="#8B5CF6" />

      {/* Background cosmic stardust */}
      {!reducedMotion && (
        <Sparkles
          count={160}
          scale={[26, 18, 22]}
          size={1.6}
          speed={0.22}
          opacity={0.35}
          color="#94A3B8"
        />
      )}

      {/* Invisible background click catcher to deselect */}
      <mesh
        position={[0, 0, -18]}
        scale={[60, 60, 1]}
        onClick={() => onSelectNode(null)}
      >
        <planeGeometry />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* 3D Relationship Curves */}
      {curves.map(({ edge, points }) => {
        const isActive = activeEdgeIds.has(edge.id);
        const isDimmed = hasSelection && !isActive;
        return (
          <Line
            key={edge.id}
            points={points}
            color={isActive ? "#22D3EE" : "#60A5FA"}
            lineWidth={isActive ? 2.1 : 1}
            transparent
            opacity={isActive ? 0.9 : isDimmed ? 0.08 : 0.28}
          />
        );
      })}

      {/* Animated traveling pulses along active 3D edges */}
      <EdgePulses
        curves={curves}
        activeEdgeIds={activeEdgeIds}
        hasSelection={hasSelection}
        reducedMotion={reducedMotion}
      />

      {/* 3D Node Orbs */}
      {graph.nodes.map((node) => {
        const isSelected = selectedId === node.id;
        const isNeighbor = neighborIds.has(node.id);
        const isHovered = hoveredId === node.id;
        const isDimmed = hasSelection && !isSelected && !isNeighbor;
        return (
          <GraphNodeOrb
            key={node.id}
            node={node}
            isSelected={isSelected}
            isNeighbor={isNeighbor}
            isHovered={isHovered}
            isDimmed={isDimmed}
            degree={degrees.get(node.id) ?? 0}
            reducedMotion={reducedMotion}
            onSelect={(id) => onSelectNode(id)}
            onHoverChange={onHoverNode}
          />
        );
      })}

      <CameraController
        targetNode={targetNode}
        resetSignal={resetSignal}
        mouseRef={mouseRef}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

export function KnowledgeGraph3D({
  graph,
  focusNodeId,
  onFocusHandled,
}: KnowledgeGraph3DProps) {
  const defaultId = graph.nodes[0]?.id ?? null;
  const [rawSelectedId, setRawSelectedId] = useState<string | null>(defaultId);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [resetSignal, setResetSignal] = useState(0);
  const [webglFailed, setWebglFailed] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const reducedMotion = useReducedMotion();
  const mouseRef = useMousePosition();

  // Derived selection ensures validity when graph switches (demo <-> live) without effect setState
  const selectedId =
    focusNodeId && graph.nodes.some((n) => n.id === focusNodeId)
      ? focusNodeId
      : rawSelectedId && graph.nodes.some((n) => n.id === rawSelectedId)
        ? rawSelectedId
        : null;

  const setSelectedId = useCallback(
    (id: string | null) => {
      setRawSelectedId(id);
      if (focusNodeId) onFocusHandled?.();
    },
    [focusNodeId, onFocusHandled]
  );

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      document.body.style.cursor = "";
    };
  }, []);

  const selectedNode = selectedId
    ? graph.nodes.find((n) => n.id === selectedId) ?? null
    : null;

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return graph.edges
      .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
      .map((edge) => {
        const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
        const otherNode = graph.nodes.find((n) => n.id === otherId);
        return { edge, node: otherNode };
      });
  }, [graph.edges, graph.nodes, selectedNode]);

  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? graph.nodes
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
    const hub = graph.nodes[0];
    if (hub) setSelectedId(hub.id);
    else setResetSignal((s) => s + 1);
  }, [graph.nodes, setSelectedId]);

  return (
    <div className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#070B18]/88 shadow-[0_32px_90px_-30px_rgba(0,0,0,0.88),0_0_0_1px_rgba(139,92,246,0.09)] backdrop-blur-2xl">
      {/* Toolbar */}
      <div className="relative z-40 flex flex-col gap-3 border-b border-white/[0.08] bg-[#080C18]/88 px-4 py-3.5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          {/* Search */}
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
              placeholder="Search 3D nodes..."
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
                  {matches.map((node) => {
                    const meta =
                      GRAPH_CATEGORY_COLORS[node.category] ?? GRAPH_CATEGORY_COLORS.concept;
                    return (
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
                            style={{ color: meta.hex, backgroundColor: meta.bg }}
                          >
                            {meta.label}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>

          {/* Explicit data source provenance pill */}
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

        {/* Camera controls */}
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
        {selectedNode ? `Selected 3D node: ${selectedNode.label}` : "No 3D node selected"}
      </div>

      <div className="relative z-10 grid grid-cols-1 lg:h-[620px] lg:grid-cols-[1fr_348px]">
        {/* Interactive Three.js 3D Knowledge Canvas */}
        <div
          className="relative h-[470px] w-full overflow-hidden sm:h-[540px] lg:h-full"
          data-cursor="graph"
          data-cursor-text="ORBIT"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.16),rgba(59,130,246,0.06)_38%,transparent_76%)]"
          />

          {webglFailed ? (
            <div className="flex h-full w-full items-center justify-center p-6 text-center text-sm text-[#94A3B8]">
              WebGL context lost. Switch to the 2D Cytoscape view or reload the page.
            </div>
          ) : (
            <Canvas
              dpr={[1, 1.75]}
              camera={{ position: [0, 0.9, 14.6], fov: 46, near: 0.1, far: 120 }}
              gl={{
                antialias: true,
                alpha: true,
                powerPreference: "high-performance",
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.12,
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
              <GraphScene3D
                graph={graph}
                selectedId={selectedId}
                hoveredId={hoveredId}
                resetSignal={resetSignal}
                mouseRef={mouseRef}
                reducedMotion={reducedMotion}
                onSelectNode={(id) => setSelectedId(id)}
                onHoverNode={setHoveredId}
              />
            </Canvas>
          )}

          {/* Subtle bottom HUD hint */}
          <div className="pointer-events-none absolute bottom-3.5 left-3.5 right-3.5 z-20 flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-white/[0.08] bg-[#070B18]/86 px-3 py-1 font-mono text-[10px] text-[#94A3B8] backdrop-blur-md">
              {graph.nodes.length} XYZ nodes • {graph.edges.length} 3D edges
            </span>
            <span className="hidden rounded-full border border-white/[0.07] bg-[#070B18]/82 px-3 py-1 font-mono text-[10px] text-[#64748B] backdrop-blur-md sm:inline-block">
              Drag to rotate • Scroll to zoom • Click orb to focus
            </span>
          </div>
        </div>

        {/* Right Node Inspector */}
        <aside className="flex h-full min-h-0 flex-col border-t border-white/[0.08] bg-[#080C18]/78 backdrop-blur-xl lg:overflow-hidden lg:border-l lg:border-t-0">
          <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-[#94A3B8] uppercase">
              <Compass className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>3D Node Inspector</span>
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
              {selectedNode ? (
                <motion.div
                  key={selectedNode.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.26, ease: ATLAS_EASE }}
                  className="flex flex-col gap-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em]"
                        style={{
                          color: (
                            GRAPH_CATEGORY_COLORS[selectedNode.category] ??
                            GRAPH_CATEGORY_COLORS.concept
                          ).hex,
                          backgroundColor: (
                            GRAPH_CATEGORY_COLORS[selectedNode.category] ??
                            GRAPH_CATEGORY_COLORS.concept
                          ).bg,
                          borderColor: (
                            GRAPH_CATEGORY_COLORS[selectedNode.category] ??
                            GRAPH_CATEGORY_COLORS.concept
                          ).border,
                        }}
                      >
                        {(
                          GRAPH_CATEGORY_COLORS[selectedNode.category] ??
                          GRAPH_CATEGORY_COLORS.concept
                        ).label}
                      </span>
                      <span className="font-mono text-[10px] text-[#64748B]">
                        {selectedNode.cluster}
                      </span>
                    </div>

                    <h3 className="font-display mt-3 text-xl font-semibold tracking-[-0.02em] text-[#F8FAFC]">
                      {selectedNode.label}
                    </h3>
                    <p className="mt-1 font-mono text-[10px] text-[#64748B]">
                      XYZ ({selectedNode.position.x.toFixed(2)}, {selectedNode.position.y.toFixed(2)},{" "}
                      {selectedNode.position.z.toFixed(2)})
                    </p>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-[#94A3B8]">
                      {selectedNode.summary}
                    </p>
                  </div>

                  {/* Metrics */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#64748B]">
                        <FileText className="h-3 w-3 text-[#8B5CF6]" />
                        Documents
                      </div>
                      <p className="font-display mt-1 text-lg font-semibold text-[#F8FAFC]">
                        {selectedNode.documentsIndexed.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#64748B]">
                        <SparklesIcon className="h-3 w-3 text-[#22D3EE]" />
                        Confidence
                      </div>
                      <p className="font-display mt-1 text-lg font-semibold text-[#F8FAFC]">
                        {Math.round(selectedNode.confidence * 100)}%
                      </p>
                    </div>
                  </div>

                  {/* Source document attribution (real live uploads) */}
                  {selectedNode.sourceDocuments && selectedNode.sourceDocuments.length > 0 && (
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#64748B]">
                        Source Documents
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selectedNode.sourceDocuments.map((doc) => (
                          <span
                            key={doc}
                            className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] text-emerald-200"
                          >
                            {doc}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Key Insights */}
                  {selectedNode.keyInsights.length > 0 && (
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#64748B]">
                        Key Insights
                      </p>
                      <ul className="mt-2.5 space-y-2">
                        {selectedNode.keyInsights.map((insight, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-[#CBD5E1]"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22D3EE]" />
                            <span>{insight}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Connected edges */}
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#64748B]">
                      3D Connections ({connectedEdges.length})
                    </p>
                    <div className="mt-2.5 flex flex-col gap-1.5">
                      {connectedEdges.map(({ edge, node: target }) => {
                        if (!target) return null;
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            onClick={() => setSelectedId(target.id)}
                            className="group flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-left transition-all hover:border-[#22D3EE]/35 hover:bg-white/[0.055]"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-[#E2E8F0] group-hover:text-[#F8FAFC]">
                                {target.label}
                              </p>
                              <p className="font-mono text-[9.5px] text-[#64748B]">
                                {edge.relation}
                              </p>
                            </div>
                            <ArrowRight className="ml-2 h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#22D3EE]" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex h-full min-h-[240px] flex-col items-center justify-center text-center"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.03] text-[#8B5CF6]">
                    <Compass className="h-5 w-5" />
                  </div>
                  <p className="font-display mt-4 text-sm font-medium text-[#F8FAFC]">
                    Select any 3D node
                  </p>
                  <p className="mt-1.5 max-w-[230px] text-xs leading-relaxed text-[#64748B]">
                    Click an orb in 3D space to smoothly focus the camera, illuminate neighbors, and inspect relationships.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </aside>
      </div>
    </div>
  );
}
