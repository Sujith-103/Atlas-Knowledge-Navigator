"use client";

import React, { useMemo, useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";

interface NeuralNetworkProps {
  nodeCount?: number;
  maxDistance?: number;
  maxConnectionsPerNode?: number;
  variant?: "hero" | "cta";
  opacity?: number;
  reducedMotion?: boolean;
  mouseRef?: React.MutableRefObject<{ nx: number; ny: number }>;
}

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

const NODE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vPulse;
  varying float vDepth;

  void main() {
    vColor = aColor;
    float pulse = 0.8 + 0.2 * sin(uTime * 1.55 + aPhase);
    vPulse = pulse;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 1.0);
    vDepth = smoothstep(18.0, 6.2, dist);
    gl_PointSize = aSize * pulse * uPixelRatio * (132.0 / dist);
  }
`;

const NODE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vPulse;
  varying float vDepth;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Bright pinpoint star core + soft radiant halo
    float core = smoothstep(0.16, 0.0, d);
    float innerHalo = pow(1.0 - d * 2.0, 2.2) * 0.78;
    float outerHalo = pow(1.0 - d * 2.0, 4.2) * 0.42;
    vec3 finalColor = mix(vColor, vec3(0.97, 0.99, 1.0), core * 0.82);
    float alpha = (core + innerHalo + outerHalo) * vPulse * (0.42 + 0.58 * vDepth) * uOpacity;
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

const EDGE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  uniform float uTime;

  varying vec3 vColor;
  varying float vEnergy;

  void main() {
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 1.0);
    float depthFade = smoothstep(17.5, 6.8, dist);
    float wave = 0.65 + 0.35 * sin(uTime * 0.85 + position.x * 0.9 + position.y * 0.7 + position.z * 0.6);
    vEnergy = depthFade * wave;
  }
`;

const EDGE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vEnergy;

  void main() {
    gl_FragColor = vec4(vColor, 0.38 * vEnergy * uOpacity);
  }
`;

const SIGNAL_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute vec3 aColor;
  varying vec3 vColor;
  uniform float uPixelRatio;

  void main() {
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(-mvPosition.z, 1.0);
    gl_PointSize = uPixelRatio * (74.0 / dist);
  }
`;

const SIGNAL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = smoothstep(0.22, 0.0, d);
    float glow = pow(1.0 - d * 2.0, 2.1);
    vec3 col = mix(vColor, vec3(1.0), core * 0.65);
    gl_FragColor = vec4(col, glow * uOpacity);
  }
`;

const CORE_GLOW_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORE_GLOW_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float d = length(vUv - vec2(0.5)) * 2.0;
    float falloff = exp(-d * d * 3.1) * smoothstep(1.0, 0.12, d);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.9, d));
    gl_FragColor = vec4(col, falloff * uOpacity);
  }
`;

interface EdgePair {
  a: number;
  b: number;
  speed: number;
  offset: number;
  color: THREE.Color;
}

export function NeuralNetwork({
  nodeCount = 240,
  maxDistance = 1.55,
  maxConnectionsPerNode = 5,
  variant = "hero",
  opacity = 1,
  reducedMotion = false,
  mouseRef,
}: NeuralNetworkProps) {
  const groupRef = useRef<THREE.Group>(null);
  const nodesPointsRef = useRef<THREE.Points>(null);
  const linesRef = useRef<THREE.LineSegments>(null);
  const signalsPointsRef = useRef<THREE.Points>(null);
  const coreMeshRef = useRef<THREE.Mesh>(null);
  const { pointer, viewport } = useThree();

  // Compute responsive placement so sphere never clips at 1920, 1440, 1024, 768, or 390
  const isHero = variant === "hero";
  const isStacked = viewport.width < 10.2;
  const targetScale = isHero
    ? Math.min(Math.max(viewport.width / 17.5, 0.62), 0.96)
    : Math.min(Math.max(viewport.width / 14.2, 0.66), 1.04);
  const targetOffsetX = isHero
    ? isStacked
      ? 0
      : Math.min(viewport.width * 0.21, 3.25)
    : 0;
  const targetOffsetY = isHero && isStacked ? -0.35 : 0;

  const data = useMemo(() => {
    const rand = createRng(7070 + nodeCount * 29);
    const basePositions = new Float32Array(nodeCount * 3);
    const livePositions = new Float32Array(nodeCount * 3);
    const colors = new Float32Array(nodeCount * 3);
    const sizes = new Float32Array(nodeCount);
    const phases = new Float32Array(nodeCount);
    const driftAxes = new Float32Array(nodeCount * 3);

    const purple = new THREE.Color("#8B5CF6");
    const blue = new THREE.Color("#3B82F6");
    const cyan = new THREE.Color("#22D3EE");
    const white = new THREE.Color("#F8FAFC");
    const tempColor = new THREE.Color();

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    // Cohesive 3-shell organic sphere (no spiky outliers)
    for (let i = 0; i < nodeCount; i++) {
      const shellRoll = rand();
      let radius: number;
      let isHub = false;
      let jitter: number;

      if (shellRoll < 0.18) {
        // Dense luminous inner core
        radius = 0.68 + rand() * 0.82;
        isHub = rand() > 0.35;
        jitter = 0.16;
      } else if (shellRoll < 0.84) {
        // Primary spherical neural cortex — clean organic globe silhouette
        radius = 2.48 + (rand() - 0.5) * 0.58;
        isHub = rand() > 0.8;
        jitter = 0.14;
      } else {
        // Delicate outer orbiting halo nodes
        radius = 3.25 + rand() * 0.38;
        jitter = 0.12;
      }

      const t = (i + 0.5) / nodeCount;
      const y = 1 - 2 * t;
      const ringRadius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i + (rand() - 0.5) * 0.24;

      const x = Math.cos(theta) * ringRadius * radius + (rand() - 0.5) * jitter;
      const py = y * radius * 0.94 + (rand() - 0.5) * jitter;
      const z = Math.sin(theta) * ringRadius * radius + (rand() - 0.5) * jitter;

      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = py;
      basePositions[i * 3 + 2] = z;

      livePositions[i * 3] = x;
      livePositions[i * 3 + 1] = py;
      livePositions[i * 3 + 2] = z;

      // Rich radial + axis color gradient (purple core/left -> blue -> cyan rim/right)
      const axisBlend = THREE.MathUtils.clamp((x + 3.4) / 6.8, 0, 1);
      if (axisBlend < 0.5) {
        tempColor.copy(purple).lerp(blue, axisBlend * 2);
      } else {
        tempColor.copy(blue).lerp(cyan, (axisBlend - 0.5) * 2);
      }
      if (isHub) {
        tempColor.lerp(white, 0.34);
      }

      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;

      sizes[i] = isHub ? 2.55 + rand() * 1.1 : 1.05 + rand() * 0.95;
      phases[i] = rand() * Math.PI * 2;

      driftAxes[i * 3] = (rand() - 0.5) * 0.085;
      driftAxes[i * 3 + 1] = (rand() - 0.5) * 0.085;
      driftAxes[i * 3 + 2] = (rand() - 0.5) * 0.075;
    }

    // Distance-based neural connections strictly inside cohesive neighborhood
    const connectionCounts = new Uint16Array(nodeCount);
    const edges: EdgePair[] = [];
    const maxDistSq = maxDistance * maxDistance;

    for (let i = 0; i < nodeCount; i++) {
      if (connectionCounts[i] >= maxConnectionsPerNode) continue;
      const ax = basePositions[i * 3];
      const ay = basePositions[i * 3 + 1];
      const az = basePositions[i * 3 + 2];

      for (let j = i + 1; j < nodeCount; j++) {
        if (connectionCounts[i] >= maxConnectionsPerNode) break;
        if (connectionCounts[j] >= maxConnectionsPerNode) continue;

        const dx = ax - basePositions[j * 3];
        const dy = ay - basePositions[j * 3 + 1];
        const dz = az - basePositions[j * 3 + 2];
        const dSq = dx * dx + dy * dy + dz * dz;

        if (dSq < maxDistSq) {
          connectionCounts[i]++;
          connectionCounts[j]++;
          const cA = new THREE.Color(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
          const cB = new THREE.Color(colors[j * 3], colors[j * 3 + 1], colors[j * 3 + 2]);
          edges.push({
            a: i,
            b: j,
            speed: 0.22 + rand() * 0.34,
            offset: rand(),
            color: cA.lerp(cB, 0.5),
          });
        }
      }
    }

    const linePositions = new Float32Array(edges.length * 6);
    const lineColors = new Float32Array(edges.length * 6);

    edges.forEach((edge, idx) => {
      const a = edge.a * 3;
      const b = edge.b * 3;
      const l = idx * 6;

      linePositions[l] = basePositions[a];
      linePositions[l + 1] = basePositions[a + 1];
      linePositions[l + 2] = basePositions[a + 2];
      linePositions[l + 3] = basePositions[b];
      linePositions[l + 4] = basePositions[b + 1];
      linePositions[l + 5] = basePositions[b + 2];

      lineColors[l] = colors[a] * 0.92;
      lineColors[l + 1] = colors[a + 1] * 0.92;
      lineColors[l + 2] = colors[a + 2] * 0.92;
      lineColors[l + 3] = colors[b] * 0.92;
      lineColors[l + 4] = colors[b + 1] * 0.92;
      lineColors[l + 5] = colors[b + 2] * 0.92;
    });

    // Traveling synaptic signals across the network
    const signalCount = Math.min(edges.length, 68);
    const signalEdges = edges.slice(0, signalCount);
    const signalPositions = new Float32Array(signalCount * 3);
    const signalColors = new Float32Array(signalCount * 3);
    const signalPhases = new Float32Array(signalCount);

    signalEdges.forEach((edge, idx) => {
      const c = edge.color.clone().lerp(white, 0.6);
      signalColors[idx * 3] = c.r;
      signalColors[idx * 3 + 1] = c.g;
      signalColors[idx * 3 + 2] = c.b;
      signalPhases[idx] = edge.offset;
    });

    const nodeGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(livePositions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    nodeGeo.setAttribute("position", posAttr);
    nodeGeo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    nodeGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    nodeGeo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const lineGeo = new THREE.BufferGeometry();
    const linePosAttr = new THREE.BufferAttribute(linePositions, 3);
    linePosAttr.setUsage(THREE.DynamicDrawUsage);
    lineGeo.setAttribute("position", linePosAttr);
    lineGeo.setAttribute("aColor", new THREE.BufferAttribute(lineColors, 3));

    const signalGeo = new THREE.BufferGeometry();
    const sigPosAttr = new THREE.BufferAttribute(signalPositions, 3);
    sigPosAttr.setUsage(THREE.DynamicDrawUsage);
    signalGeo.setAttribute("position", sigPosAttr);
    signalGeo.setAttribute("aColor", new THREE.BufferAttribute(signalColors, 3));
    signalGeo.setAttribute("aPhase", new THREE.BufferAttribute(signalPhases, 1));

    const pixelRatio = Math.min(typeof window !== "undefined" ? window.devicePixelRatio : 1, 2);

    const nodeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uOpacity: { value: opacity },
      },
      vertexShader: NODE_VERTEX_SHADER,
      fragmentShader: NODE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const lineMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: opacity },
      },
      vertexShader: EDGE_VERTEX_SHADER,
      fragmentShader: EDGE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const signalMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uOpacity: { value: 0.95 * opacity },
      },
      vertexShader: SIGNAL_VERTEX_SHADER,
      fragmentShader: SIGNAL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Subtle volumetric inner glow billboard
    const coreGlowGeo = new THREE.PlaneGeometry(7.6, 7.6);
    const coreGlowMat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.34 * opacity },
        uColorA: { value: new THREE.Color("#8B5CF6") },
        uColorB: { value: new THREE.Color("#22D3EE") },
      },
      vertexShader: CORE_GLOW_VERTEX,
      fragmentShader: CORE_GLOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Subtle inner wireframe geodesic icosahedron core
    const innerGeo = new THREE.IcosahedronGeometry(1.18, 1);
    const innerMat = new THREE.MeshBasicMaterial({
      color: "#A78BFA",
      wireframe: true,
      transparent: true,
      opacity: 0.14 * opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Delicate orbital gyroscope rings
    const ringGeo1 = new THREE.TorusGeometry(3.48, 0.011, 8, 128);
    const ringGeo2 = new THREE.TorusGeometry(3.92, 0.008, 8, 128);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: "#8B5CF6",
      transparent: true,
      opacity: 0.22 * opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: "#22D3EE",
      transparent: true,
      opacity: 0.18 * opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    return {
      basePositions,
      driftAxes,
      phases,
      edges,
      signalEdges,
      nodeGeo,
      lineGeo,
      signalGeo,
      nodeMat,
      lineMat,
      signalMat,
      coreGlowGeo,
      coreGlowMat,
      innerGeo,
      innerMat,
      ringGeo1,
      ringGeo2,
      ringMat1,
      ringMat2,
    };
  }, [nodeCount, maxDistance, maxConnectionsPerNode, opacity]);

  useEffect(() => {
    return () => {
      data.nodeGeo.dispose();
      data.lineGeo.dispose();
      data.signalGeo.dispose();
      data.nodeMat.dispose();
      data.lineMat.dispose();
      data.signalMat.dispose();
      data.coreGlowGeo.dispose();
      data.coreGlowMat.dispose();
      data.innerGeo.dispose();
      data.innerMat.dispose();
      data.ringGeo1.dispose();
      data.ringGeo2.dispose();
      data.ringMat1.dispose();
      data.ringMat2.dispose();
    };
  }, [data]);

  const timeRef = useRef(0);
  const targetRot = useRef({ x: 0, y: 0 });
  const baseCameraZ = isHero ? 10.2 : 10.8;

  useFrame((state, delta) => {
    const group = groupRef.current;
    const nodesPts = nodesPointsRef.current;
    const linesObj = linesRef.current;
    const sigPts = signalsPointsRef.current;
    const coreMesh = coreMeshRef.current;
    if (!group || !nodesPts || !linesObj || !sigPts) return;

    if (reducedMotion) {
      group.rotation.y = 0.35;
      group.rotation.x = 0.14;
      group.position.set(targetOffsetX, targetOffsetY, 0);
      group.scale.setScalar(targetScale);
      return;
    }

    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;

    const nodeMat = nodesPts.material as THREE.ShaderMaterial;
    if (nodeMat.uniforms?.uTime) nodeMat.uniforms.uTime.value = t;
    const lineMat = linesObj.material as THREE.ShaderMaterial;
    if (lineMat.uniforms?.uTime) lineMat.uniforms.uTime.value = t;

    const mx = mouseRef ? mouseRef.current.nx : pointer.x;
    const my = mouseRef ? mouseRef.current.ny : pointer.y;

    // Smooth camera parallax (subtle depth & perspective shift)
    const cam = state.camera;
    cam.position.x = THREE.MathUtils.lerp(cam.position.x, mx * 0.52, 0.035);
    cam.position.y = THREE.MathUtils.lerp(cam.position.y, my * 0.34, 0.035);
    cam.position.z = baseCameraZ;
    cam.lookAt(0, 0, 0);

    // Smooth organic rotation & responsive viewport framing
    targetRot.current.y = THREE.MathUtils.lerp(targetRot.current.y, mx * 0.32, 0.045);
    targetRot.current.x = THREE.MathUtils.lerp(targetRot.current.x, -my * 0.2, 0.045);

    group.rotation.y = t * 0.072 + targetRot.current.y;
    group.rotation.x = Math.sin(t * 0.11) * 0.08 + targetRot.current.x;
    group.position.x = THREE.MathUtils.lerp(group.position.x, targetOffsetX + mx * 0.22, 0.045);
    group.position.y = THREE.MathUtils.lerp(group.position.y, targetOffsetY + my * 0.14, 0.045);
    group.scale.setScalar(THREE.MathUtils.lerp(group.scale.x, targetScale, 0.08));

    // Keep volumetric inner glow facing camera
    if (coreMesh) {
      coreMesh.quaternion.copy(cam.quaternion);
    }

    // Subtle breathing motion across nodes
    const nodePosAttr = nodesPts.geometry.getAttribute("position") as THREE.BufferAttribute;
    const live = nodePosAttr.array as Float32Array;
    const base = data.basePositions;
    const axes = data.driftAxes;
    const phases = data.phases;

    for (let i = 0; i < nodeCount; i++) {
      const i3 = i * 3;
      const w = Math.sin(t * 0.65 + phases[i]);
      const c = Math.cos(t * 0.52 + phases[i] * 1.19);
      live[i3] = base[i3] + axes[i3] * w;
      live[i3 + 1] = base[i3 + 1] + axes[i3 + 1] * c;
      live[i3 + 2] = base[i3 + 2] + axes[i3 + 2] * w;
    }
    nodePosAttr.needsUpdate = true;

    const linePosAttr = linesObj.geometry.getAttribute("position") as THREE.BufferAttribute;
    const lineArr = linePosAttr.array as Float32Array;
    const edges = data.edges;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const a3 = e.a * 3;
      const b3 = e.b * 3;
      const l6 = i * 6;
      lineArr[l6] = live[a3];
      lineArr[l6 + 1] = live[a3 + 1];
      lineArr[l6 + 2] = live[a3 + 2];
      lineArr[l6 + 3] = live[b3];
      lineArr[l6 + 4] = live[b3 + 1];
      lineArr[l6 + 5] = live[b3 + 2];
    }
    linePosAttr.needsUpdate = true;

    const sigPosAttr = sigPts.geometry.getAttribute("position") as THREE.BufferAttribute;
    const sigArr = sigPosAttr.array as Float32Array;
    const sigEdges = data.signalEdges;
    for (let i = 0; i < sigEdges.length; i++) {
      const e = sigEdges[i];
      const u = (t * e.speed + e.offset) % 1;
      const a3 = e.a * 3;
      const b3 = e.b * 3;
      const s3 = i * 3;
      sigArr[s3] = live[a3] + (live[b3] - live[a3]) * u;
      sigArr[s3 + 1] = live[a3 + 1] + (live[b3 + 1] - live[a3 + 1]) * u;
      sigArr[s3 + 2] = live[a3 + 2] + (live[b3 + 2] - live[a3 + 2]) * u;
    }
    sigPosAttr.needsUpdate = true;
  });

  return (
    <group ref={groupRef} position={[targetOffsetX, targetOffsetY, 0]} scale={targetScale}>
      {/* Volumetric radial inner core glow */}
      <mesh
        ref={coreMeshRef}
        geometry={data.coreGlowGeo}
        material={data.coreGlowMat}
        position={[0, 0, -0.4]}
      />

      {/* Geodesic inner neural core */}
      <mesh geometry={data.innerGeo} material={data.innerMat} />

      {/* Dynamic glowing connections */}
      <lineSegments ref={linesRef} geometry={data.lineGeo} material={data.lineMat} />

      {/* Pulsing neural nodes */}
      <points ref={nodesPointsRef} geometry={data.nodeGeo} material={data.nodeMat} />

      {/* Traveling synaptic impulses */}
      <points ref={signalsPointsRef} geometry={data.signalGeo} material={data.signalMat} />

      {/* Subtle floating gyroscope orbital rings powered by Drei */}
      <Float speed={1.15} rotationIntensity={0.08} floatIntensity={0.14}>
        <mesh
          geometry={data.ringGeo1}
          material={data.ringMat1}
          rotation={[Math.PI * 0.42, 0.25, 0.1]}
        />
        <mesh
          geometry={data.ringGeo2}
          material={data.ringMat2}
          rotation={[Math.PI * 0.56, -0.42, 0.28]}
        />
      </Float>
    </group>
  );
}
