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
  /** Where a point of the scene lands in the picture, in per cent. */
  return (p: V3): [number, number] => {
    const d: V3 = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const k = 50 / (Math.tan(FOV / 2) * dot(d, ahead));
    return [50 + dot(d, right) * k, 50 - dot(d, up) * k];
  };
}

/** A picture the store drew itself; a bakery's own photographs have other angles and cannot be cut. */
const drawn = (url: string | undefined) => Boolean(url?.includes("/demo/products/"));

/** Style variables for the piece: its outline, and how far it slides. Null when the pair can't be cut. */
export function sliceStyle(p: CakeSubject): CSSProperties | null {
  if (!p.anatomy || !drawn(p.image?.url) || !drawn(p.hoverImage?.url)) return null;
  const spec = productSpec(p);
  const tier = spec.tiers[0];
  if ((spec.form !== "cake" && spec.form !== "tart") || spec.tiers.length !== 1 || !tier || tier.outline !== "round") return null;
  const R = tier.radius;
  const H = specHeight(spec);
  const at = camera(H, R);
  // Fourteen corners in all: motion.css starts from a square with the same number.
  const outline = [at([0, H, 0]), at([R, H, 0])];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    outline.push(at([Math.cos(a) * R * 1.004, 0, Math.sin(a) * R * 1.004]));
  }
  outline.push(at([0, H, R]));
  const here = at([0, 0, 0]);
  const there = at([0.42, 0, 0.42]);
  const f = (n: number) => `${n.toFixed(2)}%`;
  return {
    ["--slice" as string]: `polygon(${outline.map(([x, y]) => `${f(x)} ${f(y)}`).join(",")})`,
    ["--slice-x" as string]: f(there[0] - here[0]),
    ["--slice-y" as string]: f(there[1] - here[1]),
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
