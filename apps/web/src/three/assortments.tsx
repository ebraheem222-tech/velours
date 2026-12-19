"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { seeded, slabGeometry } from "./geometry";
import { coatingMaterial, layerMaterial, plainMaterial } from "./materials";
import type { CakeSpec } from "./spec";
import { Topping } from "./toppings";
import { DomeCake } from "./dome";

/*
 * Small pastries shown as arrangements: three cupcakes, a stack of macarons, a box of truffles…
 * Colours come from the product's recipe layers and flavours.
 */

const pick = (list: string[], i: number, fallback: string) => list[i % Math.max(1, list.length)] ?? fallback;

/**
 * Place a piece by where it should appear from the default camera (42° from the cut): `across` moves
 * it left or right on screen, `depth` towards (+) or away from (−) the viewer.
 */
const AZ = (42 * Math.PI) / 180;
function at(across: number, depth: number, y = 0): [number, number, number] {
  const right = [Math.sin(AZ), -Math.cos(AZ)];
  const toward = [Math.cos(AZ), Math.sin(AZ)];
  return [right[0]! * across + toward[0]! * depth, y, right[1]! * across + toward[1]! * depth];
}

function Cupcake({ position, sponge, frosting, topping, seed, rot = 0 }: { position: [number, number, number]; sponge: string; frosting: string; topping?: string; seed: number; rot?: number }) {
  const geos = useMemo(() => {
    const liner = new THREE.CylinderGeometry(0.36, 0.27, 0.38, 28, 1, true);
    liner.translate(0, 0.19, 0);
    const pos = liner.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const k = 1 + Math.cos(a * 14) * 0.035;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
    liner.computeVertexNormals();
    const top = new THREE.SphereGeometry(0.37, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    top.scale(1, 0.45, 1);
    top.translate(0, 0.38, 0);
    // Piped swirl: a lathe whose radius ripples as it climbs.
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push(new THREE.Vector2(Math.max(0.001, 0.36 * (1 - t) ** 0.9 * (1 + 0.1 * Math.sin(t * 22))), 0.42 + t * 0.42));
    }
    const swirl = new THREE.LatheGeometry(pts, 28);
    swirl.computeVertexNormals();
    return { liner, top, swirl };
  }, []);
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <mesh geometry={geos.liner} material={plainMaterial("#E9DCCB", { roughness: 0.8 })} castShadow />
      <mesh geometry={geos.top} material={layerMaterial("sponge", sponge)} castShadow />
      <mesh geometry={geos.swirl} material={coatingMaterial("buttercream", frosting)} castShadow />
      {topping === "sprinkles" ? <Topping topping={{ model: "sprinkles", count: 30 }} surface={{ outline: "round", radius: 0.3, y: 0.55, cut: false }} seed={seed} decorColor="#C9A15B" /> : null}
      {topping && topping !== "sprinkles" ? <Topping topping={{ model: topping, count: 1 }} surface={{ outline: "round", radius: 0.001, y: 0.82, cut: false }} seed={seed} decorColor="#C9A15B" scale={0.09} /> : null}
    </group>
  );
}

function Macaron({ position, shell, filling, rot }: { position: [number, number, number]; shell: string; filling: string; rot: [number, number, number] }) {
  const geos = useMemo(() => {
    const top = new THREE.SphereGeometry(0.3, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    top.scale(1, 0.42, 1);
    const foot = new THREE.TorusGeometry(0.29, 0.03, 6, 28);
    foot.rotateX(Math.PI / 2);
    return { top, foot };
  }, []);
  const shellMat = plainMaterial(shell, { roughness: 0.55 });
  return (
    <group position={position} rotation={rot}>
      <mesh geometry={geos.top} material={shellMat} position={[0, 0.1, 0]} castShadow />
      <mesh geometry={geos.foot} material={layerMaterial("sponge", shell)} position={[0, 0.095, 0]} />
      <mesh position={[0, 0.06, 0]} material={layerMaterial("ganache", filling)}>
        <cylinderGeometry args={[0.27, 0.27, 0.07, 28]} />
      </mesh>
      <mesh geometry={geos.foot} material={layerMaterial("sponge", shell)} position={[0, 0.025, 0]} />
      <mesh geometry={geos.top} material={shellMat} rotation={[Math.PI, 0, 0]} position={[0, 0.02, 0]} castShadow />
    </group>
  );
}

function Doughnut({ position, dough, filling, pistachio }: { position: [number, number, number]; dough: string; filling: string; pistachio: boolean }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.24, 0]} scale={[1, 0.62, 1]} material={layerMaterial("sponge", dough)} castShadow>
        <sphereGeometry args={[0.4, 32, 20]} />
      </mesh>
      <mesh position={[0.28, 0.3, 0.12]} material={coatingMaterial("buttercream", filling)} castShadow>
        <sphereGeometry args={[0.13, 20, 14]} />
      </mesh>
      <Topping
        topping={{ model: pistachio ? "pistachio" : "coconut", count: pistachio ? 30 : 60 }}
        surface={{ outline: "round", radius: 0.32, y: 0.47, cut: false }}
        seed={position[0] * 100}
        decorColor="#C9A15B"
      />
    </group>
  );
}

function Brownie({ position, rot, base, top, layer, seed }: { position: [number, number, number]; rot: number; base: string; top: string; layer?: string; seed: number }) {
  const g = useMemo(() => slabGeometry("square", 0.36, 0.3, false, 0.015), []);
  const g2 = useMemo(() => slabGeometry("square", 0.36, 0.04, false, 0.008), []);
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <mesh geometry={g} material={layerMaterial("cremeux", base)} castShadow receiveShadow />
      {layer ? <mesh geometry={g2} material={layerMaterial("cream", layer)} position={[0, 0.3, 0]} castShadow /> : null}
      <mesh geometry={g2} material={plainMaterial(top, { roughness: 0.5, clearcoat: 0.3 })} position={[0, layer ? 0.34 : 0.3, 0]} castShadow />
      {layer ? <Topping topping={{ model: "halva", count: 8 }} surface={{ outline: "square", radius: 0.3, y: 0.38, cut: false }} seed={seed} decorColor="#C9A15B" /> : null}
    </group>
  );
}

function Cookie({ position, rot, dough, chunk, pistachio }: { position: [number, number, number]; rot: [number, number, number]; dough: string; chunk: string; pistachio: boolean }) {
  const g = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.45, 0.47, 0.11, 40, 2);
    const p = geo.attributes.position!;
    const r = seeded(31);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > 0) p.setY(i, y + (r() - 0.5) * 0.04);
      const k = 1 + (r() - 0.5) * 0.05;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
  return (
    <group position={position} rotation={rot}>
      <mesh geometry={g} material={layerMaterial("biscuit", dough)} castShadow receiveShadow />
      <Topping topping={{ model: "nibs", count: 14, color: chunk }} surface={{ outline: "round", radius: 0.42, y: 0.06, cut: false }} seed={rot[1] * 10} decorColor="#C9A15B" />
      {pistachio ? <Topping topping={{ model: "pistachio", count: 12 }} surface={{ outline: "round", radius: 0.4, y: 0.06, cut: false }} seed={7} decorColor="#C9A15B" /> : null}
    </group>
  );
}

function Diamond({ position, rot }: { position: [number, number, number]; rot: number }) {
  const geos = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.32);
    s.lineTo(0.22, 0);
    s.lineTo(0, 0.32);
    s.lineTo(-0.22, 0);
    s.lineTo(0, -0.32);
    const layers: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, i * 0.058, 0);
      layers.push(g);
    }
    return layers;
  }, []);
  return (
    <group position={position} rotation={[0, rot, 0]}>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={layerMaterial(i === 1 || i === 2 ? "praline" : "biscuit", i === 1 || i === 2 ? "#8EA04E" : "#D9A458")} castShadow />
      ))}
      <mesh position={[0, 0.25, 0]} material={plainMaterial("#7E9440", { roughness: 0.7 })}>
        <dodecahedronGeometry args={[0.04, 0]} />
      </mesh>
    </group>
  );
}

function Maamoul({ position }: { position: [number, number, number] }) {
  const g = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.3, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    geo.scale(1, 0.75, 1);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + Math.abs(Math.sin(a * 8)) * 0.06;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
  return (
    <group position={position}>
      <mesh geometry={g} material={layerMaterial("biscuit", "#E4C58E")} castShadow />
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} material={plainMaterial("#FFFFFF", { roughness: 1, transparent: true, opacity: 0.35 })}>
        <circleGeometry args={[0.32, 32]} />
      </mesh>
    </group>
  );
}

function GiftBox({ children, color = "#1E130D", ribbon = "#A3243B" }: { children?: React.ReactNode; color?: string; ribbon?: string }) {
  const W = 2.1;
  const D = 1.5;
  const H = 0.32;
  const t = 0.03;
  const mat = plainMaterial(color, { roughness: 0.55 });
  return (
    <group>
      <mesh position={[0, t / 2, 0]} material={mat} receiveShadow>
        <boxGeometry args={[W, t, D]} />
      </mesh>
      {[
        [0, H / 2, -D / 2, W, H, t],
        [0, H / 2, D / 2, W, H, t],
        [-W / 2, H / 2, 0, t, H, D],
        [W / 2, H / 2, 0, t, H, D],
      ].map(([x, y, z, w, h, d], i) => (
        <mesh key={i} position={[x!, y!, z!]} material={mat} castShadow receiveShadow>
          <boxGeometry args={[w!, h!, d!]} />
        </mesh>
      ))}
      {/* Lid leaning behind, with its ribbon. */}
      <group position={[0, 0.75, -D / 2 - 0.25]} rotation={[-1.25, 0, 0]}>
        <mesh material={mat} castShadow>
          <boxGeometry args={[W + 0.06, D + 0.06, 0.05]} />
        </mesh>
        <mesh position={[0, 0, 0.03]} material={plainMaterial(ribbon, { roughness: 0.35, clearcoat: 0.5 })}>
          <boxGeometry args={[0.14, D + 0.08, 0.02]} />
        </mesh>
      </group>
      {children}
    </group>
  );
}

export function Assortment({ spec, seed }: { spec: CakeSpec; seed: number }) {
  const pal = spec.palette;
  const r = seeded(seed + 3);
  switch (spec.assortment) {
    case "cupcakes": {
      const sponge = pick(pal, 0, "#E8CF9C");
      const frosting = spec.coatColor ?? pal[pal.length - 1] ?? "#F2C4CC";
      const topping = spec.toppings[0]?.model;
      return (
        <group>
          <Cupcake position={at(-0.5, -0.2)} sponge={sponge} frosting={frosting} topping={topping} seed={1} rot={0.4} />
          <Cupcake position={at(0.52, -0.3)} sponge={sponge} frosting={frosting} topping={topping} seed={2} rot={1.3} />
          <Cupcake position={at(0.02, 0.45)} sponge={sponge} frosting={frosting} topping={topping} seed={3} rot={2.1} />
        </group>
      );
    }
    case "domes": {
      const piece = spec.piece;
      if (!piece) return null;
      return (
        <group>
          <group position={at(-0.55, -0.25)} scale={0.5}>
            <DomeCake tier={piece} cut={false} />
          </group>
          <group position={at(0.55, -0.3)} scale={0.5}>
            <DomeCake tier={piece} cut={false} />
          </group>
          <group position={at(0, 0.4)} scale={0.5}>
            <DomeCake tier={piece} cut />
          </group>
        </group>
      );
    }
    case "macarons": {
      const shells = pal.length >= 2 ? [pal[0]!, "#B8D08B", "#F4E1A6", "#C9A9D9", "#F1EEE7"] : ["#E9B7BE", "#B8D08B", "#F4E1A6", "#C9A9D9", "#F1EEE7"];
      const fill = pick(pal, 1, "#B0213A");
      const stack = [0, 1, 2, 3].map((i) => ({ pos: at(-0.4, -0.1, i * 0.2), rot: [0, i * 0.7, 0] as [number, number, number], c: shells[i % shells.length]! }));
      const lying = [0, 1, 2].map((i) => ({ pos: at(0.15 + i * 0.42, 0.35 - i * 0.25, 0.17), rot: [Math.PI / 2 - 0.25, 0.4 + i * 0.3, 0] as [number, number, number], c: shells[(i + 2) % shells.length]! }));
      return (
        <group>
          {[...stack, ...lying].map((m, i) => (
            <Macaron key={i} position={m.pos} rot={m.rot} shell={m.c} filling={fill} />
          ))}
        </group>
      );
    }
    case "doughnuts": {
      const dough = pick(pal, 0, "#E7B36A");
      const fill = pick(pal, 1, "#F4E2B4");
      const pistachio = spec.toppings.some((t) => t.model === "pistachio");
      return (
        <group>
          <Doughnut position={at(-0.5, -0.2)} dough={dough} filling={fill} pistachio={pistachio} />
          <Doughnut position={at(0.5, -0.3)} dough={dough} filling={fill} pistachio={pistachio} />
          <Doughnut position={at(0, 0.42)} dough={dough} filling={fill} pistachio={pistachio} />
        </group>
      );
    }
    case "brownies": {
      const base = pick(pal, 0, "#2E1A12");
      const layer = pal.length >= 3 ? pal[1] : undefined;
      const top = pal[pal.length - 1] ?? "#3D2418";
      return (
        <group>
          <Brownie position={at(-0.38, -0.1)} rot={0.2} base={base} top={top} layer={layer} seed={1} />
          <Brownie position={at(-0.38, -0.1, layer ? 0.42 : 0.38)} rot={0.55} base={base} top={top} layer={layer} seed={2} />
          <Brownie position={at(0.48, 0.2)} rot={-0.35} base={base} top={top} layer={layer} seed={3} />
        </group>
      );
    }
    case "cookies": {
      const dough = pal.includes("#A7B96A") ? "#D9B77A" : "#C68B4E";
      const pistachio = pal.includes("#A7B96A");
      return (
        <group>
          {[0, 1, 2].map((i) => (
            <Cookie key={i} position={at(-0.32, -0.05, 0.06 + i * 0.12)} rot={[0.02 * i, i * 1.1, 0.03 * i]} dough={dough} chunk={pistachio ? "#F4EDE0" : "#2E1A12"} pistachio={pistachio} />
          ))}
          <Cookie position={at(0.5, 0.25, 0.05)} rot={[0.08, 0.6, -0.12]} dough={dough} chunk={pistachio ? "#F4EDE0" : "#2E1A12"} pistachio={pistachio} />
        </group>
      );
    }
    case "baklava":
      return (
        <group>
          <mesh position={[0, 0.02, 0]} material={plainMaterial("#B8862F", { metalness: 0.6, roughness: 0.35 })} receiveShadow>
            <cylinderGeometry args={[1.15, 1.1, 0.04, 64]} />
          </mesh>
          {Array.from({ length: 13 }).map((_, i) => {
            const row = Math.floor(i / 5);
            const col = i % 5;
            return <Diamond key={i} position={[-0.8 + col * 0.42 + (row % 2) * 0.2, 0.04, -0.55 + row * 0.55]} rot={0} />;
          })}
        </group>
      );
    case "maamoul":
      return (
        <group>
          {Array.from({ length: 7 }).map((_, i) => {
            const a = (i / 6) * Math.PI * 2;
            const p: [number, number, number] = i === 6 ? [0, 0, 0] : [Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68];
            return <Maamoul key={i} position={p} />;
          })}
        </group>
      );
    case "truffles":
      return (
        <GiftBox>
          {Array.from({ length: 12 }).map((_, i) => (
            <mesh key={i} position={[-0.75 + (i % 4) * 0.5, 0.2, -0.45 + Math.floor(i / 4) * 0.45]} material={plainMaterial(i % 3 === 0 ? "#6F4A33" : "#2A170F", { roughness: i % 3 === 0 ? 0.35 : 0.95 })} castShadow>
              <sphereGeometry args={[0.17, 20, 14]} />
            </mesh>
          ))}
        </GiftBox>
      );
    case "table":
      return (
        <group>
          <mesh position={[0, 0.5, 0]} material={plainMaterial("#E9E1D3", { roughness: 0.3, clearcoat: 0.5 })} castShadow>
            <cylinderGeometry args={[0.06, 0.12, 1, 16]} />
          </mesh>
          <mesh position={[0, 1.0, 0]} material={plainMaterial("#F3EEE6", { roughness: 0.3, clearcoat: 0.5 })} castShadow receiveShadow>
            <cylinderGeometry args={[0.85, 0.8, 0.04, 48]} />
          </mesh>
          {Array.from({ length: 7 }).map((_, i) => {
            const a = (i / 7) * Math.PI * 2;
            return <Macaron key={i} position={[Math.cos(a) * 0.55, 1.03, Math.sin(a) * 0.55]} rot={[0, a, 0]} shell={["#E9B7BE", "#B8D08B", "#F4E1A6", "#C9A9D9"][i % 4]!} filling="#F3E4CC" />;
          })}
          <Cupcake position={[-0.95, 0, 0.55]} sponge="#E8CF9C" frosting="#F2C4CC" topping="sprinkles" seed={4} />
          <Cupcake position={[0.95, 0, 0.5]} sponge="#3A2016" frosting="#7B4A2C" seed={5} />
        </group>
      );
    case "box":
    default: {
      const colors = pal.length >= 3 ? [...pal.slice(0, 4), "#F1EEE7"] : ["#E9B7BE", "#B8D08B", "#F4E1A6", "#C9A9D9", "#2A170F", "#F1EEE7"];
      return (
        <GiftBox>
          {Array.from({ length: 8 }).map((_, i) => {
            const x = -0.75 + (i % 4) * 0.5;
            const z = -0.3 + Math.floor(i / 4) * 0.6;
            return i % 3 === 2 ? (
              <mesh key={i} position={[x, 0.2, z]} material={plainMaterial("#2A170F", { roughness: 0.9 })} castShadow>
                <sphereGeometry args={[0.17, 20, 14]} />
              </mesh>
            ) : (
              <Macaron key={i} position={[x, 0.08, z]} rot={[0, r() * 6, 0]} shell={colors[i % colors.length]!} filling="#F3E4CC" />
            );
          })}
        </GiftBox>
      );
    }
  }
}
