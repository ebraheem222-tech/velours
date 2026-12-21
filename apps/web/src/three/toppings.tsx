"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import * as G from "./garnish";
import { inCut, pointOnTop, seeded, slabGeometry, type Part as CakePart } from "./geometry";
import { dustTexture, metalMaterial, plainMaterial } from "./materials";
import type { Outline, SpecTopping, Where } from "./spec";

/*
 * Decorations, arranged the way a pastry chef would: the large pieces are gathered in a crescent on
 * the far left of the cake, touching but not overlapping, and the small ones fall between them. The
 * quarter that is cut out stays clear, so the slice can leave without taking half a berry along.
 * Each kind of piece is one shape drawn many times (InstancedMesh): a hundred sprinkles cost one
 * draw call.
 */

export interface Surface {
  outline: Outline;
  radius: number;
  y: number;
  cut: CakePart;
  /** On a lower tier, only the ring outside the tier above is free (fraction of the radius). */
  ledge?: number;
  /** Part of a tiered cake: the flowers come further round to the front, so every ledge shows some. */
  tiered?: boolean;
}

interface Placement {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: number;
  color?: THREE.Color;
}

type Rnd = () => number;

interface Part {
  geometry: () => THREE.BufferGeometry;
  material: (color: string | undefined, decor: string) => THREE.Material;
  /** Colours picked at random, piece by piece. */
  colors?: string[] | ((color: string | undefined) => string[] | undefined);
}

interface Model {
  parts: Part[];
  /** Half the piece's width, as a share of the cake's radius. */
  size: number;
  /** Differences in size between pieces (0.2 = ±10%). */
  jitter?: number;
  where: Where;
  /** How a piece lies: tilt, turn and roll. */
  lie?: (r: Rnd) => [number, number, number];
  /** Height of the piece's middle above the cake, in its own units. */
  lift?: number;
  /** Small pieces may touch each other. */
  small?: boolean;
  /** Room it takes, if less or more than its size. */
  room?: number;
}

/** Turn about the upright axis that makes a piece face the camera (42° from the cut). */
const VIEW = (48 * Math.PI) / 180;
const any = (r: Rnd) => r() * Math.PI * 2;
const few = (r: Rnd, deg: number) => ((r() - 0.5) * 2 * deg * Math.PI) / 180;

const PASTEL = ["#EFA9B8", "#C3D59B", "#F6E3A6", "#CFB6E0", "#FBF3EA"];
const SPRINKLES = ["#F0627E", "#F8C93E", "#5FBFD8", "#FFFFFF", "#A87BE0", "#7FCB84", "#FF9A56"];

const berry = (color: string): Part => ({ geometry: G.berryGeometry, material: (c) => plainMaterial(c ?? color, { roughness: 0.2, painted: true, depth: 0.008 }) });
const chip = (k: 0 | 1 | 2, colors: string[], roughness = 0.7): Part => ({ geometry: () => G.chipGeometry(k), material: () => plainMaterial("#ffffff", { roughness }), colors });

const MODELS: Record<string, Model> = {
  raspberry: { parts: [berry("#BE0F33")], size: 0.108, where: "crescent", lie: (r) => [few(r, 22), any(r), few(r, 22)] },
  blackberry: { parts: [berry("#35142E")], size: 0.105, where: "crescent", lie: (r) => [few(r, 30), any(r), few(r, 30)] },
  blueberry: {
    parts: [{ geometry: G.blueberryGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.5, painted: true, depth: 0.01 }) }],
    size: 0.066,
    where: "crescent",
    lie: (r) => [few(r, 60), any(r), few(r, 40)],
    lift: 0.04,
  },
  strawberry: {
    parts: [{ geometry: G.strawberryGeometry, material: (c) => plainMaterial(c ?? "#ffffff", { roughness: 0.14, painted: true, depth: 0.005 }) }],
    size: 0.15,
    room: 1.15,
    where: "crescent",
    // On its side, the leaves towards the back.
    lie: (r) => [Math.PI / 2 + few(r, 16), VIEW + Math.PI + few(r, 70), few(r, 20)],
    lift: 0.92,
  },
  "strawberry-half": {
    parts: [{ geometry: G.strawberryHalfGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.16, painted: true, depth: 0.005 }) }],
    size: 0.15,
    room: 0.95,
    where: "crescent",
    // Leaning back, the cut face to the viewer, tip up.
    lie: (r) => [-0.42 + few(r, 8), VIEW + few(r, 24), Math.PI + few(r, 24)],
    lift: 0.98,
  },
  cherry: {
    parts: [
      { geometry: G.cherryGeometry, material: (c) => plainMaterial(c ?? "#5A0414", { roughness: 0.08, clearcoat: 0.5 }) },
      { geometry: G.cherryStemGeometry, material: () => plainMaterial("#5E7A35", { roughness: 0.6 }) },
    ],
    size: 0.092,
    where: "crescent",
    lie: (r) => [few(r, 12), any(r), few(r, 12)],
  },
  kiss: {
    parts: [{ geometry: () => G.kissGeometry(), material: (c) => plainMaterial(c ?? "#FBF3E6", { roughness: 0.55, depth: 0.009 }) }],
    size: 0.115,
    where: "crescent",
    lie: (r) => [few(r, 4), any(r), few(r, 4)],
  },
  meringue: {
    parts: [{ geometry: () => G.kissGeometry(true), material: () => plainMaterial("#ffffff", { roughness: 0.6, painted: true, depth: 0.008 }) }],
    size: 0.13,
    jitter: 0.25,
    where: "crescent",
    lie: (r) => [few(r, 5), any(r), few(r, 5)],
  },
  macaron: {
    parts: [
      { geometry: G.macaronShellsGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.6, grain: "cream" }), colors: (c) => (c && c.toLowerCase() !== "#ffffff" ? [c] : PASTEL) },
      { geometry: G.macaronFillingGeometry, material: () => plainMaterial("#F7E9D3", { roughness: 0.5, grain: "cream", depth: 0.02 }) },
    ],
    size: 0.155,
    room: 0.82,
    where: "crescent",
    // Standing on edge, leaning on its neighbours.
    lie: (r) => [1.12 + few(r, 12), VIEW + few(r, 50), few(r, 20)],
    lift: 0.42,
  },
  flower: {
    parts: [{ geometry: G.blossomGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.6, painted: true, thin: true, depth: 0.012 }), colors: (c) => (c ? [c, "#FFFFFF", "#FBEFE4"] : ["#F6CDD6", "#FFFFFF", "#FBEFE4"]) }],
    size: 0.17,
    jitter: 0.35,
    where: "crescent",
    lie: (r) => [0.35 + few(r, 14), VIEW + few(r, 40), few(r, 14)],
  },
  rose: {
    parts: [{ geometry: G.roseGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.55, painted: true, thin: true, depth: 0.014 }), colors: (c) => (c ? [c] : ["#F4BFCB", "#FBE3E4", "#FFFFFF"]) }],
    size: 0.2,
    jitter: 0.3,
    room: 0.95,
    where: "crescent",
    lie: (r) => [0.3 + few(r, 12), VIEW + few(r, 40), few(r, 12)],
  },
  petal: {
    parts: [{ geometry: G.petalGeometry, material: (c) => plainMaterial(c ?? "#F3A9BB", { roughness: 0.5, painted: true, thin: true, depth: 0.01 }) }],
    size: 0.075,
    jitter: 0.4,
    where: "crescent",
    small: true,
    lie: (r) => [few(r, 20), any(r), few(r, 20)],
  },
  leaf: {
    parts: [{ geometry: G.leafGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.5, painted: true, thin: true }) }],
    size: 0.15,
    jitter: 0.5,
    room: 0.5,
    where: "crescent",
    // Pointing outwards, propped up by its neighbours.
    lie: (r) => [-0.3 + few(r, 14), any(r), few(r, 22)],
    lift: 0.3,
  },
  curl: {
    parts: [{ geometry: G.curlGeometry, material: (c) => plainMaterial(c ?? "#2A140C", { roughness: 0.34, clearcoat: 0.25, thin: true }) }],
    size: 0.115,
    jitter: 0.2,
    where: "crescent",
    room: 0.9,
    lie: (r) => [0, VIEW + few(r, 65), few(r, 10)],
  },
  feather: {
    parts: [{ geometry: G.featherGeometry, material: (c) => plainMaterial(c ?? "#2A140C", { roughness: 0.3, clearcoat: 0.35, thin: true }) }],
    size: 0.17,
    jitter: 0.5,
    room: 0.42,
    where: "crescent",
    lie: (r) => [few(r, 14), VIEW + few(r, 34), few(r, 26)],
  },
  sail: {
    parts: [{ geometry: G.sailGeometry, material: (c) => plainMaterial(c ?? "#2A140C", { roughness: 0.16, clearcoat: 0.7, thin: true }) }],
    size: 0.3,
    room: 0.5,
    where: "back",
    lie: () => [0.08, VIEW, 0],
  },
  goldleaf: {
    parts: [{ geometry: G.flakeGeometry, material: (c) => metalMaterial(c ?? "#EDBE5C", 0.3) }],
    size: 0.06,
    jitter: 0.9,
    where: "crescent",
    small: true,
    lie: (r) => [few(r, 24), any(r), few(r, 24)],
  },
  pearl: { parts: [{ geometry: G.ballGeometry, material: (_, d) => metalMaterial(d, 0.25) }], size: 0.024, jitter: 0.15, where: "rim", small: true },
  crisp: { parts: [{ geometry: G.ballGeometry, material: (c) => plainMaterial(c ?? "#2C150D", { roughness: 0.2, clearcoat: 0.7 }) }], size: 0.03, jitter: 0.45, where: "crescent", small: true },
  pistachio: { parts: [chip(0, ["#9DB84A", "#B4C964", "#86A238", "#C6D583", "#7B4A5C"])], size: 0.026, jitter: 0.9, where: "rim", small: true, lie: (r) => [any(r), any(r), any(r)] },
  kernel: { parts: [{ geometry: G.kernelGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.55, painted: true }) }], size: 0.05, jitter: 0.2, where: "crescent", small: true, lie: (r) => [few(r, 30), any(r), few(r, 24)] },
  hazelnut: { parts: [{ geometry: () => G.nutGeometry(), material: () => plainMaterial("#ffffff", { roughness: 0.36, clearcoat: 0.45, painted: true }) }], size: 0.068, where: "crescent", lie: (r) => [few(r, 50), any(r), few(r, 50)] },
  chestnut: { parts: [{ geometry: () => G.nutGeometry(true), material: () => plainMaterial("#ffffff", { roughness: 0.14, clearcoat: 0.9, painted: true }) }], size: 0.15, where: "crescent", lie: (r) => [few(r, 24), any(r), few(r, 24)] },
  coconut: { parts: [{ geometry: G.shavingGeometry, material: () => plainMaterial("#FDFAF3", { roughness: 0.7, thin: true }) }], size: 0.085, jitter: 0.7, where: "all", small: true, lie: (r) => [few(r, 40), any(r), few(r, 40)] },
  sprinkles: { parts: [{ geometry: G.strandGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.35, clearcoat: 0.3 }), colors: SPRINKLES }], size: 0.019, jitter: 0.2, where: "all", small: true, lie: (r) => [few(r, 8), any(r), 0] },
  crumbs: { parts: [{ geometry: () => G.chipGeometry(1), material: (c) => plainMaterial(c ?? "#97202F", { roughness: 0.95, grain: "crumb" }) }], size: 0.026, jitter: 1.1, where: "rim", small: true, lie: (r) => [any(r), any(r), any(r)] },
  halva: { parts: [chip(2, ["#E9DAB8", "#DCC99E", "#F1E6CC"], 0.9)], size: 0.05, jitter: 0.9, where: "all", small: true, lie: (r) => [any(r), any(r), any(r)] },
  nibs: { parts: [chip(1, ["#33190F", "#4A2818", "#24110A"], 0.6)], size: 0.02, jitter: 0.9, where: "all", small: true, lie: (r) => [any(r), any(r), any(r)] },
  clementine: {
    parts: [{ geometry: () => G.citrusGeometry("orange"), material: () => plainMaterial("#ffffff", { roughness: 0.14, painted: true, depth: 0.005 }) }],
    size: 0.185,
    room: 0.8,
    where: "crescent",
    lie: (r) => [0.62 + few(r, 14), VIEW + few(r, 26), few(r, 14)],
    lift: 0.62,
  },
  lime: {
    parts: [{ geometry: () => G.citrusGeometry("lime"), material: () => plainMaterial("#ffffff", { roughness: 0.14, painted: true, depth: 0.005 }) }],
    size: 0.175,
    room: 0.8,
    where: "crescent",
    lie: (r) => [0.66 + few(r, 14), VIEW + few(r, 26), few(r, 14)],
    lift: 0.64,
  },
  fig: {
    parts: [{ geometry: G.figGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.35, clearcoat: 0.3, painted: true, depth: 0.02 }) }],
    size: 0.135,
    where: "crescent",
    lie: (r) => [0.5 + few(r, 14), VIEW + few(r, 40), few(r, 14)],
    lift: 0.12,
  },
  pomegranate: { parts: [{ geometry: G.ballGeometry, material: () => plainMaterial("#B0122E", { roughness: 0.07, clearcoat: 0.4, depth: 0.008 }) }], size: 0.03, jitter: 0.4, where: "crescent", small: true },
  truffle: { parts: [{ geometry: G.truffleGeometry, material: (c) => plainMaterial(c ?? "#2E1A10", { roughness: 0.95, grain: "velvet" }) }], size: 0.105, where: "crescent" },
  shard: { parts: [{ geometry: G.shardGeometry, material: (c) => plainMaterial(c ?? "#A04A04", { roughness: 0.05, clearcoat: 0.6 }) }], size: 0.12, jitter: 0.4, room: 0.5, where: "crescent", lie: (r) => [-0.2 + few(r, 12), VIEW + few(r, 30), few(r, 16)] },
};

/** Ingredients that lie about on their own, in the pictures of the flavours. */
Object.assign(MODELS, {
  lemon: { ...MODELS.lime!, parts: [{ ...MODELS.lime!.parts[0]!, geometry: () => G.citrusGeometry("lemon") }] },
  bean: { parts: [{ geometry: G.beanGeometry, material: () => plainMaterial("#ffffff", { roughness: 0.34, clearcoat: 0.25, painted: true }) }], size: 0.1, where: "all", lie: (r: Rnd) => [few(r, 40), any(r), few(r, 40)] },
  bar: { parts: [{ geometry: G.barGeometry, material: (c: string | undefined) => plainMaterial(c ?? "#2A130A", { roughness: 0.28, clearcoat: 0.3 }) }], size: 0.3, where: "all" },
  cube: { parts: [{ geometry: () => G.cubeGeometry(), material: (c: string | undefined) => plainMaterial(c ?? "#A8540F", { roughness: 0.2, clearcoat: 0.4, depth: 0.006 }) }], size: 0.2, where: "all" },
  sponge: { parts: [{ geometry: () => G.cubeGeometry(0.07), material: (c: string | undefined) => plainMaterial(c ?? "#9A1B2C", { roughness: 0.95, grain: "crumb" }) }], size: 0.25, where: "all" },
  pod: { parts: [{ geometry: G.podGeometry, material: () => plainMaterial("#2B1510", { roughness: 0.3, clearcoat: 0.25 }) }], size: 0.3, where: "all" },
} satisfies Record<string, Model>);

/** Where the crescent lies: world azimuth of its middle, and how far it reaches to each side. */
const CRESCENT = (184 * Math.PI) / 180;
const REACH = (78 * Math.PI) / 180;

interface Circle {
  x: number;
  z: number;
  r: number;
}

interface Spot {
  model: Model;
  color?: string;
  items: Placement[];
}

/** Finds a place for every piece. The result does not depend on whether the cake is cut. */
function arrange(toppings: SpecTopping[], surface: Surface, seed: number): Spot[] {
  const R = surface.radius;
  const taken: Circle[] = [];
  const low = surface.ledge ?? 0;
  const r = seeded(seed * 7 + 5);
  const spots = toppings.flatMap((tp) => {
    const model = MODELS[tp.model];
    return model ? [{ tp, model, where: tp.where ?? model.where, size: model.size * (tp.size ?? 1) }] : [];
  });
  // Large pieces choose first.
  const order = [...spots].sort((a, b) => Number(Boolean(a.model.small)) - Number(Boolean(b.model.small)) || b.size * (b.model.room ?? 1) - a.size * (a.model.room ?? 1));
  const placed = new Map<(typeof spots)[number], Placement[]>();
  for (const s of order) {
    const { tp, model, where, size } = s;
    const items: Placement[] = [];
    placed.set(s, items);
    const put = (p: THREE.Vector3, k: number) => {
      const [tx, ty, tz] = model.lie ? model.lie(r) : [0, any(r), 0];
      const scale = size * R * k;
      items.push({ pos: p.setY(p.y + (model.lift ?? 0) * scale), rot: new THREE.Euler(tx, ty, tz, "YXZ"), scale });
    };
    const varied = () => 1 + (model.jitter ?? 0.12) * (r() - 0.5);
    if (where === "ring") {
      for (let i = 0; i < tp.count; i++) {
        const p = pointOnTop(surface.outline, R, ((i + 0.5) / tp.count) * Math.PI * 2, Math.max(0.84, low), surface.y);
        taken.push({ x: p.x, z: p.z, r: size * R });
        put(p, 1 + (model.jitter ?? 0.12) * 0.3 * (r() - 0.5));
      }
      continue;
    }
    if (where === "back" || where === "middle") {
      const p = where === "back" ? pointOnTop(surface.outline, R, (222 * Math.PI) / 180, 0.3, surface.y) : new THREE.Vector3(0, surface.y, 0);
      taken.push({ x: p.x, z: p.z, r: size * (model.room ?? 1) * R });
      put(p, 1);
      continue;
    }
    if (where === "foot") {
      // Pressed onto the lower side of the cake.
      for (let i = 0; i < tp.count; i++) {
        const p = pointOnTop(surface.outline, R, any(r), 1.004, (1 - Math.sqrt(r())) * R * 0.3);
        put(p, varied());
      }
      continue;
    }
    for (let i = 0; i < tp.count; i++) {
      const k = varied();
      const rad = size * k * R * (model.room ?? 1);
      let best: { p: THREE.Vector3; score: number; overlap: number } | null = null;
      const tries = model.small ? 8 : 90;
      for (let n = 0; n < tries; n++) {
        let alpha: number;
        let f: number;
        let off = 0;
        if (where === "rim") {
          alpha = any(r);
          f = 0.965 - Math.abs(r() - r()) * 0.2;
        } else if (where === "all") {
          alpha = any(r);
          f = Math.sqrt(r()) * 0.94;
        } else {
          const t = r() - r();
          off = Math.abs(t);
          alpha = (surface.tiered ? CRESCENT - 0.62 : CRESCENT) + t * (surface.tiered ? REACH * 0.8 : REACH) * (model.small ? 1.12 : 1);
          // The crescent is widest in its middle and tapers to the ends.
          f = 0.7 + (r() - 0.5) * 0.52 * (1 - off * 0.75);
          f = Math.min(f, 0.97 - (model.small ? 0.04 : size * 0.95));
        }
        if (low) f = low + 0.02 + (1 - low - 0.04) * r();
        const p = pointOnTop(surface.outline, R, alpha, f, surface.y);
        let overlap = 0;
        let gap = 1;
        for (const c of taken) {
          const d = Math.hypot(c.x - p.x, c.z - p.z) - c.r - rad;
          overlap = Math.max(overlap, -d / Math.min(c.r, rad));
          gap = Math.min(gap, Math.abs(d) / R);
        }
        // Close together and near the middle of the crescent, with a little chance.
        const score = overlap * 4 + (where === "crescent" && taken.length ? gap * 2.2 : 0) + off * 0.5 + r() * 0.12;
        if (!best || score < best.score) best = { p, score, overlap };
        if (model.small && overlap < 0.35) break;
      }
      if (!best || best.overlap > (model.small ? 1.15 : surface.tiered ? 0.62 : 0.34)) continue;
      if (!model.small) taken.push({ x: best.p.x, z: best.p.z, r: rad });
      put(best.p, k);
    }
  }
  return spots.map((s) => {
    const items = placed.get(s)!.filter((it) => surface.cut === false || inCut(Math.atan2(it.pos.z, it.pos.x)) === (surface.cut === "slice"));
    return { model: s.model, color: s.tp.color, items };
  });
}

/** Height and size of something that falls into place and settles, at time t (0 to 1). */
export function landing(t: number): { up: number; size: number } {
  if (t <= 0) return { up: 1, size: 0 };
  if (t >= 1) return { up: 0, size: 1 };
  const size = Math.min(1, t * 5);
  if (t < 0.62) return { up: 1 - (t / 0.62) ** 2, size };
  const b = (t - 0.62) / 0.38;
  return { up: 0.22 * b * (1 - b) * (1 - b), size };
}

function Instances({ geometry, material, items, colors, seed, castShadow = true, falling }: { geometry: THREE.BufferGeometry; material: THREE.Material; items: Placement[]; colors?: string[]; seed: number; castShadow?: boolean; falling?: () => number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const shown = useRef(-1);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const r = seeded(seed + 17);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    items.forEach((it, i) => {
      q.setFromEuler(it.rot);
      m.compose(it.pos, q, new THREE.Vector3(it.scale, it.scale, it.scale));
      mesh.setMatrixAt(i, m);
      if (colors?.length) mesh.setColorAt(i, new THREE.Color(colors[Math.floor(r() * colors.length)]!));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    shown.current = -1;
  }, [items, colors, seed]);
  // While the cake is being decorated the pieces come down one after another, turning as they fall.
  useFrame(() => {
    const mesh = ref.current;
    if (!falling || !mesh) return;
    const p = falling();
    if (p === shown.current) return;
    shown.current = p;
    mesh.visible = p > 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3();
    items.forEach((it, i) => {
      const late = (Math.abs(Math.sin((i + 1) * 12.9898 + seed * 4.1) * 43758.5453) % 1) * 0.62;
      const t = (p - late) / 0.38;
      const { up: h, size } = landing(t);
      at.copy(it.pos);
      at.y += h * 1.5;
      q.setFromEuler(it.rot).premultiply(turn.setFromAxisAngle(up, h * 2.4));
      m.compose(at, q, new THREE.Vector3().setScalar(Math.max(1e-4, it.scale * size)));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (items.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={castShadow} receiveShadow frustumCulled={!falling} />;
}

/** All decorations of one surface, arranged together. */
export function Garnish({ toppings, surface, seed, decorColor, falling }: { toppings: SpecTopping[]; surface: Surface; seed: number; decorColor: string; falling?: () => number }) {
  const drawn = useMemo(
    () =>
      arrange(toppings, surface, seed).flatMap((s) =>
        s.model.parts.map((p) => ({
          geometry: p.geometry(),
          material: p.material(s.color, decorColor),
          colors: typeof p.colors === "function" ? p.colors(s.color) : p.colors,
          items: s.items,
        })),
      ),
    [toppings, surface, seed, decorColor],
  );
  return (
    <>
      {drawn.map((d, i) => (
        <Instances key={i} geometry={d.geometry} material={d.material} items={d.items} colors={d.colors} seed={seed + i} falling={falling} />
      ))}
    </>
  );
}

/** One piece by itself, `size` from its middle to its edge (for small pastries). */
export function Piece({ model, position, size, color, rotation, seed = 1, decorColor = "#E2B85C" }: { model: string; position: [number, number, number]; size: number; color?: string; rotation?: [number, number, number]; seed?: number; decorColor?: string }) {
  const def = MODELS[model];
  if (!def) return null;
  const r = seeded(seed * 31 + 3);
  const rot = rotation ?? (def.lie ? def.lie(r) : [0, any(r), 0]);
  return (
    <group position={[position[0], position[1] + (rotation ? 0 : (def.lift ?? 0) * size), position[2]]} rotation={new THREE.Euler(rot[0], rot[1], rot[2], "YXZ")} scale={size}>
      {def.parts.map((p, i) => {
        const colors = typeof p.colors === "function" ? p.colors(color) : p.colors;
        const tint = color && colors?.includes(color) ? color : colors?.[Math.floor(r() * colors.length)];
        return <Tinted key={i} geometry={p.geometry()} material={p.material(color, decorColor)} tint={tint} />;
      })}
    </group>
  );
}

/** A mesh whose shared material is tinted for this piece only. */
function Tinted({ geometry, material, tint }: { geometry: THREE.BufferGeometry; material: THREE.Material; tint?: string }) {
  const mat = useMemo(() => {
    if (!tint) return material;
    const m = material.clone() as THREE.MeshStandardMaterial;
    m.color = new THREE.Color(tint);
    return m;
  }, [material, tint]);
  return <mesh geometry={geometry} material={mat} castShadow receiveShadow />;
}

/** Candles stand together on the far side of the top tier; flames glow. */
export function Candles({ surface, model, count }: { surface: Surface; model: string; count: number }) {
  const R = surface.radius;
  const items = useMemo(() => {
    const n = Math.max(1, Math.min(count, 12));
    return Array.from({ length: n }, (_, i) => {
      const a = (222 * Math.PI) / 180 + ((i - (n - 1) / 2) * Math.PI) / Math.max(5, n * 0.75);
      return { pos: pointOnTop(surface.outline, R, a, n === 1 ? 0.1 : 0.36, surface.y), rot: new THREE.Euler(0, i * 1.3, 0), scale: R * 0.023 * (1 - (i % 2) * 0.12) };
    });
  }, [surface, count, R]);
  const flame = plainMaterial("#FFC46B", { emissive: "#FFA63A" });
  if (model === "sparklers")
    return (
      <>
        {items.map((it, i) => (
          <group key={i} position={it.pos}>
            <mesh position={[0, R * 0.3, 0]} castShadow material={metalMaterial("#C9CDD2")}>
              <cylinderGeometry args={[R * 0.006, R * 0.006, R * 0.6, 8]} />
            </mesh>
            <mesh position={[0, R * 0.62, 0]} material={flame}>
              <sphereGeometry args={[R * 0.035, 12, 10]} />
            </mesh>
          </group>
        ))}
      </>
    );
  // Number candles: tall gold candles (the numbers themselves are piped by hand to order).
  const gold = model === "number";
  return (
    <>
      <Instances geometry={G.candleGeometry()} material={gold ? metalMaterial("#E2B85C", 0.22) : plainMaterial("#ffffff", { roughness: 0.4, painted: true, depth: 0.02 })} items={items} seed={1} />
      <Instances geometry={G.flameGeometry()} material={flame} items={items} seed={1} castShadow={false} />
    </>
  );
}

/** A light dusting (cocoa or icing sugar) over the top, following the cake's outline. */
export function Dusting({ surface, color }: { surface: Surface; color: string }) {
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, alphaMap: dustTexture(), opacity: 0.85, depthWrite: false });
    m.userData = { grain: "dust" };
    return m;
  }, [color]);
  const g = useMemo(() => slabGeometry(surface.outline, surface.radius * 0.96, 0.002, surface.cut !== false), [surface]);
  return <mesh geometry={g} position={[0, surface.y + 0.001, 0]} material={mat} />;
}
