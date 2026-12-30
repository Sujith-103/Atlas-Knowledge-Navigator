"use client";

import React, { useMemo, useRef, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface FloatingParticlesProps {
  count?: number;
  spread?: number;
  reducedMotion?: boolean;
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

const VERTEX_SHADER = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vec3 pos = position;
    pos.y += sin(uTime * 0.24 + aPhase) * 0.14;
    pos.x += cos(uTime * 0.18 + aPhase * 1.3) * 0.1;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 1.0);
    gl_PointSize = aScale * uPixelRatio * (52.0 / dist);

    float twinkle = 0.58 + 0.42 * sin(uTime * 1.15 + aPhase * 2.1);
    vAlpha = twinkle * smoothstep(28.0, 5.5, dist);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.1);
    gl_FragColor = vec4(vColor, glow * vAlpha * 0.72);
  }
`;

export function FloatingParticles({
  count = 1600,
  spread = 19,
  reducedMotion = false,
}: FloatingParticlesProps) {
  const pointsRef = useRef<THREE.Points>(null);

  const { geometry, material } = useMemo(() => {
    const rand = createRng(1337 + count * 17);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color("#8B5CF6"),
      new THREE.Color("#60A5FA"),
      new THREE.Color("#22D3EE"),
      new THREE.Color("#E2E8F0"),
    ];

    for (let i = 0; i < count; i++) {
      const r = 3.8 + Math.pow(rand(), 0.7) * spread * 0.65;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.76;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 2.2;

      const c = palette[Math.floor(rand() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      scales[i] = 0.65 + rand() * 1.55;
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: {
          value: Math.min(typeof window !== "undefined" ? window.devicePixelRatio : 1, 2),
        },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { geometry: geo, material: mat };
  }, [count, spread]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const pts = pointsRef.current;
    if (!pts) return;

    const clampedDelta = Math.min(delta, 0.05);
    const shaderMat = pts.material as THREE.ShaderMaterial;
    if (shaderMat.uniforms?.uTime) {
      shaderMat.uniforms.uTime.value += clampedDelta;
    }
    pts.rotation.y += clampedDelta * 0.016;
    pts.rotation.x = Math.sin(state.clock.elapsedTime * 0.055) * 0.05;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />;
}
