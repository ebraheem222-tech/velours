"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { domeRadius, domeShellGeometry, sectionGeometry } from "./geometry";
import { coatingMaterial, layerMaterial } from "./materials";
import type { SpecTier } from "./spec";
import { Piece } from "./toppings";

/** Height of the dome's surface at distance r from its middle. */
const domeHeight = (R: number, H: number, r: number) => H * Math.sqrt(Math.max(0, 1 - (r / R) ** 2));

/** A dome entremet: a glazed half-sphere, optionally cut to show its layers following the curve. */
export function DomeCake({ tier, cut, seed = 1 }: { tier: SpecTier; cut: boolean; seed?: number }) {
  const R = tier.radius;
  const layers = tier.layers;
  const H = Math.max(layers.reduce((s, l) => s + l.h, 0) * 1.25, R * 0.78);
  const parts = useMemo(() => {
    const shell = domeShellGeometry(R, H, cut);
    if (!cut) return { shell, faces: [] as { g: THREE.BufferGeometry; color: string; kind: string }[] };
    // Each layer's band of the cut faces, following the dome's curve.
    const faces: { g: THREE.BufferGeometry; color: string; kind: string }[] = [];
    const total = layers.reduce((s, l) => s + l.h, 0);
    let y = 0;
    layers.forEach((l, i) => {
      const y0 = (y / total) * H;
      y += l.h;
      const y1 = i === layers.length - 1 ? H : (y / total) * H;
      const pts: THREE.Vector2[] = [new THREE.Vector2(0, y0)];
      const steps = 8;
      for (let k = 0; k <= steps; k++) {
        const yy = y0 + ((y1 - y0) * k) / steps;
        pts.push(new THREE.Vector2(domeRadius(R, H, yy) * 0.985, yy));
      }
      pts.push(new THREE.Vector2(0, y1));
      faces.push({ g: sectionGeometry(pts, 0, 1), color: l.color, kind: l.kind });
      faces.push({ g: sectionGeometry(pts, Math.PI / 2, -1), color: l.color, kind: l.kind });
    });
    return { shell, faces };
  }, [R, H, cut, layers]);
  const c = tier.coating;
  return (
    <group>
      {/* Its crown: a flake of gold leaf and a few chocolate pearls. */}
      <Piece model="goldleaf" position={[-R * 0.12, H * 0.985, -R * 0.1]} size={R * 0.2} seed={seed} rotation={[-0.15, seed, 0.1]} />
      {[0, 1, 2].map((i) => (
        <Piece key={i} model="crisp" position={[-R * (0.3 + 0.1 * (i % 2)), domeHeight(R, H, R * (0.36 + 0.07 * i)) - 0.005, -R * (0.02 + i * 0.12)]} size={R * (0.06 - i * 0.012)} color="#D9A441" seed={seed + i} />
      ))}
      <mesh geometry={parts.shell} material={coatingMaterial(c?.kind ?? "glaze", c?.color ?? "#1A0C07")} castShadow receiveShadow>
        {null}
      </mesh>
      {parts.faces.map((f, i) => (
        <mesh key={i} geometry={f.g} material={layerMaterial(f.kind, f.color)} />
      ))}
    </group>
  );
}
