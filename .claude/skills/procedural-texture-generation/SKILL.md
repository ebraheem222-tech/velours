---
name: procedural-texture-generation
description: Draw seeded noise textures in a canvas for three.js materials (crumb, fine, streak and flecks bump and alpha maps in apps/web/src/three/materials.ts), set CanvasTexture wrap, colour space and repeat correctly, cache materials, and give the path tracer the PictureNotes it needs. Use when adding or changing a surface grain, a cake material or coating, a bump or alpha map, or when a surface looks wrong in the live 3D or in path-traced product pictures.
---

# Procedural texture generation

Surface detail in this store (crumb, velvet spray, spatula marks, dusting) comes from four small grey textures drawn once in a canvas: no image files to download (materials.ts). Path-traced pictures do not use them at all; they read notes on the material instead.

## Mathematical foundations

**Seeded random numbers.** `rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647` is the Park–Miller "minimal standard" generator: a multiplicative congruential generator modulo the prime 2³¹ − 1. It repeats exactly for the same seed, which keeps every cake and every picture the same from run to run. The seed must not be 0 (it would stay 0); `seeded()` in geometry.ts guards with `|| 1`. The products stay below 2⁴⁶, so doubles hold them exactly.

**Heights, not colours.** A bump map is a height field: the shader takes its slope (screen-space derivatives) and tilts the normal by `bumpScale`. Only differences matter, so the base is mid grey (`#808080`) with lighter and darker marks around it. An alpha map is a coverage value. Both are data: decoding them as sRGB would bend the values (mid grey would read as about 0.21 instead of 0.5) and change the strength of every mark.

**Tiling and density.** With `RepeatWrapping` the texture tiles; `repeat` multiplies the texture coordinates. The grain's size on the cake is `texture size / (repeat × uv per unit length)`. Because one texture serves many materials, density per surface comes from the geometry: `scaleUv` in geometry.ts "Scales texture coordinates from 0–1 to lengths, so every surface shows the same grain".

**Memory.** A 256 × 256 RGBA texture is 256 KiB, about 341 KiB with its mipmap chain (a third more). Doubling the side quadruples both memory and drawing time.

## How this project does it

`noiseTexture(kind)` draws a 256 × 256 canvas once per kind and caches it in `textures`:

- `crumb`: 2600 discs of radius 0.6–3.2 px, each channel dark (30) or light (210), alpha 0.25–0.75: sponge, biscuit, praline (bump scale 2–3).
- `fine`: per-pixel grey `128 ± 45` through `ImageData`: cream layers, cheesecake, velvet coat.
- `streak`: 90 nearly horizontal Bézier strokes, 1–4 px wide, alpha 0.35: spatula marks on buttercream, burnt and naked coats.
- `flecks`: 500 rectangles of 1–3 px, dark or light, alpha 0.5: fruit layers, and as `dustTexture()` the alpha map of `Dusting` in toppings.tsx.

```ts
const tex = new THREE.CanvasTexture(canvas);
tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
tex.colorSpace = THREE.NoColorSpace;
tex.repeat.set(2, 2);
```

Colour never lives in the textures: it is `material.color`, so one grey texture serves every flavour.

Materials are cached by what they are: `remember()` keys them `layer:<kind>:<colour>`, `coat:<kind>:<colour>`, `metal:<colour>:<roughness>` and `plain:<colour>:<JSON of the options>`. Identical requests share one material: fewer objects for prepare.ts to walk, fewer uniform uploads.

**PictureNotes.** `note()` writes `{ grain, depth }` into `material.userData`, from `LAYER_NOTES` and `COAT_NOTES` (defaults: layers `{ grain: "cream", depth: 0.014 }`, coats `{ grain: "spread", depth: 0.014 }`; `plainMaterial` takes `grain` and `depth` in its options). `collect()` in app/render/[slug]/trace.ts keeps a row of four texels per material (`COLUMNS = 4`) and fills three: roughness, metalness, clearcoat, clearcoat roughness; then grain number (`GRAINS.indexOf(notes.grain) + 1`), depth, opacity, double-sided; then emission. The tracer draws grain as solid 3D noise in world space (`relief()` and `season()`, built from `fbm` and `cells`), so there are no texture coordinates and no seams; `depth` is how far light travels inside cream and fruit before it comes out again.

## Supported technologies

`CanvasTexture` and bump and alpha maps on `MeshStandardMaterial`/`MeshPhysicalMaterial` (three.js 0.187, WebGL2). `CanvasTexture` also works with `WebGPURenderer`. `document.createElement("canvas")` needs the browser: these modules only load client side (the 3D is loaded with `ssr: false`). An `OffscreenCanvas` in a worker could draw them off the main thread; the project does not.

## Optimization strategies

1. One texture per kind, created on first use, shared by all materials; never one per colour.
2. Keep 256 px: tiling plus `scaleUv` give the density, and the bump only needs slopes.
3. Per-pixel noise through `ImageData` (`fine`) is one pass; thousands of canvas paths (`crumb`) cost more. Time the first call of each kind if drawing shows up in a profile.
4. Share materials through `remember`; build option objects for `plainMaterial` in a fixed key order.
5. Prefer notes for the path tracer over extra live-3D detail: the pictures read `grain`, not the bump map.

## Common mistakes

- `SRGBColorSpace` on a bump or alpha map: marks become weaker or stronger than designed.
- Changing `repeat` on a shared texture: every material using that kind changes. Scale the geometry's uv instead.
- Seeds that collide: `seed = kind.length * 977` gives `streak` and `flecks` the same sequence (both six letters). Harmless while they draw differently; wrong if two kinds share drawing code.
- `Math.random()` anywhere in a texture or shape: screenshots and product pictures change between runs and SSIM checks fail.
- A colour `map` on a cake material: `collect()` skips materials with `material.map`, so the object disappears from path-traced pictures. It also skips anything that is not a `MeshStandardMaterial` (Lambert, Basic, ShaderMaterial).
- A new material without notes: no grain and no light inside in pictures.
- A new grain name added to the `PictureNotes["grain"]` union but not to `GRAINS`, `relief()` and `season()` in trace.ts, in the same order (the number is the position plus one).
- Redrawing a canvas after upload without `tex.needsUpdate = true`.

## Validation rules

- Same camera and seed before and after: live with `/render/<slug>?view=section&w=1200&h=1200&az=42&el=24&trace=0`, traced with the same `trace=` sample count (the tracer's noise depends on its frame and pixel, so compare equal sample counts). Compare with `likeness()` from `apps/api/src/lib/perceptual.ts`, at or above `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }`; those thresholds were tuned on crumbs, glaze and pistachio dust, which is exactly what grain changes touch.
- `gl.info.memory.textures` before and after; it should not grow per cake.

## Benchmarks

docs/TESTING.md has no measurement of these textures (its picture-compression figures are about photographs, not canvas textures). To measure: time the first `noiseTexture` call per kind with `performance.now()` on a 4× slowed processor, and add the memory as above (256 KiB per kind before mipmaps).

## Example

```ts
import * as THREE from "three";
import type { PictureNotes } from "./materials";

const made = new Map<string, THREE.Texture>();

/**
 * Sugar sparkle as a bump map: small bright dots on mid grey, drawn once. Grey means no relief, and
 * the values are heights, not colours, so they are not decoded as sRGB.
 */
export function sparkleTexture(seed = 7, size = 256): THREE.Texture {
  const key = `sparkle:${seed}:${size}`;
  const hit = made.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = rnd() < 0.8 ? "#f0f0f0" : "#303030";
    ctx.globalAlpha = 0.4 + rnd() * 0.4;
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd(), 1 + rnd());
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(2, 2);
  made.set(key, tex);
  return tex;
}

/** A sparkling sugar coat; the path tracer draws its own grain from the notes. */
export function sparkleCoat(color: string): THREE.Material {
  const notes: PictureNotes = { grain: "cream", depth: 0.012 };
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, bumpMap: sparkleTexture(), bumpScale: 0.5 });
  m.userData = { ...m.userData, ...notes };
  return m;
}
```
