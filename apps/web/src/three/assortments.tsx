"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { macaronFillingGeometry, macaronShellsGeometry, shavingGeometry, swirlGeometry, truffleGeometry } from "./garnish";
import { coatGeometry, gridGeometry, layerGeometry, seeded, slabGeometry } from "./geometry";
import { coatingMaterial, layerMaterial, metalMaterial, plainMaterial } from "./materials";
import type { CakeSpec } from "./spec";
import { Garnish, Piece, type Surface } from "./toppings";
import { DomeCake } from "./dome";
import { StageProp } from "./props";

/*
 * Small pastries shown as arrangements: three cupcakes, a tower of macarons, a box of truffles…
 * Colours come from the product's recipe layers and flavours.
 */

type P3 = [number, number, number];

const pick = (list: string[], i: number, fallback: string) => list[i % Math.max(1, list.length)] ?? fallback;

/**
 * Place a piece by where it should appear from the default camera (42° from the cut): `across` moves
 * it left or right on screen, `depth` towards (+) or away from (−) the viewer.
 */
const AZ = (42 * Math.PI) / 180;
function at(across: number, depth: number, y = 0): P3 {
  const right = [Math.sin(AZ), -Math.cos(AZ)];
  const toward = [Math.cos(AZ), Math.sin(AZ)];
  return [right[0]! * across + toward[0]! * depth, y, right[1]! * across + toward[1]! * depth];
}

const TAU = Math.PI * 2;
const GOLD = "#E2B85C";
const PASTEL = ["#F0A9B8", "#BCCB95", "#F6E3A6", "#CFB6E0", "#FBF3EA"];
const round = (radius: number, y: number): Surface => ({ outline: "round", radius, y, cut: false });

/** Shapes shared by every piece of their kind, made once. */
const shapes = new Map<string, THREE.BufferGeometry>();
function shape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = shapes.get(key);
  if (hit) return hit;
  const g = make();
  shapes.set(key, g);
  return g;
}

/** Pleated paper, wider at the top. */
const linerGeometry = () =>
  shape("liner", () =>
    gridGeometry(
      336,
      12,
      (u, v) => {
        const a = (1 - u) * TAU;
        const pleat = 1 + (Math.abs(((u * 42) % 1) - 0.5) * 2 - 0.5) * 0.055;
        const r = (0.265 + 0.095 * v) * pleat;
        return [Math.cos(a) * r, v * 0.37, Math.sin(a) * r];
      },
      { wrap: true },
    ),
  );

/** The baked dome that rises over the paper. */
const muffinGeometry = () =>
  shape("muffin", () =>
    gridGeometry(
      64,
      14,
      (u, v) => {
        const a = (1 - u) * TAU;
        const t = (v * Math.PI) / 2;
        const r = 0.375 * Math.max(0, Math.cos(t)) ** 0.8;
        return [Math.cos(a) * r, 0.345 + Math.sin(t) * 0.13, Math.sin(a) * r];
      },
      { wrap: true },
    ),
  );

function Cupcake({ position, sponge, frosting, topping, seed, rot = 0 }: { position: P3; sponge: string; frosting: string; topping?: string; seed: number; rot?: number }) {
  const strewn = useMemo(() => [{ model: "sprinkles", count: 60, size: 2.4 }], []);
  const surface = useMemo(() => round(0.3, 0.56), []);
  const fruit = topping && topping !== "sprinkles" ? topping : undefined;
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <mesh geometry={linerGeometry()} material={plainMaterial("#F6E7DC", { roughness: 0.75, thin: true })} castShadow receiveShadow />
      <mesh geometry={muffinGeometry()} material={layerMaterial("biscuit", sponge)} castShadow receiveShadow />
      <mesh geometry={swirlGeometry()} material={coatingMaterial("buttercream", frosting)} scale={0.325} position={[0, 0.38, 0]} castShadow receiveShadow />
      {topping === "sprinkles" ? <Garnish toppings={strewn} surface={surface} seed={seed} decorColor={GOLD} /> : null}
      {fruit ? (
        <>
          <Piece model={fruit} position={[0.015, 0.87, 0]} size={0.12} seed={seed} rotation={fruit === "raspberry" ? [0.12, seed, 0.1] : undefined} />
          <Piece model="leaf" position={[-0.02, 0.86, -0.02]} size={0.085} seed={seed + 2} rotation={[-0.35, 2.4 + seed, 0]} />
        </>
      ) : null}
      {!topping ? <Piece model="curl" position={[0.03, 0.82, 0.02]} size={0.1} seed={seed} rotation={[0.3, 0.8 + seed, 0.35]} /> : null}
    </group>
  );
}

/** A macaron, turning around its own middle. */
function Macaron({ position, shell, filling, rot, size = 0.3 }: { position: P3; shell: string; filling: string; rot: P3; size?: number }) {
  return (
    <group position={position} rotation={rot} scale={size}>
      <mesh geometry={macaronShellsGeometry()} material={plainMaterial(shell, { roughness: 0.6, grain: "cream" })} position={[0, -0.73, 0]} castShadow receiveShadow />
      <mesh geometry={macaronFillingGeometry()} material={layerMaterial("cream", filling)} position={[0, -0.73, 0]} castShadow receiveShadow />
    </group>
  );
}

/** A fried bun: plump, with the pale line around its middle drawn in a little. */
const bunGeometry = () =>
  shape("bun", () => {
    const band = (v: number, w: number) => Math.exp(-(((Math.PI * (1 - v) - Math.PI / 2) / w) ** 2));
    const brown = new THREE.Color("#ffffff");
    const pale = new THREE.Color(1.25, 1.75, 2.6);
    return gridGeometry(
      80,
      40,
      (u, v) => {
        const a = (1 - u) * TAU;
        const p = Math.PI * (1 - v);
        const r = Math.max(0, Math.sin(p)) ** 0.72 * 0.43 * (1 - 0.045 * band(v, 0.16)) * (1 + 0.012 * Math.sin(a * 5 + p * 3));
        return [Math.cos(a) * r, 0.22 + Math.cos(p) * 0.22, Math.sin(a) * r];
      },
      { wrap: true, color: (_, v) => brown.clone().lerp(pale, band(v, 0.26)) },
    );
  });

function Doughnut({ position, dough, filling, pistachio, seed }: { position: P3; dough: string; filling: string; pistachio: boolean; seed: number }) {
  const toppings = useMemo(() => (pistachio ? [{ model: "pistachio", count: 70, where: "all" as const, size: 1.5 }] : [{ model: "goldleaf", count: 2, size: 1.2 }]), [pistachio]);
  const surface = useMemo(() => round(0.3, 0.42), []);
  const crust = useMemo(() => `#${new THREE.Color(dough).lerp(new THREE.Color("#A85512"), 0.6).getHexString()}`, [dough]);
  return (
    <group position={position}>
      <mesh geometry={bunGeometry()} material={plainMaterial(crust, { roughness: 0.55, painted: true, grain: "cream" })} castShadow receiveShadow />
      <mesh geometry={bunGeometry()} scale={[1.006, 1.006, 1.006]} material={plainMaterial("#FFFFFF", { roughness: 1, transparent: true, opacity: 0.2, grain: "dust" })} />
      {/* The cream it was filled with, showing at the top. */}
      <Piece model="kiss" position={[0, 0.41, 0]} size={0.2} color={filling} seed={seed} />
      <Garnish toppings={toppings} surface={surface} seed={seed} decorColor={GOLD} />
    </group>
  );
}

function Brownie({ position, rot, base, top, layer, seed }: { position: P3; rot: number; base: string; top: string; layer?: string; seed: number }) {
  const body = shape("brownie", () => layerGeometry("square", 0.38, 0.3, false, 3, true, true, 0.02));
  const cap = shape("brownie-cap", () => slabGeometry("square", 0.385, 0.035, false, 0.012));
  const toppings = useMemo(
    () =>
      layer
        ? [{ model: "halva", count: 22, size: 1.5 }, { model: "pistachio", count: 24, where: "all" as const, size: 1.3 }]
        : [{ model: "nibs", count: 40, size: 1.6 }, { model: "goldleaf", count: 3, size: 1.2 }],
    [layer],
  );
  const y = layer ? 0.375 : 0.335;
  const surface = useMemo<Surface>(() => ({ outline: "square", radius: 0.34, y, cut: false }), [y]);
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <mesh geometry={body} material={layerMaterial("sponge", base)} castShadow receiveShadow />
      {layer ? <mesh geometry={cap} material={layerMaterial("cream", layer)} position={[0, 0.3, 0]} castShadow receiveShadow /> : null}
      <mesh geometry={cap} material={plainMaterial(top, { roughness: 0.32, clearcoat: 0.5 })} position={[0, layer ? 0.34 : 0.3, 0]} castShadow receiveShadow />
      <Garnish toppings={toppings} surface={surface} seed={seed} decorColor={GOLD} />
    </group>
  );
}

function cookie(seed: number) {
  const r = seeded(31 + seed);
  const chunks = Array.from({ length: 11 }, () => {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * 0.34;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.045 + r() * 0.035, t: r() * 6 };
  });
  const k = seed * 1.3;
  const geometry = gridGeometry(
    110,
    34,
    (u, v) => {
      const a = (1 - u) * TAU;
      const edge = 0.46 * (1 + 0.022 * Math.sin(a * 5 + k) + 0.014 * Math.sin(a * 11 - k));
      // Flat underneath, a rounded rim, then the cracked top, lower in the middle.
      if (v < 0.15) {
        const under = edge * (0.2 + (v / 0.15) * 0.76);
        return [Math.cos(a) * under, 0, Math.sin(a) * under];
      }
      const t = (v - 0.15) / 0.85;
      const rim = Math.min(1, t / 0.2);
      const r1 = Math.max(1e-4, t < 0.2 ? edge * (0.96 + 0.04 * Math.sin(rim * Math.PI * 0.5)) : edge * (1 - (t - 0.2) / 0.8));
      const x = Math.cos(a) * r1;
      const z = Math.sin(a) * r1;
      const d = r1 / edge;
      const cracks = 0.012 * Math.max(0, Math.sin(x * 17 + Math.sin(z * 13 + k) * 2)) ** 8 + 0.01 * Math.max(0, Math.sin(z * 19 + Math.sin(x * 11 - k) * 2)) ** 8;
      const height = t < 0.2 ? Math.sin(rim * Math.PI * 0.5) * 0.075 : 0.075 + 0.014 * Math.sin((1 - d) * 4);
      return [x, Math.max(0, height - cracks * rim + 0.006 * Math.sin(d * 24) * d * rim), z];
    },
    { wrap: true, color: (_, v) => new THREE.Color("#ffffff").lerp(new THREE.Color("#b06a34"), Math.max(0, 1 - Math.max(0, v - 0.15) * 3.2) * 0.7) },
  );
  return { geometry, chunks };
}

function Cookie({ position, rot, dough, chunk, pistachio, seed }: { position: P3; rot: P3; dough: string; chunk: string; pistachio: boolean; seed: number }) {
  const { geometry, chunks } = useMemo(() => cookie(seed), [seed]);
  return (
    <group position={position} rotation={rot}>
      <mesh geometry={geometry} material={plainMaterial(dough, { roughness: 0.85, painted: true, grain: "bake" })} castShadow receiveShadow />
      {chunks.map((c, i) => (
        <mesh key={i} position={[c.x, 0.078, c.z]} rotation={[c.t * 0.1, c.t, c.t * 0.07]} scale={[c.s * 1.25, c.s * 0.55, c.s]} material={plainMaterial(chunk, { roughness: 0.22, clearcoat: 0.5 })} castShadow>
          <dodecahedronGeometry args={[1, 0]} />
        </mesh>
      ))}
      {pistachio ? chunks.slice(0, 8).map((c, i) => <Piece key={i} model="kernel" position={[c.z * 0.95, 0.07, -c.x * 0.95]} size={0.05} seed={i + seed} />) : null}
    </group>
  );
}

function baklava(seed: number) {
  const outline = (k: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.31 * k);
    s.lineTo(0.215 * k, 0);
    s.lineTo(0, 0.31 * k);
    s.lineTo(-0.215 * k, 0);
    s.closePath();
    return s;
  };
  const r = seeded(seed * 5 + 1);
  const leaf = (y: number, k: number, h: number) => {
    const g = new THREE.ExtrudeGeometry(outline(k), { depth: h, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.rotateY((r() - 0.5) * 0.05);
    g.translate((r() - 0.5) * 0.008, y, (r() - 0.5) * 0.008);
    return g;
  };
  return {
    leaves: [0, 1, 2, 3].map((i) => leaf(i * 0.017, 1, 0.009)).concat([0, 1, 2, 3, 4].map((i) => leaf(0.15 + i * 0.017, 1 - i * 0.008, 0.009))),
    nuts: leaf(0.07, 0.975, 0.078),
  };
}

/** One piece of baklava: many thin leaves of pastry, ground pistachio inside and on top. */
function Diamond({ position, rot, seed }: { position: P3; rot: number; seed: number }) {
  const { leaves, nuts } = useMemo(() => baklava(seed), [seed]);
  const toppings = useMemo(() => [{ model: "pistachio", count: 34, where: "all" as const, size: 1.6 }], []);
  const surface = useMemo(() => round(0.11, 0.232), []);
  return (
    <group position={position} rotation={[0, rot, 0]}>
      {leaves.map((g, i) => (
        <mesh key={i} geometry={g} material={plainMaterial(i > 6 ? "#CE8429" : "#E6B25C", { roughness: 0.3, clearcoat: 0.55, grain: "bake" })} castShadow receiveShadow />
      ))}
      <mesh geometry={nuts} material={layerMaterial("praline", "#93A945")} castShadow receiveShadow />
      <Garnish toppings={toppings} surface={surface} seed={seed} decorColor={GOLD} />
    </group>
  );
}

const maamoulGeometry = () =>
  shape("maamoul", () => {
    const edge = new THREE.Color("#d9a35e");
    const white = new THREE.Color("#ffffff");
    return gridGeometry(
      168,
      44,
      (u, v) => {
        const a = (1 - u) * TAU;
        const t = (v * Math.PI) / 2;
        const d = Math.max(0, Math.cos(t));
        const petals = 0.02 * Math.abs(Math.cos(a * 8)) ** 0.6 * Math.min(1, d * 1.6) * (d > 0.35 ? 1 : 0.4);
        const rings = -0.012 * Math.exp(-(((d - 0.42) / 0.04) ** 2)) - 0.01 * Math.exp(-(((d - 0.8) / 0.03) ** 2));
        const r = 0.31 * d ** 0.6 + petals;
        return [Math.cos(a) * r, Math.sin(t) ** 0.9 * 0.2 + rings + petals * 0.5, Math.sin(a) * r];
      },
      { wrap: true, color: (_, v) => edge.clone().lerp(white, Math.min(1, v * 2.2)) },
    );
  });

/** A ma'amoul pressed in a carved mould: a domed biscuit with petals and rings, dusted with sugar. */
function Maamoul({ position, seed }: { position: P3; seed: number }) {
  return (
    <group position={position} rotation={[0, seed, 0]}>
      <mesh geometry={maamoulGeometry()} material={plainMaterial("#F3DDB4", { roughness: 0.9, painted: true, grain: "cream" })} castShadow receiveShadow />
      <mesh geometry={maamoulGeometry()} scale={[1.004, 1.012, 1.004]} material={plainMaterial("#FFFFFF", { roughness: 1, transparent: true, opacity: 0.15, grain: "dust" })} />
    </group>
  );
}

function Truffle({ position, color, cocoa, seed }: { position: P3; color: string; cocoa: boolean; seed: number }) {
  return (
    <mesh
      geometry={truffleGeometry()}
      position={position}
      rotation={[0, seed, 0]}
      scale={0.175}
      material={plainMaterial(color, cocoa ? { roughness: 0.95, grain: "velvet" } : { roughness: 0.18, clearcoat: 0.8 })}
      castShadow
      receiveShadow
    />
  );
}

const loopGeometry = (side: 1 | -1) =>
  shape(`loop${side}`, () =>
    gridGeometry(40, 8, (u, v) => {
      const a = u * TAU;
      const w = (v - 0.5) * 0.13 * (1 - 0.35 * Math.cos(a));
      return [side * (0.02 + 0.2 * (1 - Math.cos(a))), 0.02 + 0.085 * Math.sin(a) + 0.03 * (1 - Math.cos(a)), w + side * 0.06 * Math.sin(a * 0.5)];
    }),
  );

function GiftBox({ children, color = "#F4C3CF", inside = "#FFF3EF", ribbon = "#A8174F" }: { children?: React.ReactNode; color?: string; inside?: string; ribbon?: string }) {
  const W = 2.1;
  const D = 1.5;
  const H = 0.3;
  const t = 0.028;
  const paper = plainMaterial(color, { roughness: 0.5 });
  const satin = plainMaterial(ribbon, { roughness: 0.26, clearcoat: 0.5, thin: true });
  return (
    <group>
      <mesh position={[0, t / 2, 0]} material={plainMaterial(inside, { roughness: 0.8 })} receiveShadow castShadow>
        <boxGeometry args={[W, t, D]} />
      </mesh>
      {[
        [0, H / 2, -D / 2, W, H, t],
        [0, H / 2, D / 2, W, H, t],
        [-W / 2, H / 2, 0, t, H, D],
        [W / 2, H / 2, 0, t, H, D],
      ].map(([x, y, z, w, h, d], i) => (
        <mesh key={i} position={[x!, y!, z!]} material={paper} castShadow receiveShadow>
          <boxGeometry args={[w!, h!, d!]} />
        </mesh>
      ))}
      {/* Lid leaning behind, with its ribbon and bow. */}
      <group position={[0, 0.66, -D / 2 - 0.2]} rotation={[-0.28, 0, 0]}>
        <mesh material={paper} castShadow receiveShadow>
          <boxGeometry args={[W + 0.06, D * 0.86, 0.06]} />
        </mesh>
        <mesh position={[0, 0, 0.034]} material={satin} receiveShadow>
          <boxGeometry args={[0.13, D * 0.865, 0.006]} />
        </mesh>
        <mesh position={[0, 0, 0.034]} material={satin} receiveShadow>
          <boxGeometry args={[W + 0.065, 0.13, 0.006]} />
        </mesh>
        <group position={[0, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} scale={1.25}>
          <mesh geometry={loopGeometry(1)} material={satin} castShadow receiveShadow />
          <mesh geometry={loopGeometry(-1)} material={satin} castShadow receiveShadow />
          <mesh position={[0, 0.04, 0]} scale={[0.055, 0.045, 0.06]} material={satin} castShadow>
            <sphereGeometry args={[1, 20, 14]} />
          </mesh>
        </group>
      </group>
      {children}
    </group>
  );
}

const cupGeometry = () =>
  shape("cup", () =>
    gridGeometry(
      200,
      4,
      (u, v) => {
        const a = (1 - u) * TAU;
        const r = (0.155 + 0.05 * v) * (1 + (Math.abs(((u * 25) % 1) - 0.5) * 2 - 0.5) * 0.07);
        return [Math.cos(a) * r, v * 0.09, Math.sin(a) * r];
      },
      { wrap: true },
    ),
  );

/** A sweet in its little paper cup. */
function Cup({ position, children }: { position: P3; children: React.ReactNode }) {
  return (
    <group position={position}>
      <mesh geometry={cupGeometry()} material={plainMaterial("#FFF7F2", { roughness: 0.7, thin: true })} castShadow receiveShadow />
      {children}
    </group>
  );
}

/** The twelve places of a gift box, four across and three deep. */
const places: P3[] = Array.from({ length: 12 }, (_, i) => [-0.76 + (i % 4) * 0.507, 0.03, -0.47 + Math.floor(i / 4) * 0.47]);

/** A porcelain cake stand. */
const standGeometry = () =>
  shape("stand", () => {
    const rows: [number, number][] = [[0.001, 0], [0.42, 0], [0.43, 0.02], [0.3, 0.05], [0.12, 0.11], [0.07, 0.22], [0.075, 0.42], [0.13, 0.58], [0.3, 0.66], [0.82, 0.69], [0.87, 0.72], [0.88, 0.755], [0.86, 0.76], [0.83, 0.735], [0.001, 0.735]];
    const curve = new THREE.CatmullRomCurve3(rows.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "catmullrom", 0.2);
    return new THREE.LatheGeometry(curve.getPoints(90).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y)), 96);
  });

type Laid = [model: string, across: number, depth: number, size: number, up?: number, turn?: P3, color?: string];

/** A few of each flavour's ingredients, laid out as for a photograph. */
const INGREDIENTS: Record<string, Laid[]> = {
  "dark-chocolate": [["bar", -0.12, -0.2, 0.42, 0, [0, 0.5, 0]], ["bar", 0.06, -0.02, 0.4, 0.15, [0.05, 1.1, 0.04]], ["curl", 0.35, 0.42, 0.17], ["curl", -0.35, 0.46, 0.15], ["crisp", 0.02, 0.6, 0.06], ["crisp", 0.17, 0.55, 0.045], ["goldleaf", 0.1, 0.02, 0.09, 0.28]],
  "milk-chocolate": [["bar", 0.1, -0.2, 0.42, 0, [0, 0.9, 0], "#6B3A1C"], ["bar", -0.1, 0, 0.4, 0.15, [0.04, 0.3, 0.05], "#6B3A1C"], ["curl", -0.36, 0.44, 0.17, 0, undefined, "#70401F"], ["curl", 0.3, 0.5, 0.15, 0, undefined, "#70401F"], ["truffle", 0.48, 0.12, 0.15]],
  vanilla: [["flower", -0.05, -0.02, 0.5, 0.1, [0.5, 0.75, 0], "#FFF3D6"], ["pod", 0, 0.42, 0.22, 0, [0, 0.95, 0]], ["pod", 0.1, 0.56, 0.2, 0, [0, 0.62, 0]]],
  pistachio: [["kernel", -0.3, -0.1, 0.2], ["kernel", 0.06, -0.22, 0.21], ["kernel", 0.36, 0.02, 0.19], ["kernel", -0.06, 0.16, 0.2], ["kernel", -0.42, 0.28, 0.18], ["kernel", 0.28, 0.36, 0.19], ["kernel", 0.02, -0.04, 0.19, 0.18], ["pistachio", -0.16, 0.48, 0.06], ["pistachio", 0.06, 0.52, 0.05], ["pistachio", 0.5, 0.36, 0.05]],
  strawberry: [["strawberry", -0.26, -0.12, 0.3], ["strawberry", 0.3, -0.16, 0.27], ["strawberry-half", 0.04, 0.3, 0.3], ["leaf", -0.42, 0.3, 0.17]],
  raspberry: [["raspberry", -0.28, -0.08, 0.24], ["raspberry", 0.2, -0.18, 0.25], ["raspberry", 0, 0.26, 0.25], ["raspberry", 0.46, 0.16, 0.21], ["leaf", -0.34, 0.26, 0.2], ["petal", 0.3, 0.5, 0.11]],
  caramel: [["cube", -0.22, -0.14, 0.2, 0, [0, 0.3, 0]], ["cube", 0.24, -0.2, 0.2, 0, [0, 0.9, 0]], ["cube", 0.02, 0.22, 0.19, 0, [0, 1.3, 0]], ["cube", 0.02, -0.12, 0.19, 0.4, [0, 0.65, 0.04]], ["crisp", 0.36, 0.26, 0.06, 0, undefined, "#B4601A"], ["crisp", -0.3, 0.34, 0.05, 0, undefined, "#B4601A"], ["goldleaf", 0.02, -0.12, 0.07, 0.79]],
  coconut: [["truffle", -0.22, -0.06, 0.25], ["truffle", 0.26, -0.14, 0.24], ["truffle", 0.06, 0.28, 0.24]],
  hazelnut: [["hazelnut", -0.28, -0.12, 0.2], ["hazelnut", 0.12, -0.22, 0.21], ["hazelnut", 0.42, 0.04, 0.18], ["hazelnut", -0.06, 0.18, 0.2], ["hazelnut", 0.3, 0.34, 0.17], ["hazelnut", -0.4, 0.24, 0.17], ["hazelnut", 0.02, -0.04, 0.18, 0.3]],
  coffee: [["bean", -0.3, -0.16, 0.19], ["bean", 0.08, -0.26, 0.19], ["bean", 0.4, -0.08, 0.18], ["bean", -0.1, 0.06, 0.19], ["bean", 0.24, 0.16, 0.19], ["bean", -0.42, 0.18, 0.17], ["bean", 0, 0.38, 0.18], ["bean", 0.42, 0.36, 0.16], ["bean", 0.06, -0.06, 0.18, 0.15], ["bean", -0.2, -0.04, 0.17, 0.13]],
  lemon: [["lemon", -0.22, -0.12, 0.33, 0.32, [1.05, 0.7, 0]], ["lemon", 0.26, -0.06, 0.31, 0.3, [1.12, 1, 0.1]], ["lemon", 0.04, 0.34, 0.29, 0, [0.04, 0.4, 0]], ["leaf", 0.46, 0.26, 0.18], ["leaf", -0.42, 0.24, 0.17]],
  "red-velvet": [["sponge", -0.16, -0.12, 0.25, 0, [0, 0.4, 0]], ["sponge", 0.26, 0.08, 0.22, 0, [0, 1.2, 0]], ["kiss", -0.16, -0.12, 0.2, 0.5, undefined, "#FBF1E2"], ["kiss", 0.26, 0.08, 0.17, 0.44, undefined, "#FBF1E2"], ["crumbs", -0.04, 0.4, 0.06], ["crumbs", 0.1, 0.46, 0.05], ["crumbs", -0.3, 0.34, 0.05]],
};

const SHAVED = [{ model: "coconut", count: 170, size: 1.25 }];
const FLAKES = { outline: "round", radius: 0.62, y: 0, cut: false } as const;

/** The shavings a coconut truffle was rolled in, lying every way round the ball. */
function Shaved({ position, size, seed }: { position: P3; size: number; seed: number }) {
  const spots = useMemo(() => {
    const r = seeded(seed * 17 + 5);
    return Array.from({ length: 110 }, () => {
      const y = r() * 1.7 - 0.7;
      const a = r() * TAU;
      const q = Math.sqrt(Math.max(0, 1 - y * y));
      const out = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * TAU));
      return { at: out.multiplyScalar(size * 0.97), turn, k: 0.055 + r() * 0.04 };
    });
  }, [size, seed]);
  return (
    <group position={position}>
      {spots.map((s, i) => (
        <mesh key={i} geometry={shavingGeometry()} material={plainMaterial("#FDFAF3", { roughness: 0.7, thin: true })} position={s.at} quaternion={s.turn} scale={s.k} castShadow receiveShadow />
      ))}
    </group>
  );
}

function StillLife({ of }: { of: NonNullable<CakeSpec["still"]> }) {
  if ("prop" in of) return <StageProp name={of.prop} />;
  if ("piece" in of) return of.piece === "macaron" ? <Macaron position={[0, 0.22, 0]} rot={[0.5, AZ, 0.42]} shell={of.color ?? PASTEL[0]!} filling="#FBEBD3" /> : <Piece model={of.piece} position={[0, 0, 0]} size={0.3} color={of.color} seed={2} />;
  const white = of.flavour === "coconut";
  return (
    <group>
      {white ? INGREDIENTS.coconut!.map(([, across, depth, size], i) => <Shaved key={`s${i}`} position={at(across, depth, size)} size={size} seed={i} />) : null}
      {(INGREDIENTS[of.flavour] ?? []).map(([model, across, depth, size, up, turn, color], i) => (
        <Piece key={i} model={model} position={at(across, depth, up ?? 0)} size={size} rotation={turn} color={white ? "#FFFFFF" : color} seed={i + 3} />
      ))}
      {white ? <Garnish toppings={SHAVED} surface={FLAKES} seed={4} decorColor={GOLD} /> : null}
    </group>
  );
}

export function Assortment({ spec, seed }: { spec: CakeSpec; seed: number }) {
  const pal = spec.palette;
  const r = seeded(seed + 3);
  switch (spec.assortment) {
    case "still":
      return spec.still ? <StillLife of={spec.still} /> : null;
    case "cupcakes": {
      const sponge = pick(pal, 0, "#E8CF9C");
      const frosting = spec.coatColor ?? pal[pal.length - 1] ?? "#F2C4CC";
      const topping = spec.toppings[0]?.model;
      return (
        <group>
          <Cupcake position={at(-0.5, -0.2)} sponge={sponge} frosting={frosting} topping={topping} seed={1} rot={0.4} />
          <Cupcake position={at(0.52, -0.3)} sponge={sponge} frosting={frosting} topping={topping} seed={2} rot={1.3} />
          <Cupcake position={at(0.02, 0.45)} sponge={sponge} frosting={frosting} topping={topping} seed={3} rot={2.1} />
        </group>
      );
    }
    case "domes": {
      const piece = spec.piece;
      if (!piece) return null;
      const domes: { p: P3; cut: boolean }[] = [
        { p: at(-0.55, -0.25), cut: false },
        { p: at(0.55, -0.3), cut: false },
        { p: at(0, 0.4), cut: true },
      ];
      return (
        <group>
          {domes.map((d, i) => (
            <group key={i} position={d.p} scale={0.5}>
              <DomeCake tier={piece} cut={d.cut} seed={i + 1} />
            </group>
          ))}
        </group>
      );
    }
    case "macarons": {
      const shells = pal.length >= 2 ? [pal[0]!, ...PASTEL.slice(1)] : PASTEL;
      const fill = pick(pal, 1, "#B0213A");
      const color = (i: number) => shells[i % shells.length]!;
      // A pyramid, as in a patisserie window: four, three, two and one.
      const pieces: { pos: P3; rot: P3; c: string }[] = [];
      for (let row = 0; row < 4; row++) {
        const n = 4 - row;
        for (let i = 0; i < n; i++) {
          const k = row * 5 + i;
          pieces.push({ pos: at((i - (n - 1) / 2) * 0.625 + 0.015 * Math.sin(k * 3), -0.25 + 0.02 * Math.cos(k * 5), 0.22 + row * 0.425), rot: [0.035 * Math.sin(k * 7), k * 1.1, 0.035 * Math.cos(k * 4)], c: color(i + row * 2) });
        }
      }
      pieces.push({ pos: at(0.42, 0.42, 0.285), rot: [0, AZ + 0.25, 1.22], c: color(3) }, { pos: at(-0.5, 0.45, 0.22), rot: [0, 1.4, 0], c: color(0) });
      return (
        <group>
          {pieces.map((m, i) => (
            <Macaron key={i} position={m.pos} rot={m.rot} shell={m.c} filling={i % 2 ? "#FBEBD3" : fill} />
          ))}
          <Piece model="raspberry" position={at(0.02, 0.62)} size={0.11} seed={4} />
          <Piece model="raspberry" position={at(0.86, 0.5)} size={0.105} seed={9} />
          <Piece model="leaf" position={at(0.14, 0.55)} size={0.13} seed={2} />
        </group>
      );
    }
    case "doughnuts": {
      const dough = pick(pal, 0, "#E7B36A");
      const fill = pick(pal, 1, "#F4E2B4");
      const pistachio = spec.toppings.some((t) => t.model === "pistachio");
      return (
        <group>
          {[at(-0.48, -0.2), at(0.48, -0.3), at(0, 0.45)].map((p, i) => (
            <Doughnut key={i} position={p} dough={dough} filling={fill} pistachio={pistachio} seed={i + 1} />
          ))}
        </group>
      );
    }
    case "brownies": {
      const base = pick(pal, 0, "#2E1A12");
      const layer = spec.toppings.some((t) => t.model === "halva") ? pal[1] : undefined;
      const top = pal[pal.length - 1] ?? "#3D2418";
      return (
        <group>
          <Brownie position={at(-0.38, -0.1)} rot={0.2} base={base} top={top} layer={layer} seed={1} />
          <Brownie position={at(-0.38, -0.1, layer ? 0.4 : 0.36)} rot={0.55} base={base} top={top} layer={layer} seed={2} />
          <Brownie position={at(0.48, 0.2)} rot={-0.35} base={base} top={top} layer={layer} seed={3} />
        </group>
      );
    }
    case "cookies": {
      const pistachio = pal.includes("#A7B96A");
      const dough = pistachio ? "#DDBB7E" : "#C88C4E";
      const chunk = pistachio ? "#F8F0E2" : "#2A150D";
      return (
        <group>
          {[0, 1, 2, 3, 4].map((i) => (
            <Cookie key={i} position={at(-0.3 + Math.sin(i * 2) * 0.025, -0.1 + Math.cos(i * 3) * 0.02, i * 0.104)} rot={[0.012 * Math.sin(i * 5), i * 1.1, 0.014 * Math.cos(i * 4)]} dough={dough} chunk={chunk} pistachio={pistachio} seed={i + 1} />
          ))}
          {/* One stands against the pile, its face to the viewer. */}
          <group position={at(0.4, 0.3, 0.42)} rotation={new THREE.Euler(1.22, Math.PI / 2 - AZ - 0.3, 0, "YXZ")}>
            <Cookie position={[0, 0, 0]} rot={[0, 0.6, 0]} dough={dough} chunk={chunk} pistachio={pistachio} seed={8} />
          </group>
        </group>
      );
    }
    case "baklava": {
      const ring = (count: number, radius: number, turn: number) =>
        Array.from({ length: count }, (_, i) => {
          const a = ((i + turn) / count) * TAU + 0.2;
          return { p: [Math.sin(a) * radius, 0.045, Math.cos(a) * radius] as P3, a };
        });
      return (
        <group>
          <mesh position={[0, 0.02, 0]} material={metalMaterial("#E9C071", 0.24)} receiveShadow castShadow>
            <cylinderGeometry args={[1.16, 1.1, 0.04, 96]} />
          </mesh>
          <mesh position={[0, 0.045, 0]} rotation={[Math.PI / 2, 0, 0]} material={metalMaterial("#E9C071", 0.2)} castShadow>
            <torusGeometry args={[1.15, 0.022, 16, 120]} />
          </mesh>
          {/* A star of diamonds on a brass tray. */}
          {[...ring(8, 0.36, 0), ...ring(8, 0.78, 0.5)].map((d, i) => (
            <Diamond key={i} position={d.p} rot={d.a} seed={i + 1} />
          ))}
          <Diamond position={[0, 0.26, 0]} rot={0.9} seed={40} />
        </group>
      );
    }
    case "maamoul": {
      // Seven around one on the plate, three more on top of them.
      const spots: P3[] = [
        [0, 0, 0],
        ...Array.from({ length: 7 }, (_, i): P3 => [Math.cos((i / 7) * TAU) * 0.72, 0, Math.sin((i / 7) * TAU) * 0.72]),
        ...Array.from({ length: 3 }, (_, i): P3 => [Math.cos(i * 2.1) * 0.34, 0.19, Math.sin(i * 2.1) * 0.34]),
      ];
      return (
        <group>
          {spots.map((p, i) => (
            <Maamoul key={i} position={p} seed={i} />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <Piece key={i} model="kernel" position={at(-0.5 + i * 0.28, 1.06 + 0.05 * Math.sin(i * 5))} size={0.06} seed={i + 2} />
          ))}
        </group>
      );
    }
    case "truffles":
      return (
        <GiftBox>
          {places.map((p, i) => (
            <Cup key={i} position={p}>
              <Truffle position={[0, 0.02, 0]} color={["#5B3220", "#2E1A10", "#26120B"][i % 3]!} cocoa={i % 3 === 1} seed={i * 1.7} />
              {i % 3 === 2 ? <Piece model="goldleaf" position={[0, 0.35, 0]} size={0.06} seed={i} /> : null}
              {i % 3 === 0 ? <Piece model="crisp" position={[0, 0.34, 0]} size={0.032} color="#D9A441" seed={i} /> : null}
            </Cup>
          ))}
        </GiftBox>
      );
    case "table":
      return (
        <group>
          <mesh geometry={standGeometry()} material={plainMaterial("#FFF6F3", { roughness: 0.2, clearcoat: 0.8 })} castShadow receiveShadow />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * TAU;
            return <Macaron key={i} position={[Math.cos(a) * 0.56, 0.885, Math.sin(a) * 0.56]} rot={[0, a, 0]} shell={PASTEL[i % 4]!} filling="#FBEBD3" size={0.2} />;
          })}
          <Cupcake position={[0, 0.74, 0]} sponge="#E8CF9C" frosting="#F7C3CE" topping="raspberry" seed={2} />
          <Cupcake position={at(-0.95, 0.35)} sponge="#E8CF9C" frosting="#F7C3CE" topping="sprinkles" seed={4} />
          <Cupcake position={at(0.95, 0.3)} sponge="#3A2016" frosting="#7B4A2C" seed={5} />
          <Macaron position={at(0.12, 0.95, 0.145)} rot={[0, 0.4, 0]} shell="#F0A9B8" filling="#FBEBD3" size={0.2} />
          <Macaron position={at(-0.28, 0.98, 0.19)} rot={[0, AZ, 1.3]} shell="#BCCB95" filling="#FBEBD3" size={0.2} />
          <Piece model="raspberry" position={at(0.45, 0.9)} size={0.085} seed={3} />
        </group>
      );
    case "engagement": {
      // White and rose: a small cake with sugar roses on the stand, ma'amoul and petits fours beside it.
      const cake = shape("little-cake", () => coatGeometry("round", 0.4, 0.36, 0.03, false, { edge: 0.05, foot: 0, wobble: 0 }));
      const bite = shape("bite", () => slabGeometry("square", 0.185, 0.22, false, 0.03));
      const bites: [number, number, number, string, string][] = [
        [0.78, 0.42, 0.4, "#F0A3B4", "raspberry"],
        [1.08, 0.2, 0.9, "#FBF1E6", "goldleaf"],
        [1.1, 0.6, 1.3, "#3A1D12", "kernel"],
      ];
      return (
        <group>
          <mesh geometry={standGeometry()} material={plainMaterial("#FFF6F3", { roughness: 0.2, clearcoat: 0.8 })} castShadow receiveShadow />
          <mesh geometry={cake} position={[0, 0.735, 0]} material={coatingMaterial("fondant", "#FBF1EA")} castShadow receiveShadow />
          <Piece model="rose" position={at(-0.1, 0.02, 1.1)} size={0.23} color="#F4BFCB" seed={2} rotation={[0.3, 0.9, 0]} />
          <Piece model="rose" position={at(0.16, 0.06, 1.1)} size={0.19} color="#FFFFFF" seed={5} rotation={[0.4, 0.5, 0.1]} />
          <Piece model="rose" position={at(0.02, -0.18, 1.1)} size={0.2} color="#FBE3E4" seed={8} rotation={[0.1, 2, 0]} />
          <Piece model="leaf" position={at(-0.26, 0.12, 1.1)} size={0.13} seed={3} rotation={[-0.2, -1.2, 0]} />
          <Piece model="leaf" position={at(0.3, 0.1, 1.1)} size={0.12} seed={4} rotation={[-0.2, 1.7, 0]} />
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * TAU;
            return <Macaron key={i} position={[Math.cos(a) * 0.65, 0.855, Math.sin(a) * 0.65]} rot={[0, a, 0]} shell={i % 2 ? "#FBF3EA" : "#F0A9B8"} filling="#FBEBD3" size={0.165} />;
          })}
          <Maamoul position={at(-0.86, 0.46)} seed={1} />
          <Maamoul position={at(-1.16, 0.2)} seed={4} />
          <Maamoul position={at(-1.04, 0.32, 0.17)} seed={7} />
          {bites.map(([x, d, turn, coat, top], i) => (
            <group key={i} position={at(x, d)} rotation={[0, turn, 0]}>
              <mesh geometry={bite} material={coatingMaterial("glaze", coat)} castShadow receiveShadow />
              <Piece model={top} position={[0, 0.22, 0]} size={0.08} seed={i} />
            </group>
          ))}
          <Piece model="rose" position={at(-0.16, 0.92)} size={0.2} color="#F4BFCB" seed={3} rotation={[0.5, 0.8, 0]} />
          <Piece model="petal" position={at(0.2, 0.95)} size={0.09} seed={6} />
          <Piece model="petal" position={at(0.42, 0.86)} size={0.075} seed={9} />
        </group>
      );
    }
    case "box":
    default: {
      const colors = pal.length >= 3 ? [...pal.slice(0, 4), "#FBF3EA"] : PASTEL;
      const bite = shape("bite", () => slabGeometry("square", 0.185, 0.22, false, 0.03));
      return (
        <GiftBox>
          {places.map((p, i) => {
            const kind = (i + Math.floor(i / 4)) % 4;
            if (kind === 3)
              return (
                <Cup key={i} position={p}>
                  <Truffle position={[0, 0.02, 0]} color={i % 2 ? "#2E1A10" : "#5B3220"} cocoa={i % 2 === 1} seed={i} />
                  <Piece model="goldleaf" position={[0, 0.35, 0]} size={0.05} seed={i} />
                </Cup>
              );
            if (kind === 1)
              return (
                <group key={i} position={p}>
                  <mesh geometry={bite} material={coatingMaterial("glaze", i % 2 ? "#F0A3B4" : "#3A1D12")} castShadow receiveShadow />
                  <Piece model={["raspberry", "hazelnut", "kernel"][i % 3]!} position={[0, 0.22, 0]} size={0.085} seed={i} />
                </group>
              );
            return <Macaron key={i} position={[p[0], p[1] + 0.15, p[2]]} rot={[0, r() * 6, 0]} shell={colors[i % colors.length]!} filling="#FBEBD3" size={0.205} />;
          })}
        </GiftBox>
      );
    }
  }
}
