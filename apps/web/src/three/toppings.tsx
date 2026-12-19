"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { inCut, pointOnTop, seeded, slabGeometry } from "./geometry";
import { dustTexture, metalMaterial, plainMaterial } from "./materials";
import type { Outline, SpecTopping } from "./spec";

/*
 * Decorations. Each kind is one small procedural geometry drawn many times with an InstancedMesh,
 * so even a hundred sprinkles cost one draw call.
 */

export interface Surface {
  outline: Outline;
  radius: number;
  y: number;
  cut: boolean;
  /** On a lower tier, only the ring outside the tier above is free (fraction of the radius). */
  ledge?: number;
}

interface Placement {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: number;
  color?: THREE.Color;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = geoCache.get(key);
  if (hit) return hit;
  const g = make();
  geoCache.set(key, g);
  return g;
}

function raspberryGeometry() {
  return geo("raspberry", () => {
    const parts: THREE.BufferGeometry[] = [];
    const r = seeded(11);
    for (let i = 0; i < 26; i++) {
      const y = -0.9 + (i / 26) * 1.7;
      const ring = Math.sqrt(Math.max(0.05, 1 - (y * y) / 1.1));
      const a = i * 2.4;
      const s = new THREE.SphereGeometry(0.33, 8, 6);
      s.translate(Math.cos(a) * ring * 0.62, y * 0.62 + 0.62, Math.sin(a) * ring * 0.62);
      parts.push(s);
    }
    const core = new THREE.SphereGeometry(0.6, 12, 10);
    core.translate(0, 0.62, 0);
    parts.push(core);
    void r;
    return mergeGeometries(parts)!;
  });
}

function strawberryGeometry() {
  return geo("strawberry", () => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const rr = Math.sin(Math.PI * Math.pow(t, 0.8)) * (0.55 + 0.25 * t);
      pts.push(new THREE.Vector2(Math.max(0.001, rr), t * 1.5));
    }
    const g = new THREE.LatheGeometry(pts, 18);
    g.computeVertexNormals();
    return g;
  });
}

function leafGeometry() {
  return geo("leaf", () => {
    const g = new THREE.ConeGeometry(0.5, 0.18, 7, 1, true);
    g.translate(0, 1.55, 0);
    return g;
  });
}

function flowerGeometry() {
  return geo("flower", () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.SphereGeometry(0.5, 10, 8);
      p.scale(1, 0.22, 0.6);
      p.translate(0.55, 0.12, 0);
      p.rotateY((i / 6) * Math.PI * 2);
      p.rotateZ(0.12);
      parts.push(p);
    }
    for (let i = 0; i < 5; i++) {
      const p = new THREE.SphereGeometry(0.36, 10, 8);
      p.scale(1, 0.3, 0.6);
      p.translate(0.32, 0.3, 0);
      p.rotateY((i / 5) * Math.PI * 2 + 0.4);
      parts.push(p);
    }
    return mergeGeometries(parts)!;
  });
}

function leafFlakeGeometry() {
  return geo("goldleaf", () => {
    const s = new THREE.Shape();
    const r = seeded(5);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = 0.6 + r() * 0.5;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr * 0.7;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 3) * 0.08 + Math.cos(p.getZ(i) * 4) * 0.05);
    g.computeVertexNormals();
    return g;
  });
}

function meringueGeometry() {
  return geo("meringue", () => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      pts.push(new THREE.Vector2(Math.max(0.001, Math.pow(1 - t, 1.6) * 0.7 * (1 + 0.08 * Math.sin(t * 30))), t * 1.3));
    }
    const g = new THREE.LatheGeometry(pts, 10);
    g.computeVertexNormals();
    return g;
  });
}

function macaronGeometry() {
  return geo("macaron", () => {
    const top = new THREE.SphereGeometry(0.6, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    top.scale(1, 0.5, 1);
    top.translate(0, 0.42, 0);
    const bottom = new THREE.SphereGeometry(0.6, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    bottom.scale(1, 0.5, 1);
    bottom.translate(0, 0.25, 0);
    return mergeGeometries([top, bottom])!;
  });
}

function curlGeometry() {
  return geo("curl", () => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push(new THREE.Vector3(Math.cos(t * 12) * 0.18, Math.sin(t * 12) * 0.18, t * 1.4 - 0.7));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.07, 6, false);
  });
}

function sailGeometry() {
  return geo("sail", () => {
    const g = new THREE.CylinderGeometry(1.2, 1.2, 1.1, 24, 1, true, 0, Math.PI * 0.55);
    g.translate(0, 0.55, -1.0);
    return g;
  });
}

const SPRINKLE_COLORS = ["#E8607B", "#F4C542", "#6CC1D6", "#FFFFFF", "#9C6ADE", "#7BC67E"];

function surfacePoints(surface: Surface, count: number, seed: number, band: [number, number], arc: [number, number] = [0, Math.PI * 2]): THREE.Vector3[] {
  const r = seeded(seed);
  const out: THREE.Vector3[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    const alpha = arc[0] + r() * (arc[1] - arc[0]);
    if (surface.cut && inCut(alpha)) continue;
    const lo = Math.max(band[0], surface.ledge ?? 0);
    const hi = Math.max(lo + 0.02, band[1]);
    const f = lo + Math.sqrt(r()) * (hi - lo);
    out.push(pointOnTop(surface.outline, surface.radius, alpha, f, surface.y));
  }
  return out;
}

/** Evenly spaced points around the top edge (skipping the cut). */
function crownPoints(surface: Surface, count: number, f: number, phase = 0): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const total = surface.cut ? Math.round(count / 0.75) : count;
  for (let i = 0; i < total; i++) {
    const alpha = phase + (i / total) * Math.PI * 2;
    if (surface.cut && inCut(alpha)) continue;
    out.push(pointOnTop(surface.outline, surface.radius, alpha, f, surface.y));
  }
  return out;
}

function Instances({ geometry, material, items, castShadow = true }: { geometry: THREE.BufferGeometry; material: THREE.Material; items: Placement[]; castShadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    items.forEach((it, i) => {
      q.setFromEuler(it.rot);
      m.compose(it.pos, q, new THREE.Vector3(it.scale, it.scale, it.scale));
      mesh.setMatrixAt(i, m);
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (items.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={castShadow} />;
}

export function Topping({ topping, surface, seed, decorColor, scale }: { topping: SpecTopping; surface: Surface; seed: number; decorColor: string; scale?: number }) {
  // Decorations are sized from the surface they sit on, unless a size is given.
  const R = scale !== undefined ? scale / 0.07 : surface.radius;
  const parts = useMemo(() => {
    const r = seeded(seed * 7 + topping.count);
    const rot = () => new THREE.Euler(r() * 0.4 - 0.2, r() * Math.PI * 2, r() * 0.4 - 0.2);
    const list: { geometry: THREE.BufferGeometry; material: THREE.Material; items: Placement[] }[] = [];
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, pts: THREE.Vector3[], scale: number, opts: { lift?: number; jitter?: number; rotate?: () => THREE.Euler; colors?: string[] } = {}) =>
      list.push({
        geometry,
        material,
        items: pts.map((p) => ({
          pos: p.clone().add(new THREE.Vector3(0, opts.lift ?? 0, 0)),
          rot: (opts.rotate ?? rot)(),
          scale: scale * (1 + ((opts.jitter ?? 0.2) * (r() - 0.5))),
          color: opts.colors ? new THREE.Color(opts.colors[Math.floor(r() * opts.colors.length)]!) : undefined,
        })),
      });
    const n = topping.count;
    switch (topping.model) {
      case "raspberry":
        add(raspberryGeometry(), plainMaterial(topping.color ?? "#B3203A", { roughness: 0.45, clearcoat: 0.4 }), crownPoints(surface, n, 0.78, 0.3), R * 0.07);
        break;
      case "berries":
        add(raspberryGeometry(), plainMaterial("#B3203A", { roughness: 0.45, clearcoat: 0.4 }), surfacePoints(surface, Math.ceil(n / 2), seed, [0.55, 0.85], [Math.PI * 0.6, Math.PI * 1.6]), R * 0.065);
        add(new THREE.SphereGeometry(1, 14, 10), plainMaterial("#2F2C5C", { roughness: 0.55 }), surfacePoints(surface, Math.floor(n / 2), seed + 3, [0.5, 0.85], [Math.PI * 0.6, Math.PI * 1.6]), R * 0.045, { lift: R * 0.04 });
        break;
      case "blueberry":
        add(new THREE.SphereGeometry(1, 14, 10), plainMaterial("#2F2C5C", { roughness: 0.55 }), surfacePoints(surface, n, seed, [0.4, 0.85]), R * 0.05, { lift: R * 0.045 });
        break;
      case "strawberry": {
        const pts = crownPoints(surface, n, 0.72, 0.15);
        add(strawberryGeometry(), plainMaterial(topping.color ?? "#C8202F", { roughness: 0.3, clearcoat: 0.6 }), pts, R * 0.11, { rotate: () => new THREE.Euler(r() * 0.5, r() * 6, r() * 0.5) });
        break;
      }
      case "pistachio":
        add(new THREE.DodecahedronGeometry(1, 0), plainMaterial("#93A85A", { roughness: 0.7 }), surfacePoints(surface, n, seed, [0.7, 0.98]), R * 0.022, {
          lift: R * 0.01,
          jitter: 0.8,
          colors: ["#93A85A", "#A8BD6B", "#7D8F45", "#8E5A6B"],
        });
        break;
      case "hazelnut":
        add(new THREE.SphereGeometry(1, 14, 10), plainMaterial("#8A5A32", { roughness: 0.5, clearcoat: 0.3 }), crownPoints(surface, n, 0.8, 0.5), R * 0.06, { lift: R * 0.05 });
        break;
      case "coconut":
        add(leafFlakeGeometry(), plainMaterial("#F7F3EC", { roughness: 0.8 }), surfacePoints(surface, n, seed, [0, 0.95]), R * 0.05, { lift: 0.004, rotate: () => new THREE.Euler(r() * 0.8, r() * 6, r() * 0.8) });
        break;
      case "sprinkles":
        add(new THREE.CapsuleGeometry(0.25, 1, 2, 6), plainMaterial("#ffffff", { roughness: 0.4 }), surfacePoints(surface, n, seed, [0, 0.95]), R * 0.012, {
          lift: 0.006,
          rotate: () => new THREE.Euler(Math.PI / 2, r() * 6, 0),
          colors: SPRINKLE_COLORS,
        });
        break;
      case "crumbs":
        add(new THREE.DodecahedronGeometry(1, 0), plainMaterial(topping.color ?? "#8E1F2C", { roughness: 0.95 }), surfacePoints(surface, n, seed, [0.75, 1]), R * 0.02, { jitter: 0.9 });
        break;
      case "halva":
        add(new THREE.DodecahedronGeometry(1, 0), plainMaterial("#E0CFAA", { roughness: 0.9 }), surfacePoints(surface, n, seed, [0.1, 0.9]), R * 0.035, { jitter: 0.8 });
        break;
      case "clementine":
        add(new THREE.CylinderGeometry(1, 1, 0.25, 16, 1, false, 0, Math.PI), plainMaterial("#E8761C", { roughness: 0.3, clearcoat: 0.8 }), crownPoints(surface, n, 0.65, 0.2), R * 0.09, {
          lift: R * 0.06,
          rotate: () => new THREE.Euler(Math.PI / 2 - 0.3, r() * 6, 0),
        });
        break;
      case "flower":
        add(flowerGeometry(), plainMaterial(topping.color ?? "#F3D4DA", { roughness: 0.6 }), surfacePoints(surface, n, seed, [0.45, 0.9], [Math.PI * 0.7, Math.PI * 1.5]), Math.max(R * 0.2, 0.12), {
          colors: [topping.color ?? "#E9C6CC", "#FFFFFF", "#F2D9C4"],
        });
        break;
      case "goldleaf":
        add(leafFlakeGeometry(), metalMaterial(topping.color ?? "#D4AF5A"), surfacePoints(surface, n + 3, seed, [0.45, 0.95], [Math.PI * 0.65, Math.PI * 1.45]), R * 0.085, { lift: 0.004, jitter: 0.6 });
        break;
      case "macaron":
        add(macaronGeometry(), plainMaterial(topping.color && topping.color !== "#ffffff" ? topping.color : "#E9B7BE", { roughness: 0.65 }), crownPoints(surface, n, 0.72, 0.4), R * 0.11, {
          rotate: () => new THREE.Euler(-0.5 - r() * 0.3, r() * 6, 0),
          colors: ["#E9B7BE", "#B8D08B", "#F4E1A6", "#C9A9D9", "#FFFFFF"],
        });
        break;
      case "meringue":
        add(meringueGeometry(), plainMaterial("#FBF6EE", { roughness: 0.7 }), surfacePoints(surface, n, seed, [0.2, 0.86]), Math.max(R * 0.13, 0.09));
        break;
      case "sail":
        add(sailGeometry(), plainMaterial("#3A2016", { roughness: 0.25, clearcoat: 0.6 }), [new THREE.Vector3(0, surface.y, 0)], R * 0.55, { rotate: () => new THREE.Euler(0, Math.PI * 1.25, 0) });
        break;
      case "pearl":
        add(new THREE.SphereGeometry(1, 14, 10), metalMaterial(decorColor), crownPoints(surface, n, 0.96), R * 0.022, { lift: R * 0.02, jitter: 0.05 });
        break;
      case "fig":
        add(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), plainMaterial("#5B2A4A", { roughness: 0.5 }), crownPoints(surface, n, 0.65, 0.6), R * 0.09, {
          rotate: () => new THREE.Euler(-Math.PI / 2 + 0.3, r() * 6, 0),
        });
        break;
      case "pomegranate":
        add(new THREE.SphereGeometry(1, 10, 8), plainMaterial("#A6122B", { roughness: 0.15, clearcoat: 1 }), surfacePoints(surface, n, seed, [0, 0.9]), R * 0.018, { lift: R * 0.015 });
        break;
      case "curl":
        add(curlGeometry(), plainMaterial("#3A2016", { roughness: 0.4, clearcoat: 0.4 }), surfacePoints(surface, n, seed, [0.2, 0.8]), R * 0.09, { lift: R * 0.03 });
        break;
      case "truffle":
        add(new THREE.SphereGeometry(1, 16, 12), plainMaterial("#2A170F", { roughness: 0.9 }), crownPoints(surface, n, 0.72, 0.1), R * 0.06, { lift: R * 0.055 });
        break;
      case "nibs":
        add(new THREE.DodecahedronGeometry(1, 0), plainMaterial("#3A2016", { roughness: 0.6 }), surfacePoints(surface, n, seed, [0, 0.95]), R * 0.014, { jitter: 0.9 });
        break;
      default:
        break;
    }
    return list;
  }, [topping, surface, seed, decorColor, R]);
  return (
    <>
      {parts.map((p, i) => (
        <Instances key={i} geometry={p.geometry} material={p.material} items={p.items} />
      ))}
      {topping.model === "strawberry" ? (
        <Instances geometry={leafGeometry()} material={plainMaterial("#3F7A3A", { roughness: 0.6 })} items={parts[0]?.items ?? []} castShadow={false} />
      ) : null}
    </>
  );
}

/** Candles stand on the top tier; flames glow. */
export function Candles({ surface, model, count }: { surface: Surface; model: string; count: number }) {
  const items = useMemo(() => {
    const pts = crownPoints(surface, Math.max(1, Math.min(count, 12)), 0.45, 1.2);
    return pts.map((p) => ({ pos: p, rot: new THREE.Euler(), scale: 1 }));
  }, [surface, count]);
  const R = surface.radius;
  // Number candles: tall gold candles (the numbers themselves are piped by hand to order).
  if (model === "number") {
    return (
      <>
        {items.map((it, i) => (
          <group key={i} position={it.pos}>
            <mesh position={[0, R * 0.2, 0]} castShadow material={metalMaterial("#D9B866")}>
              <cylinderGeometry args={[R * 0.03, R * 0.03, R * 0.4, 12]} />
            </mesh>
            <mesh position={[0, R * 0.44, 0]} material={plainMaterial("#FFB547", { emissive: "#FF9A2E" })}>
              <sphereGeometry args={[R * 0.03, 10, 8]} />
            </mesh>
          </group>
        ))}
      </>
    );
  }
  const sparkler = model === "sparklers";
  return (
    <>
      {items.map((it, i) => (
        <group key={i} position={it.pos}>
          <mesh position={[0, R * (sparkler ? 0.3 : 0.15), 0]} castShadow material={sparkler ? metalMaterial("#BFC3C7") : plainMaterial(["#F2C1CB", "#BFE0EA", "#F6E3A1"][i % 3]!, { roughness: 0.5 })}>
            <cylinderGeometry args={[R * (sparkler ? 0.006 : 0.018), R * (sparkler ? 0.006 : 0.018), R * (sparkler ? 0.6 : 0.3), 8]} />
          </mesh>
          <mesh position={[0, R * (sparkler ? 0.62 : 0.34), 0]} material={plainMaterial("#FFB547", { emissive: "#FF9A2E" })}>
            <sphereGeometry args={[R * (sparkler ? 0.035 : 0.025), 10, 8]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** A light dusting (cocoa or icing sugar) over the top, following the cake's outline. */
export function Dusting({ surface, color }: { surface: Surface; color: string }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, alphaMap: dustTexture(), opacity: 0.85, depthWrite: false }), [color]);
  const g = useMemo(() => slabGeometry(surface.outline, surface.radius * 0.99, 0.002, surface.cut), [surface]);
  return <mesh geometry={g} position={[0, surface.y + 0.001, 0]} material={mat} />;
}
