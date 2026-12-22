import type { CSSProperties } from "react";
import { productSpec, specHeight } from "@/three/spec";
import type { CakeSubject, ProductCard } from "./types";

/*
 * The store's own cake pictures come in pairs, whole and cut open, drawn by the same camera. That
 * makes it possible to take the missing piece out of the whole cake's picture and slide it away,
 * showing the inside behind it. This works out the outline of that piece in the picture by
 * projecting the cake's quarter through the camera of three/Stage.tsx (same numbers as there).
 */

const rad = (deg: number) => (deg * Math.PI) / 180;
const FOV = rad(28);
const AZIMUTH = rad(42);
const ELEVATION = rad(24);
const ZOOM = 1.08;

type V3 = [number, number, number];

function camera(H: number, R: number) {
  const tall = H + Math.sin(ELEVATION) * R * 1.6 + 0.25;
  const wide = R * 2.15;
  const dist = Math.max(tall, wide) / 2 / Math.tan(FOV / 2) * ZOOM + R * 0.6;
  const [ca, sa, ce, se] = [Math.cos(AZIMUTH), Math.sin(AZIMUTH), Math.cos(ELEVATION), Math.sin(ELEVATION)];
  const eye: V3 = [ca * ce * dist, H * 0.42 + se * dist, sa * ce * dist];
  const ahead: V3 = [-ca * ce, -se, -sa * ce];
  const right: V3 = [sa, 0, -ca];
  const up: V3 = [-ca * se, ce, -sa * se];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const away = (p: V3): V3 => [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  /** How many per cent of the picture one unit covers at this point: the nearer, the more. */
  const scale = (p: V3) => 50 / (Math.tan(FOV / 2) * dot(away(p), ahead));
  /** Where a point of the scene lands in the picture, in per cent. */
  const at = (p: V3): [number, number] => {
    const [d, k] = [away(p), scale(p)];
    return [50 + dot(d, right) * k, 50 - dot(d, up) * k];
  };
  return Object.assign(at, { scale });
}

/** A picture the store drew itself; a bakery's own photographs have other angles and cannot be cut. */
const drawn = (url: string | undefined) => Boolean(url?.includes("/demo/products/"));

const f = (n: number) => `${n.toFixed(2)}%`;

/** The round cake in a pair of pictures that can be cut, and the outline of its missing piece. Null for other pairs. */
function cuttable(p: CakeSubject) {
  if (!p.anatomy || !drawn(p.image?.url) || !drawn(p.hoverImage?.url)) return null;
  const spec = productSpec(p);
  const tier = spec.tiers[0];
  if ((spec.form !== "cake" && spec.form !== "tart") || spec.tiers.length !== 1 || !tier || tier.outline !== "round") return null;
  const R = tier.radius;
  const at = camera(specHeight(spec), R);
  // Where the knife meets it, in the middle and at the rim. On a tart the meringue stands on the filling
  // (TartCake in three/CakeModel.tsx), and the pastry case is a little higher than what is in it.
  const tart = spec.form === "tart";
  const H = tart ? tier.layers.reduce((sum, l) => sum + (l.kind === "meringue" ? 0 : l.h), 0) : specHeight(spec);
  const rim = tart ? H + 0.022 : H;
  // Fourteen corners in all: motion.css starts from a square with the same number.
  const outline = [at([0, H, 0]), at([R, rim, 0])];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    outline.push(at([Math.cos(a) * R * 1.004, 0, Math.sin(a) * R * 1.004]));
  }
  outline.push(at([0, rim, R]));
  return { tier, R, H, rim, at, outline: outline.map(([x, y]) => `${f(x)} ${f(y)}`) };
}

/** Style variables for the piece: its outline, and how far it slides. Null when the pair can't be cut. */
export function sliceStyle(p: CakeSubject): CSSProperties | null {
  const cake = cuttable(p);
  if (!cake) return null;
  const here = cake.at([0, 0, 0]);
  const there = cake.at([0.42, 0, 0.42]);
  return {
    ["--slice" as string]: `polygon(${cake.outline.join(",")})`,
    ["--slice-x" as string]: f(there[0] - here[0]),
    ["--slice-y" as string]: f(there[1] - here[1]),
  };
}

type Spot = [number, number];

/** One cut of the knife, seen by the picture's camera. Shapes are SVG paths on a picture of 100 by 100. */
export interface KnifeCut {
  /** The knife with its edge resting on the cake. */
  blade: string;
  bevel: string;
  bolster: string;
  handle: string;
  /** The light along the handle. */
  gleam: string;
  /** Across the blade, from its back to its edge: which way it shines. */
  shine: [Spot, Spot];
  /** From resting on the cake down to the card. */
  fall: number;
  /** One step out along the knife, towards the hand. */
  out: Spot;
  /** Everything the knife is seen in front of: all but the inside of the cake (even-odd). */
  seen: string;
  /** The line it leaves: across the top, then down the side; and the part on the top, from the middle to the rim. */
  seam: string;
  edge: [Spot, Spot];
}

/** What it takes to cut the piece out of the whole cake's picture and serve it (components/product/Turn.tsx). */
export interface CutPlan {
  /** The piece, and the top of the cake that stays beside it (where a message goes on), as clip paths. */
  outline: string;
  rest: string;
  cuts: [KnifeCut, KnifeCut];
  /** The cake server under the piece. */
  server: { blade: string; neck: string; collar: string; handle: string; gleam: string };
  /** The middle of the piece's foot: it grows about this point as it comes nearer. */
  foot: Spot;
  /** The piece's way out towards the viewer, in equal steps: moved by x and y (per cent), k times as large. */
  way: { x: number; y: number; k: number }[];
  /** The colours inside, for the crumbs: the lighter ones, which can be seen on a dark cake too. */
  crumbs: string[];
}

const n = (x: number) => x.toFixed(2);
const shape = (points: Spot[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;

/**
 * The knife, the server and the piece's way, all put through the picture's own camera, so they stand in
 * the same room as the cake. Null when the pair of pictures can't be cut.
 */
export function cutPlan(p: CakeSubject): CutPlan | null {
  const cake = cuttable(p);
  if (!cake) return null;
  const { R, H, rim: high, at, tier, outline } = cake;
  const rest: Spot[] = [at([0, H, 0])];
  for (let i = 0; i <= 18; i++) {
    const a = Math.PI / 2 + (i / 18) * Math.PI * 1.5;
    rest.push(at([Math.cos(a) * R * 0.97, H, Math.sin(a) * R * 0.97]));
  }
  const STEPS = 12;
  const cut = (side: 0 | 1): KnifeCut => {
    // The knife stands upright on the line from the middle of the cake to its rim: r along it, y up.
    const on = (r: number, y: number): Spot => at(side ? [0, y, r] : [r, y, 0]);
    const heel = R + 0.1;
    const line = (points: [number, number][]) => shape(points.map(([r, y]) => on(r, high + y)));
    const bar = (from: number, to: number, low: number, high: number, round: number): [number, number][] => {
      const out: [number, number][] = [[from, high]];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI / 2 - (i / 8) * Math.PI;
        out.push([to - round + Math.cos(a) * round, (low + high) / 2 + (Math.sin(a) * (high - low)) / 2]);
      }
      return [...out, [from, low]];
    };
    const [top, rim, foot] = [on(0, H), on(R, high), on(R, 0)];
    const fall = foot[1] - rim[1];
    const [near, far] = [on(R * 0.7, high), on(R * 0.7, high + 0.168)];
    // A little beyond the middle and below the foot: the point of the knife must not show there.
    const over = on(-0.05, H);
    const [low, under]: Spot[] = [[foot[0], foot[1] + 2], [over[0], over[1] + fall + 3]];
    const [a, b] = [on(R, high), on(R + 0.1, high)];
    return {
      blade: line([[0.02, 0.012], [0.07, 0.062], [0.17, 0.112], [0.34, 0.147], [0.6, 0.163], [heel, 0.168], [heel, 0], [0.2, 0]]),
      bevel: line([[0.02, 0.012], [0.12, 0.03], [0.3, 0.038], [heel, 0.04], [heel, 0], [0.2, 0]]),
      bolster: line(bar(heel - 0.02, heel + 0.08, 0.01, 0.172, 0.02)),
      handle: line(bar(heel + 0.07, heel + 0.74, 0.02, 0.162, 0.08)),
      gleam: line(bar(heel + 0.12, heel + 0.68, 0.116, 0.138, 0.02)),
      shine: [far, near],
      fall,
      out: [b[0] - a[0], b[1] - a[1]],
      seen: `M-100 -100H200V200H-100Z${shape([over, rim, low!, under!])}`,
      seam: `M${[top, rim, foot].map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}`,
      edge: [top, rim],
    };
  };
  const half = Math.SQRT1_2;
  const out = (r: number, y: number, across = 0): Spot => at([(r + across) * half, y, (r - across) * half]);
  // Under the piece, a little larger than it: a rim of metal shows round the crust.
  const blade: Spot[] = [out(-0.02, 0)];
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS) * (Math.PI / 2);
    blade.push(at([Math.cos(a) * (R + 0.03), 0, Math.sin(a) * (R + 0.03)]));
  }
  const foot3: V3 = [R * 0.6 * half, 0, R * 0.6 * half];
  const foot = at(foot3);
  const way = Array.from({ length: STEPS + 1 }, (_, i) => {
    const s = (i / STEPS) * 2.6;
    // Straight out over the card first, then lifted off it.
    const lift = 0.3 * Math.max(0, (s - 0.35) / 2.25) ** 1.4;
    const now: V3 = [foot3[0] + s * half, lift, foot3[2] + s * half];
    const [x, y] = at(now);
    return { x: x - foot[0], y: y - foot[1], k: at.scale(now) / at.scale(foot3) };
  });
  return {
    outline: `polygon(${outline.join(",")})`,
    rest: `polygon(${rest.map(([x, y]) => `${f(x)} ${f(y)}`).join(",")})`,
    cuts: [cut(0), cut(1)],
    server: {
      blade: shape(blade),
      neck: shape([out(R - 0.02, 0.01, -0.11), out(R + 0.24, 0.13, -0.05), out(R + 0.24, 0.13, 0.05), out(R - 0.02, 0.01, 0.11)]),
      collar: shape([out(R + 0.17, 0.095, -0.066), out(R + 0.26, 0.135, -0.07), out(R + 0.26, 0.135, 0.07), out(R + 0.17, 0.095, 0.066)]),
      handle: shape([out(R + 0.22, 0.12, -0.06), out(R + 0.6, 0.23, -0.078), out(R + 1.3, 0.42, -0.074), out(R + 1.3, 0.42, 0.074), out(R + 0.6, 0.23, 0.078), out(R + 0.22, 0.12, 0.06)]),
      gleam: shape([out(R + 0.3, 0.145, -0.036), out(R + 1.2, 0.395, -0.046), out(R + 1.2, 0.395, -0.022), out(R + 0.3, 0.145, -0.018)]),
    },
    foot,
    way,
    crumbs: [...new Set(tier.layers.map((l) => l.color))].sort((a, b) => lightness(b) - lightness(a)).slice(0, 2),
  };
}

export interface LayerSpot {
  /** Matches the legend's items: "coating", then "l0" for the top layer and so on down. */
  key: string;
  /** On the left and on the right cut face, in per cent of the picture. */
  left: [number, number];
  right: [number, number];
}

/**
 * Where each layer can be pointed at in the cut-open picture, top to bottom. Null when the picture
 * is not one of the store's own drawings of a plain round cake.
 */
export function layerSpots(p: Pick<ProductCard, "slug" | "anatomy" | "hoverImage" | "flavours">): LayerSpot[] | null {
  if (!p.anatomy || !drawn(p.hoverImage?.url)) return null;
  const spec = productSpec(p);
  const tier = spec.tiers[0];
  if (spec.form !== "cake" || spec.tiers.length !== 1 || !tier || tier.outline !== "round") return null;
  const H = specHeight(spec);
  const at = camera(H, tier.radius);
  const inside = tier.radius - (tier.coating?.t ?? 0);
  const spot = (key: string, r: number, y: number): LayerSpot => ({ key, left: at([0, y, r]), right: at([r, y, 0]) });
  let y = 0;
  const layers = tier.layers.map((l) => {
    const mid = y + l.h / 2;
    y += l.h;
    return mid;
  });
  const spots = layers.reverse().map((mid, i) => spot(`l${i}`, inside * 0.84, mid));
  // The coating is pointed at on its rounded outer edge.
  return tier.coating ? [spot("coating", tier.radius - 0.012, H - 0.05), ...spots] : spots;
}

/**
 * Where the hero's podium goes under this cake. The podium was drawn for a cake 9 cm in radius and
 * 7.65 cm high; another cake is seen from a slightly different distance, so it is moved and scaled
 * to keep its top under the cake's gold card.
 */
export function podiumStyle(p: Pick<ProductCard, "slug" | "anatomy" | "flavours">): CSSProperties | undefined {
  if (!p.anatomy) return undefined;
  const spec = productSpec(p);
  const tier = spec.tiers[0];
  if (spec.form === "assortment" || !tier) return undefined;
  const foot = (at: (q: V3) => [number, number]) => {
    const [x, y] = at([0, 0, 0]);
    return { y, unit: at([Math.sin(AZIMUTH), 0, -Math.cos(AZIMUTH)])[0] - x };
  };
  const drawnFor = foot(camera(0.765, 0.9));
  const here = foot(camera(specHeight(spec), tier.radius));
  const scale = (here.unit / drawnFor.unit) * Math.max(1, tier.radius / 0.95);
  return { ["--pd-y" as string]: `${((here.y - drawnFor.y) / 1.35).toFixed(2)}%`, ["--pd-k" as string]: scale.toFixed(3), ["--pd-o" as string]: `${(50 + (drawnFor.y - 50) / 1.35).toFixed(2)}%` };
}

/** Where a message lies on the top of a cake in its picture, and what it is carved into. */
export interface WritingSpot {
  /** Maps a box 100 wide and `height` high onto the picture, which is 100 by 100 (an SVG matrix). */
  matrix: [number, number, number, number, number, number];
  height: number;
  /** The colour of the top of the cake. */
  surface: string;
  /** A dark glaze or velvet: the grooves catch the light; on a light cake they are in shadow. */
  dark: boolean;
}

const lightness = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => (c / 255) ** 2.2);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

/**
 * Where the visitor's message goes on the store's own picture of the whole cake: on the top, in front
 * of the decorations (which stand towards the back, see toppings.tsx), turned to the viewer. Null for
 * pictures the store did not draw itself and for shapes other than a single round tier.
 */
export function writingSpot(p: Pick<ProductCard, "slug" | "anatomy" | "image" | "flavours" | "category">): WritingSpot | null {
  if (!p.anatomy || !drawn(p.image?.url)) return null;
  const spec = productSpec(p);
  const tier = spec.tiers[0];
  if ((spec.form !== "cake" && spec.form !== "tart") || spec.tiers.length !== 1 || !tier || tier.outline !== "round") return null;
  const R = tier.radius;
  const H = specHeight(spec) + 0.002;
  const at = camera(H - 0.002, R);
  const [toward, across]: [V3, V3] = [
    [Math.cos(AZIMUTH), 0, Math.sin(AZIMUTH)],
    [Math.sin(AZIMUTH), 0, -Math.cos(AZIMUTH)],
  ];
  const [w, h] = [R * 1.5, R * 0.62];
  const centre: V3 = [toward[0] * R * 0.3, H, toward[2] * R * 0.3];
  const point = (u: number, v: number): V3 => [centre[0] + across[0] * u - toward[0] * v, H, centre[2] + across[2] * u - toward[2] * v];
  // The far edge of the box is the top of the letters.
  const [tl, tr, bl] = [at(point(-w / 2, h / 2)), at(point(w / 2, h / 2)), at(point(-w / 2, -h / 2))];
  const height = (100 * h) / w;
  const surface = tier.coating?.color ?? tier.layers[tier.layers.length - 1]?.color ?? "#ffffff";
  return {
    matrix: [(tr[0] - tl[0]) / 100, (tr[1] - tl[1]) / 100, (bl[0] - tl[0]) / height, (bl[1] - tl[1]) / height, tl[0], tl[1]],
    height,
    surface,
    dark: lightness(surface) < 0.16,
  };
}
