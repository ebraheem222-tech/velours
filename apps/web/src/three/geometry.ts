import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

/** Distance from the centre to the outline at shape angle θ, for an outline of "radius" 1. */
export function outlineRadius(outline: Outline, theta: number): number {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  switch (outline) {
    case "square":
      return 0.9 / Math.max(Math.abs(c), Math.abs(s));
    case "hexagon": {
      const seg = Math.PI / 3;
      let a = ((theta % seg) + seg) % seg;
      a -= seg / 2;
      return (Math.cos(Math.PI / 6) * 1.02) / Math.cos(a);
    }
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
  const creased = toCreasedNormals(geo, Math.PI / 5);
  geo.dispose();
  creased.computeBoundingSphere();
  return creased;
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
