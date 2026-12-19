"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { domeRadius, domeShellGeometry, sectionGeometry } from "./geometry";
import { coatingMaterial, layerMaterial } from "./materials";
import type { SpecTier } from "./spec";

/** A dome entremet: a glazed half-sphere, optionally cut to show its layers following the curve. */
export function DomeCake({ tier, cut }: { tier: SpecTier; cut: boolean }) {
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
      <mesh geometry={parts.shell} material={coatingMaterial(c?.kind ?? "glaze", c?.color ?? "#1A0C07")} castShadow receiveShadow>
        {null}
      </mesh>
      {parts.faces.map((f, i) => (
        <mesh key={i} geometry={f.g} material={layerMaterial(f.kind, f.color)} />
      ))}
    </group>
  );
}
