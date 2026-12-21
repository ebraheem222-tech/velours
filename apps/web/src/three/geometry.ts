import * as THREE from "three";
import { mergeGeometries, mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Outline } from "./spec";

/*
 * Cake geometry. A layer is a prism: its outline (circle, square, heart…) is extruded upwards. When
 * the cake is shown cut open, the front-right quarter is left out of every outline, so the two cut
 * faces show the layers. World azimuth α maps to the shape angle θ = −α (the shape is laid flat by a
 * −90° turn about X). The removed quarter is α ∈ (0, π/2): x > 0, z > 0, towards the camera.
 */

export const CUT_START = 0; // shape angle where the remaining cake starts
export const CUT_END = Math.PI * 1.5; // and ends (counter-clockwise, through the back)

let heartTable: { a: number; r: number }[] | null = null;
function heartRadius(theta: number): number {
  if (!heartTable) {
    // Classic heart curve, centred and normalised so its widest point is about 1.
    const pts: { a: number; r: number }[] = [];
    for (let i = 0; i < 720; i++) {
      const t = (i / 720) * Math.PI * 2;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.2;
      pts.push({ a: Math.atan2(y, x), r: Math.hypot(x, y) / 17 });
    }
    pts.sort((p, q) => p.a - q.a);
    heartTable = pts;
  }
  // Heart points "up" in shape space; turn it so it points away from the viewer.
  let a = theta - Math.PI / 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  const t = heartTable;
  let lo = 0;
  let hi = t.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid]!.a < a) lo = mid;
    else hi = mid;
  }
  const p = t[lo]!;
  const q = t[hi]!;
  const f = q.a === p.a ? 0 : (a - p.a) / (q.a - p.a);
  return p.r + (q.r - p.r) * Math.max(0, Math.min(1, f));
}

/** A maximum without the crease: higher `p` keeps corners tighter. */
function softMax(v: number[], p: number): number {
  return v.reduce((sum, x) => sum + x ** p, 0) ** (1 / p);
}

/** Distance from the centre to the outline at shape angle θ, for an outline of "radius" 1. */
export function outlineRadius(outline: Outline, theta: number): number {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  switch (outline) {
    // Straight-sided cakes have softly rounded corners: the flat sides meet in a smooth maximum.
    case "square":
      return 0.9 / softMax([Math.abs(c), Math.abs(s)], 18);
    case "hexagon":
      return (Math.cos(Math.PI / 6) * 1.02) / softMax([0, 1, 2].map((i) => Math.abs(Math.cos(theta - Math.PI / 6 - (i * Math.PI) / 3))), 26);
    case "heart":
      return heartRadius(theta) * 1.05;
    case "loaf":
      return Math.min(2.6 / Math.max(1e-6, Math.abs(c)), 1 / Math.max(1e-6, Math.abs(s)));
    default:
      return 1;
  }
}

function outlinePoints(outline: Outline, radius: number, a0: number, a1: number): THREE.Vector2[] {
  const sharp = outline === "square" || outline === "hexagon" || outline === "loaf";
  const steps = Math.max(24, Math.round(((a1 - a0) / (Math.PI * 2)) * (sharp ? 240 : 120)));
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    const r = outlineRadius(outline, t) * radius;
    pts.push(new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r));
  }
  return pts;
}

function finish(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.rotateX(-Math.PI / 2);
  return weld(toCreasedNormals(geo, Math.PI / 5), geo);
}

/**
 * Creasing gives every triangle its own three corners. Corners that are the same point, facing the
 * same way, become one again: the same shape with about a fifth of the corners for the graphics card
 * to work through (and to keep in its memory). Where the surface folds, the corners stay apart.
 */
function weld(creased: THREE.BufferGeometry, before: THREE.BufferGeometry): THREE.BufferGeometry {
  before.dispose();
  const welded = mergeVertices(creased);
  creased.dispose();
  welded.computeBoundingSphere();
  return welded;
}

/** A solid slab of the outline, `h` tall, standing on y = 0. */
export function slabGeometry(outline: Outline, radius: number, h: number, cut: boolean, bevel = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (cut) {
    const pts = outlinePoints(outline, radius, CUT_START, CUT_END);
    shape.moveTo(0, 0);
    for (const p of pts) shape.lineTo(p.x, p.y);
    shape.lineTo(0, 0);
  } else {
    const pts = outlinePoints(outline, radius, 0, Math.PI * 2);
    shape.setFromPoints(pts);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, h - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 3,
    curveSegments: 1,
  });
  geo.translate(0, 0, bevel);
  return finish(geo);
}

/** The coating's side wall: a ring between `inner` and `outer`, `h` tall. */
export function ringGeometry(outline: Outline, outer: number, inner: number, h: number, cut: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (cut) {
    const o = outlinePoints(outline, outer, CUT_START, CUT_END);
    const i = outlinePoints(outline, inner, CUT_START, CUT_END).reverse();
    shape.setFromPoints([...o, ...i]);
  } else {
    shape.setFromPoints(outlinePoints(outline, outer, 0, Math.PI * 2));
    const hole = new THREE.Path();
    hole.setFromPoints(outlinePoints(outline, inner, 0, Math.PI * 2).reverse());
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
  return finish(geo);
}

type V3 = [number, number, number];

/**
 * A surface from a function of (u, v), both 0 to 1. `wrap` joins the last column to the first, so a
 * closed shape has no seam. The front is the side where u turns right and v goes up.
 */
export function gridGeometry(nu: number, nv: number, fn: (u: number, v: number) => V3, opts: { wrap?: boolean; color?: (u: number, v: number) => THREE.Color } = {}): THREE.BufferGeometry {
  const cols = opts.wrap ? nu : nu + 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i < cols; i++) {
      const u = i / nu;
      const v = j / nv;
      pos.push(...fn(u, v));
      uv.push(u, v);
      if (opts.color) {
        const c = opts.color(u, v);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i;
      const b = j * cols + ((i + 1) % cols);
      idx.push(a, b, b + cols, a, b + cols, a + cols);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (opts.color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Scales texture coordinates from 0–1 to lengths, so every surface shows the same grain. */
function scaleUv(g: THREE.BufferGeometry, su: number, sv: number): THREE.BufferGeometry {
  const uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

/** The whole cake (false), the cake without the quarter that faces the camera (true), or that quarter alone. */
export type Part = boolean | "slice";

/** World azimuth where a part starts and ends. */
function arcOf(part: Part): [number, number] {
  if (part === "slice") return [0, Math.PI / 2];
  return part ? [Math.PI / 2, Math.PI * 2] : [0, Math.PI * 2];
}

/** A point of the outline in the world: azimuth α, distance r (before the outline's own shape). */
function around(outline: Outline, alpha: number, r: number): [number, number] {
  const k = outlineRadius(outline, -alpha) * r;
  return [Math.cos(alpha) * k, Math.sin(alpha) * k];
}

/** How far a hand-spread layer strays from level, in the world, at seam number `k`. */
function wave(x: number, z: number, k: number): number {
  return 0.0055 * Math.sin(x * 5.1 + k * 1.7) * Math.cos(z * 4.3 + k * 2.9) + 0.001 * Math.sin(x * 11 + z * 9 + k * 4.1);
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Rings across the top and the bottom of a layer. Its waves are gentle (the shortest is about four
 * tenths of a unit long and a thousandth high): ten rings follow them to within a tenth of a
 * millimetre, as twenty-four did, with less than half of the triangles. Most of these faces are
 * hidden inside the cake anyway; only the top one shows, while the film stacks the layers.
 */
const DISC_RINGS = 10;

/**
 * One layer of the inside, standing on y = 0. Its top and bottom follow the same gentle waves as the
 * layers it touches (`seam` numbers the boundary below it; `flatBottom`/`flatTop` for the ends).
 */
export function layerGeometry(outline: Outline, radius: number, h: number, cut: Part, seam: number, flatBottom: boolean, flatTop: boolean, edge = 0): THREE.BufferGeometry {
  const lo = (x: number, z: number) => (flatBottom ? 0 : wave(x, z, seam));
  const hi = (x: number, z: number) => h + (flatTop ? 0 : wave(x, z, seam + 1));
  const [a0, a1] = arcOf(cut);
  const n = Math.round((144 * (a1 - a0)) / (Math.PI * 2));
  const at = (u: number, r: number) => around(outline, a0 + (a1 - a0) * u, r);
  const opts = { wrap: !cut };
  // Up the side, over the (optional) rounded edge and in to the middle, as [radius, rise, drop from the top].
  const rows: [number, number, number][] = [[radius, 0, 0], [radius, 0.5, 0.5 * edge], [radius, 1, edge]];
  for (let i = 1; edge > 0 && i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    rows.push([radius - edge + Math.cos(a) * edge, 1, edge - Math.sin(a) * edge]);
  }
  const top = (u: number, r: number, drop: number): V3 => {
    const [x, z] = at(1 - u, r);
    return [x, hi(x, z) - drop, z];
  };
  const parts = [
    // Seen from outside, azimuth runs to the left: u is turned round so the front faces out.
    scaleUv(
      gridGeometry(n, rows.length - 1, (u, v) => {
        const [r, rise, drop] = rows[Math.round(v * (rows.length - 1))]!;
        const [x, z] = at(1 - u, r);
        return [x, lo(x, z) + (hi(x, z) - lo(x, z)) * rise - drop, z];
      }, opts),
      radius * 6,
      h,
    ),
    scaleUv(gridGeometry(n, DISC_RINGS, (u, v) => top(u, (radius - edge) * (1 - v) + 1e-4, 0), opts), radius * 6, radius),
    scaleUv(gridGeometry(n, DISC_RINGS, (u, v) => { const [x, z] = at(u, radius * (1 - v) + 1e-4); return [x, lo(x, z), z]; }, opts), radius * 6, radius),
  ];
  if (cut) {
    // The two cut faces look away from the part, each to its own side.
    for (const [alpha, turned] of [[a1, false], [a0, true]] as const) {
      const g = gridGeometry(24, 3, (u, v) => {
        const [x, z] = around(outline, alpha, radius * (turned ? 1 - u : u));
        return [x, lo(x, z) + (hi(x, z) - lo(x, z)) * v, z];
      });
      parts.push(scaleUv(g, radius, h));
    }
  }
  return join(parts);
}

export interface CoatShape {
  /** Radius of the rounded top edge. */
  edge: number;
  /** How far the coating runs out at the foot, as a glaze does on a board. */
  foot: number;
  /** Unevenness of a hand-spread side. */
  wobble: number;
}

/** The coating as one skin: up the side, over a rounded edge and across the top, `t` thick where cut. */
export function coatGeometry(outline: Outline, radius: number, h: number, t: number, cut: Part, { edge, foot, wobble }: CoatShape): THREE.BufferGeometry {
  const profile: [number, number][] = [];
  if (foot > 0) for (let i = 0; i < 6; i++) profile.push([radius + foot * Math.cos((i / 6) * (Math.PI / 2)) ** 2, foot * 2.2 * (i / 6)]);
  const y0 = foot > 0 ? foot * 2.2 : 0;
  for (let i = 0; i <= 14; i++) profile.push([radius, y0 + ((h - edge - y0) * i) / 14]);
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    profile.push([radius - edge + Math.cos(a) * edge, h - edge + Math.sin(a) * edge]);
  }
  const flat = profile.length;
  // The top is flat: four rings draw exactly the surface twelve did.
  for (let i = 1; i <= 4; i++) profile.push([Math.max(1e-4, (radius - edge) * (1 - i / 4)), h]);
  const [a0, a1] = arcOf(cut);
  const n = Math.round((240 * (a1 - a0)) / (Math.PI * 2));
  /** The profile as a spatula leaves it at azimuth α. */
  const spread = (j: number, alpha: number): [number, number] => {
    const [r, y] = profile[j]!;
    const side = j < flat ? Math.min(1, (flat - j) / 8) : 0;
    return [r + (wobble ? side * wobble * (Math.sin(alpha * 5 + y * 9) + 0.6 * Math.sin(alpha * 11 - y * 23) + 0.5 * Math.sin(y * 46 + alpha * 2)) : 0), y];
  };
  const skin = gridGeometry(
    n,
    profile.length - 1,
    (u, v) => {
      const alpha = a0 + (a1 - a0) * (1 - u);
      const [r, y] = spread(Math.round(v * (profile.length - 1)), alpha);
      const [x, z] = around(outline, alpha, r);
      return [x, y, z];
    },
    { wrap: !cut },
  );
  // Texture as laid with twelve rings on the top, so the spatula marks on the side keep their spacing.
  const rows = profile.length - 1;
  const uv = skin.attributes.uv!;
  for (let i = 0; i < uv.count; i++) {
    const j = Math.round(uv.getY(i) * rows);
    uv.setY(i, (j < flat ? j : flat - 1 + (j - flat + 1) * 3) / (rows + 8));
  }
  scaleUv(skin, radius * 6, h + radius);
  if (!cut) return join([skin]);
  // The coating's own cut edge, on both faces: between the skin and the cake inside it.
  const inner: [number, number][] = [[0, h - t], [radius - t, h - t], [radius - t, 0]];
  const faces = [a1, a0].map((alpha, i) => {
    const k = outlineRadius(outline, -alpha);
    const pts = [...profile.map((_, j) => spread(j, alpha)), ...inner].map(([r, y]) => new THREE.Vector2(r * k, y));
    const g = sectionGeometry(pts, alpha, i === 0 ? 1 : -1);
    const count = g.attributes.position!.count;
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    g.setIndex(Array.from({ length: count }, (_, v) => v));
    return g;
  });
  return join([skin, ...faces]);
}

export interface Finger {
  /** Middle, half-width, and how far down it has run. */
  x: number;
  w: number;
  len: number;
}

/**
 * The outline of something that has run down from an edge: `base` far everywhere, and further where
 * a finger has formed. Fingers are straight with round ends and widen into the sheet at the top.
 */
export function runDown(x: number, base: number, fingers: Finger[]): number {
  let l = base;
  for (const f of fingers) {
    const t = Math.abs(x - f.x) / f.w;
    if (t < 1.6) l = Math.max(l, base + f.w * 0.85 * (1 - t / 1.6) ** 2);
    if (t < 1) l = Math.max(l, f.len - f.w * (1 - Math.sqrt(1 - t * t)));
  }
  return l;
}

/**
 * The skin of a liquid on a surface, given how far down it reaches at each x. Full in the middle and
 * rounding off to nothing at its outline, with a bead where each finger stopped. `place` puts a
 * point (along, down, thickness) into the world.
 */
export function pouredGeometry(o: { from: number; to: number; columns: number; top: number; bottom: number; rows: number; reach: (x: number) => number; fingers: Finger[]; thick: number; soft: number; place: (x: number, s: number, t: number) => V3 }): THREE.BufferGeometry {
  const X = (i: number) => o.from + ((o.to - o.from) * i) / o.columns;
  const S = (j: number) => o.top + ((o.bottom - o.top) * j) / o.rows;
  const step = X(1) - X(0);
  const edge = Array.from({ length: o.columns + 1 }, (_, i) => o.reach(X(i)));
  const near = Math.ceil((o.soft * 1.3) / step);
  /** The nearest point of the outline. */
  const nearest = (i: number, s: number): [d: number, x: number, s: number] => {
    let best: [number, number, number] = [Math.abs(edge[i]! - s), X(i), edge[i]!];
    const x = X(i);
    for (let k = Math.max(0, i - near); k < Math.min(o.columns, i + near); k++) {
      const ds = edge[k + 1]! - edge[k]!;
      const t = Math.max(0, Math.min(1, ((x - X(k)) * step + (s - edge[k]!) * ds) / (step * step + ds * ds)));
      const [px, ps] = [X(k) + step * t, edge[k]! + ds * t];
      const d = Math.hypot(px - x, ps - s);
      if (d < best[0]) best = [d, px, ps];
    }
    return best;
  };
  const wet = (i: number, j: number) => i >= 0 && i <= o.columns && j >= 0 && j <= o.rows && S(j) < edge[i]!;
  const id = new Int32Array((o.columns + 1) * (o.rows + 1)).fill(-1);
  const pos: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j <= o.rows; j++) {
    for (let i = 0; i <= o.columns; i++) {
      const inside = wet(i, j);
      if (!inside && ![-1, 0, 1].some((a) => [-1, 0, 1].some((b) => wet(i + a, j + b)))) continue;
      const [d, x, s] = nearest(i, S(j));
      const k = Math.min(1, d / o.soft);
      const bead = o.fingers.reduce((b, f) => Math.max(b, 1 + 0.55 * Math.exp(-(((X(i) - f.x) / f.w) ** 2) - ((S(j) - f.len + f.w) / f.w) ** 2)), 1);
      // Points just outside are drawn in to the outline, which makes it smooth.
      const at = inside ? o.place(X(i), S(j), o.thick * bead * Math.sqrt(1 - (1 - k) ** 2)) : o.place(x, s, 0);
      id[j * (o.columns + 1) + i] = pos.length / 3;
      pos.push(...at);
      uv.push(X(i), S(j));
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < o.rows; j++) {
    for (let i = 0; i < o.columns; i++) {
      const [a, b, c, d] = [id[j * (o.columns + 1) + i]!, id[j * (o.columns + 1) + i + 1]!, id[(j + 1) * (o.columns + 1) + i + 1]!, id[(j + 1) * (o.columns + 1) + i]!];
      if (a < 0 || b < 0 || c < 0 || d < 0 || !(wet(i, j) || wet(i + 1, j) || wet(i, j + 1) || wet(i + 1, j + 1))) continue;
      idx.push(a, c, b, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Glaze or caramel poured over a cake: a sheet across the top that runs over the rounded edge and
 * down the side in fingers of different lengths. It lies on a coating of the same size and edge.
 * `fine` draws its outline more smoothly, for pictures.
 */
export function dripGeometry(outline: Outline, radius: number, h: number, edge: number, cut: Part, seed: number, fine = 1): THREE.BufferGeometry {
  const r = seeded(seed);
  const T = 0.017;
  const base = 0.02;
  const fingers: Finger[] = [];
  for (let a = 0.07; a < Math.PI * 2 - 0.05; ) {
    const w = 0.046 + r() * 0.026;
    fingers.push({ x: a + w, w: w * radius, len: h * (0.1 + r() ** 1.4 * 0.5) });
    a += w * 2 + 0.03 + r() * 0.09;
  }
  for (const f of fingers) f.x *= radius;
  const [a0, a1] = arcOf(cut);
  const arc = (edge * Math.PI) / 2;
  const TOP = 5;
  const ARC = 8;
  /** A point `s` along the way from the rim of the flat top (below 0) over the edge and down, `lift` off the coating. */
  const along = (alpha: number, s: number, lift: number): V3 => {
    let rr: number;
    let y: number;
    if (s < 0) [rr, y] = [radius - edge + s, h + lift];
    else if (s < arc) {
      const t = s / edge;
      [rr, y] = [radius - edge + Math.sin(t) * (edge + lift), h - edge + Math.cos(t) * (edge + lift)];
    } else [rr, y] = [radius + lift, h - edge - (s - arc)];
    const [x, z] = around(outline, alpha, Math.max(1e-4, rr));
    return [x, y, z];
  };
  const columns = Math.round(((1040 * (a1 - a0)) / (Math.PI * 2)) * fine);
  const across = (j: number) => (j <= TOP ? -(radius - edge) * (1 - j / TOP) : (arc * (j - TOP)) / ARC);
  const sheet = gridGeometry(columns, TOP + ARC, (u, v) => along(a1 + (a0 - a1) * u, across((1 - v) * (TOP + ARC)), T));
  const longest = Math.max(...fingers.map((f) => f.len)) + 0.01;
  const side = pouredGeometry({
    from: a0 * radius,
    to: a1 * radius,
    columns,
    top: 0,
    bottom: longest,
    rows: Math.round((longest / 0.0075) * fine),
    reach: (x) => runDown(x, base, fingers),
    fingers,
    thick: T,
    soft: 0.034,
    place: (x, s, t) => along(x / radius, arc + s, t + 0.0005),
  });
  // Seen from outside, azimuth runs to the left: turn the skin to face out.
  flip(side);
  if (!cut) return join([sheet, side]);
  const caps = [a0, a1].map((alpha, k) => gridGeometry(1, TOP + ARC, (u, v) => along(alpha, across((1 - v) * (TOP + ARC)), T * (k === 0 ? 1 - u : u))));
  return join([sheet, side, ...caps]);
}

/** Turns a surface inside out. */
function flip(g: THREE.BufferGeometry): void {
  const i = g.index!;
  for (let k = 0; k < i.count; k += 3) {
    const b = i.getX(k + 1);
    i.setX(k + 1, i.getX(k + 2));
    i.setX(k + 2, b);
  }
  g.computeVertexNormals();
}

/** A pastry case with a fluted side: base and wall in one, open at the top. */
export function tartCaseGeometry(radius: number, h: number, base: number, cut: boolean): THREE.BufferGeometry {
  const t = radius * 0.075;
  const rim: [number, number][] = [[radius * 0.955, 0], [radius * 0.975, h * 0.5], [radius, h * 0.94], [radius - t * 0.18, h], [radius - t * 0.5, h * 1.015], [radius - t * 0.85, h], [radius - t, h * 0.94], [radius - t, base]];
  const [a0, a1] = arcOf(cut);
  /** A point of the rim's profile, pressed into flutes and a little uneven, as [distance, height]. */
  const pressed = (j: number, alpha: number): [number, number] => {
    const [r, y] = rim[j]!;
    const flute = j < 5 ? 0.013 * Math.abs(Math.cos(alpha * 21)) ** 0.7 * (j === 0 ? 0.6 : 1) : 0;
    return [r + flute, y + (j > 2 && j < 7 ? 0.004 * Math.sin(alpha * 17 + r * 9) : 0)];
  };
  const skin = gridGeometry(
    cut ? 360 : 480,
    rim.length - 1,
    (u, v) => {
      const alpha = a0 + (a1 - a0) * (1 - u);
      const [r, y] = pressed(Math.round(v * (rim.length - 1)), alpha);
      return [Math.cos(alpha) * r, y, Math.sin(alpha) * r];
    },
    { wrap: !cut },
  );
  const parts = [scaleUv(skin, radius * 6, h * 2), layerGeometry("round", radius - t, base, cut, 0, true, true)];
  if (cut) {
    for (const [k, alpha] of [0, Math.PI / 2].entries()) {
      const g = sectionGeometry(rim.map((_, j) => new THREE.Vector2(...pressed(j, k === 0 ? a1 : a0))).concat(new THREE.Vector2(radius - t, 0)), alpha, k === 0 ? 1 : -1);
      const count = g.attributes.position!.count;
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
      g.setIndex(Array.from({ length: count }, (_, v) => v));
      parts.push(g);
    }
  }
  return join(parts);
}

/** The gold card a finished cake stands on. Its top is at y = 0. */
export function boardGeometry(outline: Outline, radius: number, t = 0.014): THREE.BufferGeometry {
  const p: [number, number][] = [[radius * 0.98, -t], [radius, -t * 0.85], [radius, -t * 0.15], [radius * 0.99, 0], [1e-4, 0]];
  const g = gridGeometry(200, p.length - 1, (u, v) => {
    const [r, y] = p[Math.round(v * (p.length - 1))]!;
    const [x, z] = around(outline, (1 - u) * Math.PI * 2, r);
    return [x, y, z];
  }, { wrap: true });
  return weld(toCreasedNormals(g, Math.PI / 5), g);
}

/** A point on the outline at world azimuth α (radians), at distance factor f (1 = on the edge). */
export function pointOnTop(outline: Outline, radius: number, alpha: number, f: number, y: number): THREE.Vector3 {
  const theta = -alpha;
  const r = outlineRadius(outline, theta) * radius * f;
  return new THREE.Vector3(Math.cos(theta) * r, y, -Math.sin(theta) * r);
}

/** True when world azimuth α falls in the removed quarter. */
export function inCut(alpha: number): boolean {
  const a = ((alpha % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return a > -0.05 && a < Math.PI / 2 + 0.05;
}

/** Dome profile: radius at height y for a dome of base radius R and height H (an ellipse). */
export function domeRadius(R: number, H: number, y: number): number {
  const t = Math.max(0, Math.min(1, y / H));
  return R * Math.sqrt(Math.max(0, 1 - t * t));
}

/** A flat face in the vertical plane at world azimuth α, from a 2D outline (u along the radius, v up). */
export function sectionGeometry(points: THREE.Vector2[], alpha: number, facing: 1 | -1): THREE.BufferGeometry {
  const tris = THREE.ShapeUtils.triangulateShape(points, []);
  const pos: number[] = [];
  const dir = new THREE.Vector3(Math.cos(alpha), 0, Math.sin(alpha));
  for (const tri of tris) {
    const order = facing === 1 ? tri : [tri[0]!, tri[2]!, tri[1]!];
    for (const idx of order) {
      const p = points[idx]!;
      pos.push(dir.x * p.x, p.y, dir.z * p.x);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A dome shell (outside of a dome cake), optionally with the front-right quarter removed. */
export function domeShellGeometry(R: number, H: number, cut: boolean): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 32;
  for (let i = 0; i <= n; i++) {
    const y = (H * i) / n;
    pts.push(new THREE.Vector2(Math.max(0.0001, domeRadius(R, H, y)), y));
  }
  // Lathe sweeps from +z towards +x; leave out α ∈ (0, π/2).
  const geo = cut ? new THREE.LatheGeometry(pts, 72, Math.PI / 2, Math.PI * 1.5) : new THREE.LatheGeometry(pts, 96);
  geo.computeVertexNormals();
  return geo;
}

/** Random numbers that repeat for the same seed, so a cake always looks the same. */
export function seeded(seed: number) {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
