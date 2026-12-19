"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { inCut, outlineRadius, pointOnTop, ringGeometry, seeded, slabGeometry } from "./geometry";
import { coatingMaterial, layerMaterial, plainMaterial } from "./materials";
import type { CakeSpec, SpecTier } from "./spec";
import { Candles, Dusting, Topping, type Surface } from "./toppings";
import { Assortment } from "./assortments";
import { DomeCake } from "./dome";

/**
 * Animation state for the scroll story. Each value goes from 0 to 1 (layers from 0 to the number of
 * layers). When absent, the cake is drawn finished.
 */
export interface Reveal {
  layers: number;
  coating: number;
  toppings: number;
  open: number;
}

interface TierLayout {
  tier: SpecTier;
  y0: number;
  height: number;
  inner: number;
}

export function layoutTiers(spec: CakeSpec): TierLayout[] {
  let y = 0;
  return spec.tiers.map((tier) => {
    const t = tier.coating && tier.coating.kind !== "naked" ? tier.coating.t : 0;
    const height = tier.layers.reduce((s, l) => s + l.h, 0) + t;
    const out = { tier, y0: y, height, inner: tier.radius - t };
    y += height;
    return out;
  });
}

function easeOut(x: number) {
  const c = Math.max(0, Math.min(1, x));
  return 1 - (1 - c) ** 3;
}

function Layers({ t, cut, reveal, offset }: { t: TierLayout; cut: boolean; reveal?: MutableRefObject<Reveal>; offset: number }) {
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const geos = useMemo(() => {
    let y = t.y0;
    return t.tier.layers.map((l) => {
      const g = slabGeometry(t.tier.outline, t.inner, l.h, cut);
      const at = y;
      y += l.h;
      return { g, y: at, l };
    });
  }, [t, cut]);
  useFrame(() => {
    if (!reveal) return;
    geos.forEach((_, i) => {
      const m = meshes.current[i];
      if (!m) return;
      const p = easeOut(reveal.current.layers - (offset + i));
      m.visible = p > 0.001;
      m.position.y = (1 - p) * 1.2;
    });
  });
  return (
    <>
      {geos.map(({ g, y, l }, i) => (
        <group key={i} position={[0, y, 0]}>
          <mesh
            ref={(el) => {
              meshes.current[i] = el;
            }}
            geometry={g}
            material={layerMaterial(l.kind, l.color)}
            castShadow
            receiveShadow
          />
        </group>
      ))}
    </>
  );
}

function Coating({ t, cut, reveal }: { t: TierLayout; cut: boolean; reveal?: MutableRefObject<Reveal> }) {
  const c = t.tier.coating;
  const group = useRef<THREE.Group>(null);
  const geos = useMemo(() => {
    if (!c) return null;
    const wall = ringGeometry(t.tier.outline, t.tier.radius, t.inner - 0.0005, t.height, cut);
    const top = c.kind === "naked" ? null : slabGeometry(t.tier.outline, t.inner, c.t, cut, Math.min(c.t * 0.45, 0.01));
    return { wall, top };
  }, [c, t, cut]);
  useFrame(() => {
    if (!reveal || !group.current) return;
    const p = easeOut(reveal.current.coating);
    group.current.visible = p > 0.001;
    group.current.scale.set(1 + (1 - p) * 0.08, Math.max(0.001, p), 1 + (1 - p) * 0.08);
    group.current.position.y = t.y0 + (1 - p) * t.height;
  });
  if (!c || !geos) return null;
  const mat = coatingMaterial(c.kind, c.color);
  return (
    <group ref={group} position={[0, t.y0, 0]}>
      <mesh geometry={geos.wall} material={mat} castShadow receiveShadow />
      {geos.top ? <mesh geometry={geos.top} material={mat} position={[0, t.height - c.t, 0]} castShadow receiveShadow /> : null}
    </group>
  );
}

function Drip({ t, cut, color }: { t: TierLayout; cut: boolean; color: string }) {
  const items = useMemo(() => {
    const r = seeded(Math.round(t.tier.radius * 1000));
    const out: { pos: THREE.Vector3; len: number }[] = [];
    const n = 26;
    for (let i = 0; i < n; i++) {
      const alpha = (i / n) * Math.PI * 2 + r() * 0.1;
      if (cut && inCut(alpha)) continue;
      const len = t.height * (0.15 + r() * 0.45);
      out.push({ pos: pointOnTop(t.tier.outline, t.tier.radius, alpha, 1.004, t.y0 + t.height), len });
    }
    return out;
  }, [t, cut]);
  const mat = plainMaterial(color, { roughness: 0.15, clearcoat: 1 });
  const pool = useMemo(() => slabGeometry(t.tier.outline, t.tier.radius * 0.995, 0.012, cut, 0.005), [t, cut]);
  const w = t.tier.radius * 0.035;
  return (
    <group>
      <mesh geometry={pool} material={mat} position={[0, t.y0 + t.height - 0.004, 0]} />
      {items.map((d, i) => (
        <mesh key={i} position={[d.pos.x, d.pos.y - d.len / 2, d.pos.z]} material={mat} castShadow>
          <capsuleGeometry args={[w, d.len, 4, 8]} />
        </mesh>
      ))}
    </group>
  );
}

/** A dark chocolate plaque with the message written in white chocolate. */
function Plaque({ text, surface, font }: { text: string; surface: Surface; font: string }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#2B1710";
    ctx.beginPath();
    ctx.roundRect(4, 4, 504, 184, 40);
    ctx.fill();
    ctx.fillStyle = "#F4EBDD";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let size = 88;
    do {
      ctx.font = `${size}px ${font}`;
      size -= 4;
    } while (ctx.measureText(text).width > 440 && size > 24);
    ctx.direction = /[֐-ۿ]/.test(text) ? "rtl" : "ltr";
    ctx.fillText(text, 256, 100);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [text, font]);
  const w = surface.radius * 0.9;
  return (
    <mesh position={[-surface.radius * 0.1, surface.y + 0.006, -surface.radius * 0.25]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[w, w * 0.375]} />
      <meshStandardMaterial map={tex} roughness={0.35} transparent />
    </mesh>
  );
}

function TartCake({ spec, cut }: { spec: CakeSpec; cut: boolean }) {
  const tier = spec.tiers[0]!;
  const R = tier.radius;
  const [crust, ...rest] = tier.layers;
  const filling = rest.filter((l) => l.kind !== "meringue");
  const meringue = rest.find((l) => l.kind === "meringue");
  const base = crust?.h ?? 0.05;
  const fillH = filling.reduce((s, l) => s + l.h, 0);
  const wallH = base + fillH + 0.01;
  const geos = useMemo(
    () => ({
      wall: ringGeometry("round", R, R * 0.92, wallH, cut),
      base: slabGeometry("round", R * 0.93, base, cut),
      fills: filling.map((l) => slabGeometry("round", R * 0.925, l.h, cut)),
    }),
    [R, wallH, base, cut, filling],
  );
  const crustMat = layerMaterial("crust", crust?.color ?? "#D8A35C");
  let y = base;
  const surface: Surface = { outline: "round", radius: R * 0.85, y: base + fillH, cut };
  return (
    <group>
      <mesh geometry={geos.wall} material={crustMat} castShadow receiveShadow />
      <mesh geometry={geos.base} material={crustMat} castShadow receiveShadow />
      {filling.map((l, i) => {
        const at = y;
        y += l.h;
        return <mesh key={i} geometry={geos.fills[i]} material={layerMaterial(l.kind, l.color)} position={[0, at, 0]} receiveShadow />;
      })}
      {meringue ? <Topping topping={{ model: "meringue", count: 16, color: meringue.color }} surface={surface} seed={9} decorColor={spec.decorColor} /> : null}
    </group>
  );
}

export function CakeModel({ spec, cut = true, seed = 1, reveal, font = "Georgia, serif" }: { spec: CakeSpec; cut?: boolean; seed?: number; reveal?: MutableRefObject<Reveal>; font?: string }) {
  const tiers = useMemo(() => layoutTiers(spec), [spec]);
  const toppingGroup = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!reveal || !toppingGroup.current) return;
    const p = easeOut(reveal.current.toppings);
    toppingGroup.current.visible = p > 0.001;
    toppingGroup.current.position.y = (1 - p) * 0.6;
    toppingGroup.current.scale.setScalar(0.6 + 0.4 * p);
  });

  if (spec.form === "assortment") return <Assortment spec={spec} seed={seed} />;
  if (spec.form === "dome") return <DomeCake tier={spec.tiers[0]!} cut={cut} />;
  if (spec.form === "tart") return <TartCake spec={spec} cut={cut} />;

  const top = tiers[tiers.length - 1]!;
  const topSurface: Surface = { outline: top.tier.outline, radius: top.inner * 0.98, y: top.y0 + top.height, cut: cut && tiers.length === 1 };
  let layerOffset = 0;
  return (
    <group>
      {tiers.map((t, i) => {
        // Upper tiers of a tiered cake are drawn whole; only the bottom tier is cut open.
        const tierCut = cut && i === 0;
        const el = (
          <group key={i}>
            <Layers t={t} cut={tierCut} reveal={reveal} offset={layerOffset} />
            <Coating t={t} cut={tierCut} reveal={reveal} />
            {spec.drip ? <Drip t={t} cut={tierCut} color={spec.drip} /> : null}
          </group>
        );
        layerOffset += t.tier.layers.length;
        return el;
      })}
      <group ref={toppingGroup}>
        {spec.toppings.map((tp, i) => (
          <Topping key={`${tp.model}-${i}`} topping={tp} surface={tp.model === "pearl" ? { ...topSurface, radius: top.tier.radius } : topSurface} seed={seed + i * 13} decorColor={spec.decorColor} />
        ))}
        {/* Tiered cakes: flowers cascade over the ledges of the lower tiers too. */}
        {tiers.length > 1
          ? spec.toppings
              .filter((tp) => tp.model === "flower")
              .flatMap((tp, k) =>
                tiers.slice(0, -1).map((t, i) => (
                  <Topping
                    key={`cascade-${k}-${i}`}
                    topping={{ ...tp, count: 4 + i }}
                    surface={{ outline: t.tier.outline, radius: t.inner * 0.98, y: t.y0 + t.height, cut: cut && i === 0, ledge: tiers[i + 1]!.tier.radius / t.inner + 0.04 }}
                    seed={seed + 80 + i}
                    decorColor={spec.decorColor}
                  />
                )),
              )
          : null}
        {spec.toppings.some((tp) => tp.model === "pearl")
          ? tiers.slice(0, -1).map((t, i) => (
              <Topping
                key={`pearl-${i}`}
                topping={{ model: "pearl", count: 30 }}
                surface={{ outline: t.tier.outline, radius: t.tier.radius, y: t.y0 + t.height, cut: false }}
                seed={seed + 50 + i}
                decorColor={spec.decorColor}
              />
            ))
          : null}
        {spec.dusting ? <Dusting surface={topSurface} color={spec.dusting} /> : null}
        {spec.candles ? <Candles surface={topSurface} model={spec.candles.model} count={spec.candles.count} /> : null}
        {spec.inscription ? <Plaque text={spec.inscription} surface={topSurface} font={font} /> : null}
      </group>
    </group>
  );
}

/** Radius of the widest tier, for framing. */
export function specRadius(spec: CakeSpec): number {
  if (spec.form === "assortment") return 1.1;
  const t = spec.tiers[0];
  if (!t) return 1;
  const widest = Math.max(...Array.from({ length: 36 }, (_, i) => outlineRadius(t.outline, (i / 36) * Math.PI * 2)));
  return t.radius * Math.min(widest, 2.6);
}
