"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import * as THREE from "three";
import { boardGeometry, coatGeometry, dripGeometry, layerGeometry, outlineRadius, ringGeometry, tartCaseGeometry, type CoatShape, type Part } from "./geometry";
import { garnishDetail } from "./garnish";
import { coatingMaterial, layerMaterial, metalMaterial, plainMaterial, pouring } from "./materials";
import type { CakeSpec, CoatingKind, SpecTier, SpecTopping } from "./spec";
import { Candles, Dusting, Garnish, landing, type Surface } from "./toppings";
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
  /** The slice: 0 in its place, 1 served beside the cake. */
  open: number;
}

/** Where the slice goes when it is served: its place and turn for a given `open`. */
export type Serve = (open: number, slice: THREE.Group) => void;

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

function Layers({ t, cut, reveal, offset }: { t: TierLayout; cut: Part; reveal?: MutableRefObject<Reveal>; offset: number }) {
  let y = t.y0;
  return (
    <>
      {t.tier.layers.map((l, i) => {
        const at = y;
        y += l.h;
        return <Layer key={i} t={t} index={i} y={at} cut={cut} reveal={reveal} turn={offset + i} />;
      })}
    </>
  );
}

/** Each layer builds its own shape, so that React can give the page a turn between two of them. */
function Layer({ t, index, y, cut, reveal, turn }: { t: TierLayout; index: number; y: number; cut: Part; reveal?: MutableRefObject<Reveal>; turn: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const l = t.tier.layers[index]!;
  const shape = useMemo(() => {
    const last = index === t.tier.layers.length - 1;
    const bare = last && (!t.tier.coating || t.tier.coating.kind === "naked");
    return layerGeometry(t.tier.outline, t.inner, l.h, cut, index, index === 0, last, bare ? Math.min(0.03, l.h * 0.4) : 0);
  }, [t, l, index, cut]);
  useFrame(() => {
    const m = mesh.current;
    if (!reveal || !m) return;
    // It drops, gives a little as it lands, and lies still.
    const at = Math.max(0, Math.min(1, reveal.current.layers - turn));
    const { up } = landing(at);
    m.visible = at > 0.001;
    m.position.y = up * 1.6;
    m.rotation.set(up * 0.09, up * 0.8, up * -0.06);
    const give = at > 0.62 ? Math.sin(((at - 0.62) / 0.38) * Math.PI) * 0.12 * (1 - at) * 2.4 : 0;
    m.scale.set(1 + give * 0.25, 1 - give, 1 + give * 0.25);
  });
  return (
    <group position={[0, y, 0]}>
      <mesh ref={mesh} geometry={shape} material={layerMaterial(l.kind, l.color)} castShadow receiveShadow />
    </group>
  );
}

/** How each finish sits on a cake: the softness of its edge, its foot, and its unevenness. */
const COATS: Record<CoatingKind, CoatShape> = {
  glaze: { edge: 0.06, foot: 0.016, wobble: 0 },
  ganache: { edge: 0.05, foot: 0.01, wobble: 0 },
  velvet: { edge: 0.045, foot: 0, wobble: 0 },
  buttercream: { edge: 0.06, foot: 0, wobble: 0.0022 },
  fondant: { edge: 0.07, foot: 0, wobble: 0 },
  naked: { edge: 0, foot: 0, wobble: 0 },
  burnt: { edge: 0.07, foot: 0, wobble: 0.0055 },
};

/** The coating must cover the corner of the cake inside it, which limits how round its edge can be. */
export function coatShape(c: { kind: CoatingKind; t: number }): CoatShape {
  return { ...COATS[c.kind], edge: Math.min(COATS[c.kind].edge, c.t * 3.2) };
}

function Coating({ t, cut, reveal }: { t: TierLayout; cut: Part; reveal?: MutableRefObject<Reveal> }) {
  const c = t.tier.coating;
  const mesh = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => {
    if (!c) return null;
    if (c.kind === "naked") return ringGeometry(t.tier.outline, t.tier.radius + 0.009, t.inner - 0.004, t.height * 0.992, cut !== false);
    return coatGeometry(t.tier.outline, t.tier.radius, t.height, c.t, cut, coatShape(c));
  }, [c, t, cut]);
  const running = useMemo(() => (c && reveal ? pouring(coatingMaterial(c.kind, c.color), t.tier.radius, t.height) : null), [c, t, reveal]);
  useFrame(() => {
    if (!reveal || !running || !mesh.current) return;
    running.flow.value = reveal.current.coating;
    mesh.current.visible = reveal.current.coating > 0.001;
  });
  if (!c || !geo) return null;
  return <mesh ref={mesh} position={[0, t.y0, 0]} geometry={geo} material={running?.material ?? coatingMaterial(c.kind, c.color)} castShadow receiveShadow />;
}

function Drip({ t, cut, color }: { t: TierLayout; cut: Part; color: string }) {
  const edge = t.tier.coating ? coatShape(t.tier.coating).edge : 0.02;
  const geo = useMemo(() => dripGeometry(t.tier.outline, t.tier.radius, t.height, Math.max(0.012, edge), cut, Math.round(t.tier.radius * 1000), garnishDetail()), [t, cut, edge]);
  return <mesh geometry={geo} position={[0, t.y0, 0]} material={plainMaterial(color, { roughness: 0.14, clearcoat: 1, thin: true })} castShadow receiveShadow />;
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
  // In the clear middle of the cake, turned to the viewer, a little raised at the back.
  const w = surface.radius * 0.86;
  return (
    <group position={[surface.radius * 0.1, surface.y + 0.035, -surface.radius * 0.16]} rotation={[0, (48 * Math.PI) / 180, 0]}>
      <mesh rotation={[-Math.PI / 2 + 0.16, 0, 0]}>
        <planeGeometry args={[w, w * 0.375]} />
        <meshStandardMaterial map={tex} roughness={0.35} transparent />
      </mesh>
    </group>
  );
}

function TartCake({ spec, cut, seed }: { spec: CakeSpec; cut: boolean; seed: number }) {
  const tier = spec.tiers[0]!;
  const R = tier.radius;
  const parts = useMemo(() => {
    const [crust, ...rest] = tier.layers;
    const filling = rest.filter((l) => l.kind !== "meringue");
    const base = crust?.h ?? 0.05;
    const inside = R * 0.925;
    let y = base;
    const fills = filling.map((l, i) => {
      const at = y;
      y += l.h;
      return { g: layerGeometry("round", inside, l.h, cut, i + 1, i === 0, i === filling.length - 1), y: at, l };
    });
    const meringue = rest.some((l) => l.kind === "meringue");
    const toppings: SpecTopping[] = [...(meringue ? [{ model: "meringue", count: 26 }] : []), ...spec.toppings];
    return { crust, fills, case: tartCaseGeometry(R, y + 0.022, base, cut), toppings, surface: { outline: "round" as const, radius: inside, y, cut } };
  }, [tier, R, cut, spec.toppings]);
  return (
    <group>
      <mesh geometry={parts.case} material={layerMaterial("crust", parts.crust?.color ?? "#D8A35C")} castShadow receiveShadow />
      {parts.fills.map((f, i) => (
        <mesh key={i} geometry={f.g} material={layerMaterial(f.l.kind, f.l.color)} position={[0, f.y, 0]} receiveShadow />
      ))}
      <Garnish toppings={parts.toppings} surface={parts.surface} seed={seed} decorColor={spec.decorColor} />
    </group>
  );
}

function Board({ spec }: { spec: CakeSpec }) {
  const t = spec.tiers[0]!;
  const geo = useMemo(() => boardGeometry(t.outline, t.radius * 1.065), [t]);
  return <mesh geometry={geo} material={metalMaterial("#F0CB86", 0.34)} receiveShadow castShadow />;
}

export function CakeModel({ spec, cut = true, seed = 1, reveal, serve, font = "Georgia, serif" }: { spec: CakeSpec; cut?: boolean; seed?: number; reveal?: MutableRefObject<Reveal>; serve?: Serve; font?: string }) {
  const tiers = useMemo(() => layoutTiers(spec), [spec]);
  const extras = useRef<THREE.Group>(null);
  const slice = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!reveal) return;
    if (extras.current) extras.current.visible = reveal.current.toppings > 0.9;
    if (serve && slice.current) serve(reveal.current.open, slice.current);
  });

  if (spec.form === "assortment") return <Assortment spec={spec} seed={seed} />;
  return (
    <group>
      {spec.board && spec.tiers.length > 0 ? <Board spec={spec} /> : null}
      {spec.form === "dome" ? (
        <DomeCake tier={spec.tiers[0]!} cut={cut} />
      ) : spec.form === "tart" ? (
        <TartCake spec={spec} cut={cut} seed={seed} />
      ) : (
        <TieredCake spec={spec} tiers={tiers} cut={cut} seed={seed} reveal={reveal} font={font} extras={extras} />
      )}
      {/* In the film the missing piece is there too, until it is cut out and served. */}
      {serve && cut && spec.form === "cake" && tiers.length === 1 ? (
        <group ref={slice}>
          <TieredCake spec={spec} tiers={tiers} cut="slice" seed={seed} reveal={reveal} font={font} />
        </group>
      ) : null}
    </group>
  );
}

function TieredCake({ spec, tiers, cut, seed, reveal, font, extras }: { spec: CakeSpec; tiers: TierLayout[]; cut: Part; seed: number; reveal?: MutableRefObject<Reveal>; font: string; extras?: RefObject<THREE.Group | null> }) {
  const surfaces = useMemo<Surface[]>(
    () =>
      tiers.map((t, i) => ({
        outline: t.tier.outline,
        radius: t.tier.radius,
        y: t.y0 + t.height + (spec.drip ? 0.014 : 0),
        cut: i === 0 ? cut : false,
        // On the lower tiers only the ledge around the tier above is free.
        tiered: tiers.length > 1,
        ledge: tiers[i + 1] ? (tiers[i + 1]!.tier.radius / t.tier.radius) * 1.02 : undefined,
      })),
    [tiers, cut, spec.drip],
  );
  // Tiered cakes: the same flowers and fruit cascade over every ledge, fewer on each, and the
  // pieces that belong to the foot of the cake stay at its foot.
  const lower = useMemo(() => spec.toppings.filter((t) => t.where !== "foot" && t.model !== "sail").map((t) => ({ ...t, size: (t.size ?? 1) * 1.1 })), [spec.toppings]);
  const top = surfaces[surfaces.length - 1]!;
  const falling = useMemo(() => (reveal ? () => reveal.current.toppings : undefined), [reveal]);
  let layerOffset = 0;
  return (
    <>
      {tiers.map((t, i) => {
        // Upper tiers of a tiered cake are drawn whole; only the bottom tier is cut open.
        const tierCut = i === 0 ? cut : false;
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
      {surfaces.map((s, i) => (
        <Garnish key={i} toppings={s.ledge ? lower : spec.toppings} surface={s} seed={seed + i * 13} decorColor={spec.decorColor} falling={falling} />
      ))}
      <group ref={extras} visible={cut !== "slice"}>
        {spec.dusting ? <Dusting surface={top} color={spec.dusting} /> : null}
        {spec.candles ? <Candles surface={top} model={spec.candles.model} count={spec.candles.count} /> : null}
        {spec.inscription ? <Plaque text={spec.inscription} surface={top} font={font} /> : null}
      </group>
    </>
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
