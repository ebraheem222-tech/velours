"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { memo, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { Reveal } from "./CakeModel";
import { gridGeometry } from "./geometry";
import { plainMaterial } from "./materials";
import { specHeight, type CakeSpec } from "./spec";
import Stage, { type StageLook } from "./Stage";
import { Piece } from "./toppings";

/*
 * The homepage scroll story: ingredients float in, chocolate is poured, the layers drop into
 * place, glaze runs over the cake and it is decorated, then the camera turns to the cut. `progress`
 * (0 to 1) comes from the page's scroll position.
 */

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
export const smooth = (x: number) => x * x * (3 - 2 * x);

interface Ingredient {
  model: string;
  size: number;
  color?: string;
  pos: THREE.Vector3;
  spin: number;
  phase: number;
}

/** What a chocolate cake starts from, as decorations draw it (see toppings.tsx). */
const PANTRY: [model: string, size: number, color?: string][] = [
  ["bar", 0.2],
  ["hazelnut", 0.085],
  ["bean", 0.08],
  ["egg", 0.13],
  ["hazelnut", 0.075],
  ["cube", 0.085, "#FBEFC9"],
  ["bean", 0.07],
  ["egg", 0.12],
  ["curl", 0.1],
  ["hazelnut", 0.08],
  ["bar", 0.16, "#6B3A1C"],
  ["cube", 0.075, "#FBEFC9"],
  ["bean", 0.075],
  ["crisp", 0.04, "#D9A441"],
];

function IngredientMesh({ it, seed }: { it: Ingredient; seed: number }) {
  if (it.model === "egg")
    return (
      <mesh material={plainMaterial("#F3DCC0", { roughness: 0.5 })} scale={[it.size * 0.78, it.size, it.size * 0.78]} castShadow>
        <sphereGeometry args={[1, 32, 24]} />
      </mesh>
    );
  return <Piece model={it.model} position={[0, 0, 0]} size={it.size} color={it.color} seed={seed} />;
}

/** The bowl the chocolate is poured into: thin porcelain, open at the top. */
function bowlGeometry(): THREE.BufferGeometry {
  const outer: [number, number][] = [[0.001, 0], [0.3, 0], [0.32, 0.02], [0.55, 0.09], [0.78, 0.24], [0.9, 0.44]];
  const inner: [number, number][] = [[0.91, 0.455], [0.885, 0.46], [0.75, 0.26], [0.53, 0.12], [0.3, 0.05], [0.001, 0.04]];
  const curve = (pts: [number, number][]) => new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(24);
  return new THREE.LatheGeometry([...curve(outer), ...curve(inner)].map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y)), 72);
}

/** Radius of the bowl's inside at height y. */
const bowlRadius = (y: number) => 0.3 + 0.585 * Math.sqrt(Math.max(0, Math.min(1, (y - 0.05) / 0.41)));

/**
 * Everything that happens on the table while the cake is made, in step with the scroll position:
 * ingredients, the bowl and the two pours. It also drives the cake itself through `reveal`.
 */
export function Making({ progress, reveal, spec, layerCount }: { progress: MutableRefObject<number>; reveal: MutableRefObject<Reveal>; spec: CakeSpec; layerCount: number }) {
  const ingredients = useRef<THREE.Group>(null);
  const items = useRef<(THREE.Group | null)[]>([]);
  const stream = useRef<THREE.Mesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const bowl = useRef<THREE.Group>(null);
  const bowlShape = useMemo(() => bowlGeometry(), []);
  // The surface of the chocolate, with the rings the stream makes in it.
  const poolShape = useMemo(() => gridGeometry(64, 24, (u, v) => { const a = (1 - u) * Math.PI * 2; const r = 1 - v + 1e-4; return [Math.cos(a) * r, 0.02 * Math.exp(-((r / 0.1) ** 2)) + 0.006 * Math.cos(r * 34) * Math.exp(-r * 3.2), Math.sin(a) * r]; }, { wrap: true }), []);
  const glaze = useRef<THREE.Mesh>(null);
  const H = specHeight(spec);
  const coat = spec.tiers[0]?.coating;
  // Only what is liquid is poured; a velvet or buttercream finish just spreads.
  const poured = coat && (coat.kind === "glaze" || coat.kind === "ganache") ? coat.color : null;

  const list = useMemo<Ingredient[]>(
    () =>
      PANTRY.map(([model, size, color], i) => {
        const a = (i / PANTRY.length) * Math.PI * 2 + 0.3;
        const r = 0.62 + ((i * 5) % 4) * 0.17;
        return { model, size, color, pos: new THREE.Vector3(Math.cos(a) * r, 0.2 + ((i * 37) % 11) / 11, Math.sin(a) * r), spin: 0.25 + (i % 4) * 0.12, phase: i * 1.7 };
      }),
    [],
  );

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
    // Stage 2: a stream of chocolate fills the bowl, which is then carried away.
    const pour = span(p, 0.2, 0.38);
    const stop = span(p, 0.35, 0.4);
    const arrive = smooth(span(p, 0.17, 0.24));
    const go = smooth(span(p, 0.385, 0.43));
    const fill = smooth(span(p, 0.23, 0.37));
    const level = 0.07 + fill * 0.27;
    if (bowl.current) {
      bowl.current.visible = arrive > 0 && go < 1;
      bowl.current.position.y = (1 - arrive) * 0.5 - go * 0.2;
      bowl.current.scale.setScalar(Math.max(0.001, (0.7 + 0.3 * arrive) * (1 - go * 0.9)));
    }
    if (stream.current) {
      stream.current.visible = pour > 0 && stop < 1;
      const top = 2.4;
      // It starts at the spout, and at the end its tail falls into the bowl.
      const high = top - (top - level) * stop;
      const low = Math.max(level, top - (top - level) * Math.min(1, pour * 5));
      const len = Math.max(0.001, high - low);
      const sway = Math.sin(time * 2.1) * 0.004;
      stream.current.scale.set(1 - stop * 0.5, len, 1 - stop * 0.5);
      stream.current.position.set(sway, low + len / 2, 0);
    }
    if (pool.current) {
      pool.current.visible = fill > 0;
      const r = bowlRadius(level) * 0.985;
      const ring = 1 + Math.sin(time * 5) * 0.004;
      pool.current.scale.set(r * ring, 1, r * ring);
      pool.current.position.y = level;
    }
    // Stage 3: the layers. Stage 4: the glaze is poured over them, then come the decorations.
    reveal.current.layers = span(p, 0.4, 0.6) * layerCount;
    reveal.current.coating = span(p, 0.605, 0.705);
    reveal.current.toppings = span(p, 0.695, 0.81);
    // Stage 5: a slice is cut and served.
    reveal.current.open = smooth(span(p, 0.86, 0.97));
    if (glaze.current) {
      const on = span(p, 0.585, 0.62);
      const off = span(p, 0.672, 0.7);
      glaze.current.visible = on > 0 && off < 1;
      const top = H + 2.6;
      const high = top - (top - H) * off;
      const low = Math.max(H, top - (top - H) * Math.min(1, on * 1.6));
      const len = Math.max(0.001, high - low);
      glaze.current.scale.set(1 - off * 0.4, len, 1 - off * 0.4);
      glaze.current.position.set(Math.sin(time * 1.7) * 0.012, low + len / 2, Math.cos(time * 1.3) * 0.012);
    }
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
            <IngredientMesh it={it} seed={i + 1} />
          </group>
        ))}
      </group>
      <mesh ref={stream} material={chocolate} castShadow>
        <cylinderGeometry args={[0.03, 0.021, 1, 20, 1, true]} />
      </mesh>
      {poured ? (
        <mesh ref={glaze} material={plainMaterial(poured, { roughness: 0.1, clearcoat: 1 })} castShadow>
          <cylinderGeometry args={[0.05, 0.034, 1, 24, 1, true]} />
        </mesh>
      ) : null}
      <group ref={bowl}>
        <mesh geometry={bowlShape} material={plainMaterial("#EDB4C2", { roughness: 0.2, clearcoat: 0.7, thin: true })} castShadow receiveShadow />
        <mesh ref={pool} material={chocolate} receiveShadow geometry={poolShape} />
      </group>
    </>
  );
}

/** The camera of the small stage: it circles a little, then turns to look straight into the cut. */
function Circling({ progress, spec }: { progress: MutableRefObject<number>; spec: CakeSpec }) {
  const { camera, invalidate } = useThree();
  const base = useRef<{ dist: number; target: THREE.Vector3 } | null>(null);
  const H = specHeight(spec);
  useFrame(() => {
    const p = progress.current;
    if (!base.current) base.current = { dist: camera.position.length(), target: new THREE.Vector3(0, H * 0.42, 0) };
    const turn = smooth(span(p, 0.8, 1));
    const az = THREE.MathUtils.degToRad(70 - 28 * turn - 14 * (1 - span(p, 0, 0.8)));
    const el = THREE.MathUtils.degToRad(30 - 8 * turn);
    const d = base.current.dist * (1.08 - 0.12 * turn);
    camera.position.set(Math.cos(az) * Math.cos(el) * d, base.current.target.y + Math.sin(el) * d, Math.sin(az) * Math.cos(el) * d);
    camera.lookAt(base.current.target);
    invalidate();
  });
  return null;
}

/** The story on a small transparent stage beside the words. The Rose themes show it as a film (Film.tsx). */
export default memo(function StoryScene({ spec, look, label, progress, className, onReady }: { spec: CakeSpec; look: StageLook; label: string; progress: MutableRefObject<number>; className?: string; onReady?: () => void }) {
  const reveal = useRef<Reveal>({ layers: 0, coating: 0, toppings: 0, open: 1 });
  const layerCount = spec.tiers.reduce((n, t) => n + t.layers.length, 0);
  return (
    <Stage spec={spec} look={look} label={label} reveal={reveal} continuous className={className} onReady={onReady} zoom={1.25}>
      <Making progress={progress} reveal={reveal} spec={spec} layerCount={layerCount} />
      <Circling progress={progress} spec={spec} />
    </Stage>
  );
});
