"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { Reveal } from "./CakeModel";
import { plainMaterial } from "./materials";
import { specHeight, type CakeSpec } from "./spec";
import Stage, { type StageLook } from "./Stage";

/*
 * The homepage scroll story: ingredients float in, chocolate is poured, the layers drop into
 * place, the cake is coated and decorated, then the camera turns to the cut. `progress` (0 to 1)
 * comes from the page's scroll position.
 */

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);

interface Ingredient {
  kind: "bean" | "egg" | "pod" | "nut" | "cube" | "berry";
  pos: THREE.Vector3;
  spin: number;
  phase: number;
}

const COLORS: Record<Ingredient["kind"], string> = {
  bean: "#5A3222",
  egg: "#F2E6D2",
  pod: "#2B1A12",
  nut: "#8A5A32",
  cube: "#FBF8F2",
  berry: "#B3203A",
};

function IngredientMesh({ kind }: { kind: Ingredient["kind"] }) {
  const mat = plainMaterial(COLORS[kind], { roughness: kind === "berry" ? 0.35 : kind === "cube" ? 0.8 : 0.55, clearcoat: kind === "berry" || kind === "bean" ? 0.4 : undefined });
  switch (kind) {
    case "bean":
      return (
        <mesh material={mat} scale={[0.09, 0.055, 0.06]} castShadow>
          <sphereGeometry args={[1, 20, 14]} />
        </mesh>
      );
    case "egg":
      return (
        <mesh material={mat} scale={[0.11, 0.14, 0.11]} castShadow>
          <sphereGeometry args={[1, 24, 18]} />
        </mesh>
      );
    case "pod":
      return (
        <mesh material={mat} rotation={[0, 0, Math.PI / 2.4]} castShadow>
          <capsuleGeometry args={[0.018, 0.5, 4, 8]} />
        </mesh>
      );
    case "nut":
      return (
        <mesh material={mat} scale={0.07} castShadow>
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
      );
    case "cube":
      return (
        <mesh material={mat} castShadow>
          <boxGeometry args={[0.1, 0.1, 0.1]} />
        </mesh>
      );
    default:
      return (
        <mesh material={mat} scale={0.07} castShadow>
          <icosahedronGeometry args={[1, 2]} />
        </mesh>
      );
  }
}

function StoryProps({ progress, reveal, spec, layerCount }: { progress: MutableRefObject<number>; reveal: MutableRefObject<Reveal>; spec: CakeSpec; layerCount: number }) {
  const { camera, invalidate } = useThree();
  const ingredients = useRef<THREE.Group>(null);
  const items = useRef<(THREE.Group | null)[]>([]);
  const stream = useRef<THREE.Mesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const H = specHeight(spec);
  const R = spec.tiers[0]?.radius ?? 0.9;
  const base = useRef<{ dist: number; target: THREE.Vector3 } | null>(null);

  const list = useMemo<Ingredient[]>(() => {
    const kinds: Ingredient["kind"][] = ["bean", "egg", "pod", "nut", "cube", "berry", "bean", "nut", "berry", "cube", "egg", "bean"];
    return kinds.map((kind, i) => {
      const a = (i / kinds.length) * Math.PI * 2 + 0.3;
      const r = 1.05 + (i % 3) * 0.2;
      return { kind, pos: new THREE.Vector3(Math.cos(a) * r, 0.35 + ((i * 37) % 7) / 10, Math.sin(a) * r), spin: 0.3 + (i % 4) * 0.15, phase: i * 1.7 };
    });
  }, []);

  const chocolate = plainMaterial("#3A1F14", { roughness: 0.12, clearcoat: 1 });

  useFrame(({ clock }) => {
    const p = progress.current;
    const time = clock.elapsedTime;
    // Stage 1: ingredients drift around the plate, then fly off as the chocolate pours.
    const leave = smooth(span(p, 0.18, 0.3));
    if (ingredients.current) ingredients.current.visible = leave < 1;
    list.forEach((it, i) => {
      const g = items.current[i];
      if (!g) return;
      const k = 1 + leave * 1.6;
      g.position.set(it.pos.x * k, it.pos.y + Math.sin(time * 0.8 + it.phase) * 0.04 + leave * 0.8, it.pos.z * k);
      g.rotation.y = time * it.spin;
      g.rotation.x = Math.sin(time * 0.5 + it.phase) * 0.4;
      g.scale.setScalar(Math.max(0.001, 1 - leave));
    });
    // Stage 2: a stream of chocolate fills the ring.
    const pour = span(p, 0.2, 0.38);
    const stop = span(p, 0.36, 0.42);
    if (stream.current) {
      stream.current.visible = pour > 0 && stop < 1;
      const top = 2.6;
      const len = top * (1 - stop);
      stream.current.scale.set(1 - stop * 0.6, Math.max(0.001, len), 1 - stop * 0.6);
      stream.current.position.y = top - len / 2;
    }
    if (pool.current) {
      const grow = smooth(span(p, 0.22, 0.38));
      const fade = span(p, 0.4, 0.46);
      pool.current.visible = grow > 0 && fade < 1;
      pool.current.scale.set(Math.max(0.001, grow * R * 0.96), 1, Math.max(0.001, grow * R * 0.96));
      pool.current.position.y = 0.012 + Math.sin(time * 3) * 0.002;
    }
    // Stages 3 and 4: layers, then coating, then decorations.
    reveal.current.layers = span(p, 0.4, 0.6) * layerCount;
    reveal.current.coating = span(p, 0.6, 0.7);
    reveal.current.toppings = span(p, 0.68, 0.8);
    // Stage 5: the camera turns to look straight into the cut.
    if (!base.current) base.current = { dist: camera.position.length(), target: new THREE.Vector3(0, H * 0.42, 0) };
    const turn = smooth(span(p, 0.8, 1));
    const az = THREE.MathUtils.degToRad(70 - 28 * turn - 14 * (1 - span(p, 0, 0.8)));
    const el = THREE.MathUtils.degToRad(30 - 8 * turn);
    const d = base.current.dist * (1.08 - 0.12 * turn);
    camera.position.set(Math.cos(az) * Math.cos(el) * d, base.current.target.y + Math.sin(el) * d, Math.sin(az) * Math.cos(el) * d);
    camera.lookAt(base.current.target);
    invalidate();
  });

  return (
    <>
      <group ref={ingredients}>
        {list.map((it, i) => (
          <group
            key={i}
            ref={(el) => {
              items.current[i] = el;
            }}
          >
            <IngredientMesh kind={it.kind} />
          </group>
        ))}
      </group>
      <mesh ref={stream} material={chocolate}>
        <cylinderGeometry args={[0.045, 0.06, 1, 16, 1, true]} />
      </mesh>
      <mesh ref={pool} material={chocolate} receiveShadow>
        <cylinderGeometry args={[1, 1, 0.024, 48]} />
      </mesh>
    </>
  );
}

export default function StoryScene({ spec, look, label, progress, className, onReady }: { spec: CakeSpec; look: StageLook; label: string; progress: MutableRefObject<number>; className?: string; onReady?: () => void }) {
  const reveal = useRef<Reveal>({ layers: 0, coating: 0, toppings: 0, open: 1 });
  const layerCount = spec.tiers.reduce((n, t) => n + t.layers.length, 0);
  return (
    <Stage spec={spec} look={look} label={label} reveal={reveal} continuous className={className} onReady={onReady} zoom={1.25}>
      <StoryProps progress={progress} reveal={reveal} spec={spec} layerCount={layerCount} />
    </Stage>
  );
}
