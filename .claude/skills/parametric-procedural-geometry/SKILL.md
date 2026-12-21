---
name: parametric-procedural-geometry
description: Build cake shapes from functions in three.js (gridGeometry surfaces, outlineRadius outlines with soft-maximum corners and the heart lookup table, lathe profiles, cut cakes, poured glaze with runDown/pouredGeometry) and keep the time spent building them down. Use when adding or changing a shape, outline, coating, drip or decoration in apps/web/src/three, or when building shapes holds up the page.
---

# Parametric procedural geometry

No cake in this store is a model file: every shape is a function sampled into triangles in the visitor's browser (docs/ASSETS.md: "with no model files"). Nothing to download, but every vertex is computed on the main thread.

## Mathematical foundations

**Surfaces.** A surface is a map `f(u, v) → (x, y, z)` with u, v in [0, 1]. Sampling at `(i/nu, j/nv)` gives a grid; each cell becomes two triangles `(a, b, b + cols)` and `(a, b + cols, a + cols)`. Winding sets the front: in `gridGeometry` "the front is the side where u turns right and v goes up". Normals come from `computeVertexNormals()`, the average of the faces around each shared corner.

**Outlines in polar form.** A layer is its outline `r(θ)` extruded upwards. Shapes are laid flat by a −90° turn about X, so world azimuth α maps to shape angle θ = −α (`around()`, `pointOnTop()`).

- Square: the distance to a square's side at angle θ is `1 / max(|cos θ|, |sin θ|)`. Replacing the maximum by the soft maximum `(Σ xᵢᵖ)^(1/p)` rounds the corners; larger p keeps them tighter: `0.9 / softMax([|c|, |s|], 18)`. The hexagon takes three directions 60° apart with p = 26.
- Loaf: the nearer of two pairs of sides, `Math.min(2.6 / |cos θ|, 1 / |sin θ|)`.
- Heart: the curve `x = 16 sin³t, y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t` is parametric in t, not a function of angle. It is sampled once at 720 points, turned into (angle, distance), sorted by angle, and then any r(θ) is a binary search and a linear blend: O(log n) per call.

**Lathe.** A profile of (radius, height) turned about Y: `LatheGeometry(points, segments, phiStart, phiLength)`. The same idea, written by hand with `gridGeometry`, runs the coating's profile (side, rounded edge, top) around any outline.

**Poured glaze.** `runDown(x, base, fingers)` is how far the glaze reaches at position x along the rim: `base` everywhere, widening into the sheet within 1.6 finger widths (`(1 − t/1.6)²`), and a straight finger with a round end (`len − w(1 − √(1 − t²))`). `pouredGeometry` samples a grid down the side, keeps cells that are wet or next to wet ones, gives the skin a quarter-round edge (`thick · bead · √(1 − (1 − k)²)` with k the distance to the outline over `soft`), adds a bead where each finger stopped (a Gaussian bump), and pulls the points just outside onto the nearest point of the outline, which makes the outline smooth without a finer grid.

## How this project does it

```ts
export function gridGeometry(nu: number, nv: number, fn: (u: number, v: number) => V3, opts: { wrap?: boolean; color?: (u: number, v: number) => THREE.Color } = {}): THREE.BufferGeometry
```

`wrap` joins the last column to the first (`b = j * cols + ((i + 1) % cols)`), so closed shapes have no seam; `color` paints corners, so differently coloured parts can be one mesh (strawberry, kernel, citrus in garnish.ts).

Cut cakes leave out the front-right quarter. Extruded outlines (`slabGeometry`, `ringGeometry`) use shape angles `CUT_START = 0` to `CUT_END = Math.PI * 1.5`; grid-built parts use world azimuths from `arcOf`:

```ts
function arcOf(part: Part): [number, number] {
  if (part === "slice") return [0, Math.PI / 2];
  return part ? [Math.PI / 2, Math.PI * 2] : [0, Math.PI * 2];
}
```

and close the gap with cut faces: small grids in `layerGeometry`, `sectionGeometry` (a triangulated 2D outline stood up at azimuth α) in `coatGeometry` and `tartCaseGeometry`. `inCut(alpha)` keeps decorations out of the removed quarter.

Other builders: `coatGeometry` (profile up the side, over the rounded edge and across the top, spread with a spatula wobble), `dripGeometry` (a sheet over the edge plus `pouredGeometry` fingers, `fine` for pictures), `tartCaseGeometry` (fluted rim, `pressed()`), `boardGeometry`, `domeShellGeometry` (`LatheGeometry` with an elliptical profile, `domeRadius`), lathe stands and bowls in assortments.tsx and StoryScene.tsx (a `CatmullRomCurve3` profile sampled with `getPoints`). Random choices use `seeded(seed)` (a Park–Miller generator), so a cake always looks the same.

## Supported technologies

Plain `BufferGeometry` (three.js 0.187), plus `ShapeUtils`, `ExtrudeGeometry`, `LatheGeometry`, `TubeGeometry`, `CatmullRomCurve3` from three's core and `BufferGeometryUtils` from `three/examples/jsm`. The results draw unchanged under WebGL2 and WebGPU. Built in code with `new THREE.X`, they need no entry in the lean canvas's `extend` list; only JSX elements such as `<cylinderGeometry>` do (see threejs-bundle-tree-shaking).

## Optimization strategies

Download is zero; the price is processor time when the shape is first needed, on the visitor's device. Keep it small:

1. Build once per key: `once()` in garnish.ts, `shape()` in assortments.tsx, the lazy `heartTable`, `useMemo` keyed on the spec in CakeModel.tsx.
2. Let the page breathe between shapes: in CakeModel.tsx "Each layer builds its own shape, so that React can give the page a turn between two of them"; Film.tsx mounts its contents inside `Gently` with `startTransition`.
3. Precompute instead of searching per vertex (the heart table) and bound searches that must stay (`near = Math.ceil((o.soft * 1.3) / step)` in `pouredGeometry`).
4. Watch inner loops: `strawberrySkin` walks every seed for every vertex; `dripGeometry` builds `1040 × fine` columns a turn.
5. Scale counts by one detail factor (`n()` in garnish.ts) instead of keeping two versions.
6. For large grids, fill preallocated `Float32Array`s instead of `push(...fn(u, v))`. Building in a Web Worker is possible (the arrays are transferable); the project does not do it.

## Common mistakes

- Wrong winding: faces turn away and vanish, or light from inside. See `flip()` and the comments "u is turned round so the front faces out".
- Without `wrap`, the first and last columns are separate corners and normals are not averaged across them: a shading seam. With `wrap`, uv runs from (nu − 1)/nu back to 0 across the last cell: the texture is squeezed into that one column, harmless for noise bump maps, wrong for any directional texture.
- Degenerate middles: a radius of exactly 0 makes zero-area triangles and NaN normals; the code keeps `Math.max(1e-4, …)` and `+ 1e-4`.
- Angles outside the heart table: `heartRadius` wraps into (−π, π] and clamps the blend.
- Picking profile rows with `Math.round(v * (rows.length - 1))` while `nv` differs from `rows.length - 1`: rows are skipped or repeated.
- Merging parts with different attributes or indexing (see vertex-welding-and-cache).
- Building in render without `useMemo`: a new shape and a new upload on every render.

## Validation rules

- Same camera and seed before and after (Stage `azimuth`/`elevation`/`zoom`/`seed`, or `/render/<slug>?view=section&w=1200&h=1200&az=42&el=24&trace=0` in development), compared with `likeness()` from `apps/api/src/lib/perceptual.ts`, at or above `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }`.
- Triangles and bytes: `index.count / 3`, `estimateBytesUsed()`.
- Build time: wrap the builder in `performance.mark`/`performance.measure`, and record a profile with the processor slowed 4× (as `npm run measure` does for phones).

## Benchmarks

- 21 December 2026, docs/TESTING.md: after fewer rings and welded corners, on the slow phone (4× slower processor) the pauses while the film gets ready fell from 255 to about 130 ms, and the heaviest picture draws 171,000 triangles instead of 244,000.
- No measured build time per shape exists. Measure with the example below.

## Example

```ts
import * as THREE from "three";
import { gridGeometry } from "./geometry";

const made = new Map<string, THREE.BufferGeometry>();

/**
 * A ring of piped cream round the foot of a cake: a tube of radius `bead` that swells `lobes` times a
 * turn, `r` from the middle. Built once per size and timed, so a slow phone shows up in the profile.
 */
export function footRingGeometry(r: number, bead: number, lobes = 36): THREE.BufferGeometry {
  const key = `foot:${r}:${bead}:${lobes}`;
  const hit = made.get(key);
  if (hit) return hit;
  performance.mark(key);
  const g = gridGeometry(lobes * 8, 12, (u, v) => {
    // Round the cake with `wrap`; round the tube from underneath, where its own seam is hidden.
    const a = (1 - u) * Math.PI * 2;
    const b = (v - 0.25) * Math.PI * 2;
    const swell = bead * (0.8 + 0.2 * Math.cos(a * lobes));
    const out = r + Math.cos(b) * swell;
    return [Math.cos(a) * out, swell + Math.sin(b) * swell, Math.sin(a) * out];
  }, { wrap: true });
  g.computeBoundingSphere();
  performance.measure(key, key);
  made.set(key, g);
  return g;
}
```
