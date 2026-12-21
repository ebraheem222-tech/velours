"use client";

import { useMemo } from "react";
import { coatGeometry, dripGeometry, pouredGeometry, runDown, seeded, type Finger } from "./geometry";
import { plainMaterial } from "./materials";

/*
 * Parts of the stage set that are drawn as pictures: the glazed podium under the hero's cake and
 * the sheets of glaze that run down cards and over the edge between two sections. The glaze is grey
 * here; the stylesheets give it each flavour's colour.
 */

/** A round plinth with glaze poured over it. Its top is where a cake's gold card lies. */
export function PodiumProp({ dark }: { dark: boolean }) {
  const R = 1.2;
  const H = 0.46;
  const body = useMemo(() => coatGeometry("round", R, H, 0.05, false, { edge: 0.05, foot: 0, wobble: 0 }), []);
  const glaze = useMemo(() => dripGeometry("round", R, H, 0.05, false, 4711, 2), []);
  const foot = useMemo(() => coatGeometry("round", R * 1.035, 0.055, 0.02, false, { edge: 0.025, foot: 0, wobble: 0 }), []);
  const [stone, pour] = dark ? ["#8A2852", "#DB3F77"] : ["#FFF1F2", "#EE7FA0"];
  return (
    <group position={[0, -H - 0.016, 0]}>
      <mesh geometry={body} material={plainMaterial(stone, { roughness: 0.32, clearcoat: 0.6, depth: dark ? undefined : 0.02 })} castShadow receiveShadow />
      <mesh geometry={foot} material={plainMaterial(stone, { roughness: 0.32, clearcoat: 0.6 })} castShadow receiveShadow />
      <mesh geometry={glaze} material={plainMaterial(pour, { roughness: 0.1, clearcoat: 1, depth: 0.008 })} castShadow receiveShadow />
    </group>
  );
}

/** Glaze on an upright surface, `half` wide to each side of the middle, from y = 1 down. */
export function GlazeProp({ half, long, seed, fine }: { half: number; long: number; seed: number; fine: number }) {
  const geo = useMemo(() => {
    const r = seeded(seed);
    const fingers: Finger[] = [];
    for (let x = -half - 0.1; x < half + 0.1; ) {
      const w = 0.085 + r() * 0.055;
      fingers.push({ x: x + w, w, len: (0.36 + r() ** 1.15 * 1.25) * long });
      x += w * 2 + 0.05 + r() * 0.2;
    }
    return pouredGeometry({
      from: -half - 0.02,
      to: half + 0.02,
      columns: Math.round(half * 2 * fine),
      top: -0.1,
      bottom: 1.75 * long,
      rows: Math.round((1.75 * long + 0.1) * fine),
      reach: (x) => runDown(x, 0.2 + 0.03 * Math.sin(x * 5 + seed) + 0.015 * Math.sin(x * 13), fingers),
      fingers,
      thick: 0.07,
      soft: 0.1,
      place: (x, s, t) => [x, 1 - s, t],
    });
  }, [half, long, seed, fine]);
  return <mesh geometry={geo} material={plainMaterial("#8C8C8C", { roughness: 0.07, clearcoat: 1 })} />;
}

/** All props by name, for the picture renderer. */
export function StageProp({ name }: { name: string }) {
  if (name === "podium-light" || name === "podium-dark") return <PodiumProp dark={name === "podium-dark"} />;
  if (name === "glaze-pour") return <GlazeProp half={1} long={1} seed={33} fine={300} />;
  if (name === "glaze-edge") return <GlazeProp half={12} long={1} seed={8} fine={90} />;
  return null;
}
