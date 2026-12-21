---
name: adaptive-level-of-detail
description: Choose how many columns, rings and segments a procedural three.js shape needs from the error it would show on screen (the sagitta of a polygon, the sampling error of a wavy surface), and give path-traced pictures finer shapes than the live 3D. Use when changing any segment count in apps/web/src/three (geometry.ts, garnish.ts, assortments.tsx), when the 3D is too heavy, or when a shape looks faceted.
---

# Adaptive level of detail

Every segment count in `apps/web/src/three` trades triangles against error. Decide it from the error in pixels at the largest size the shape is shown, never by feel.

## Mathematical foundations

**Pixels per unit.** For a perspective camera of vertical field `fov`, at distance `d`, on a canvas `H` device pixels tall: `k = H / (2·d·tan(fov/2))`. The film uses `fov: 30` and sets `d = (2R) / (2·tan(fov/2)·share) · far`, so the cake spans `share / far` of the frame height (`rigFor` in Film.tsx; `share ≤ 0.6`, `far` down to 0.7). The Stage uses `fov: 28` (`Framing` in Stage.tsx). Device pixels are CSS pixels × dpr; the film also draws the scene at `density` of that (Projector.tsx).

**Silhouette error (sagitta).** A chord of length `c` across a bend of radius `ρ` misses the curve by `s ≈ c²/(8ρ)`. Columns spread evenly in angle at distance `r` make chords `c = 2πr/N`, so

    s ≈ π²r² / (2N²ρ)          for a circle (ρ = r):  s = r(1 − cos(π/N)) ≈ π²r / (2N²)

On screen that is `s·k` pixels. For an allowed error ε pixels: `N ≥ π·r·√(k / (2ρε))`. Twice the size on screen needs √2 times the columns. Use the tightest bend: the rounded corners of `outlineRadius("square")` (soft maximum, p = 18) and `"hexagon"` (p = 26) bend far more sharply than the sides, which is why `outlinePoints` takes 240 steps a turn for sharp outlines and 120 for round ones.

**Sampling a wavy surface.** A height `A·sin(2πx/λ)` sampled every Δ and joined by straight lines is off by at most `e = A(1 − cos(πΔ/λ)) ≈ A(πΔ/λ)²/2`. Worked through for `wave()` in geometry.ts: its fine term `0.001·sin(11x + 9z)` has A = 0.001, λ = 2π/√(11² + 9²) ≈ 0.44 (the comment's "four tenths of a unit long and a thousandth high"). With `DISC_RINGS = 10` on a layer of radius about 0.9, Δ ≈ 0.09 and e ≈ 2 × 10⁻⁴ units; the coarse term (A = 0.0055, λ ≈ 0.94) gives about 2.5 × 10⁻⁴. With 24 rings both were about 4 × 10⁻⁵. Multiply by `k`: a fraction of a pixel unless one unit spans thousands of pixels.

**Flat is free.** Any number of rings draws a flat region exactly. Extra rings only carry texture coordinates and vertex colours, which can be kept by remapping.

## How this project does it

- `layerGeometry` (geometry.ts): tops and bottoms use `DISC_RINGS = 10`, down from 24. Its comment: "ten rings follow them to within a tenth of a millimetre, as twenty-four did, with less than half of the triangles. Most of these faces are hidden inside the cake anyway". Top and bottom share the constant, and a layer's bottom follows `wave(x, z, seam)` like the top of the layer below, so cut faces show no crack.
- `coatGeometry`: the flat top went from 12 rings to 4, and the texture coordinates are laid as if there were still 12, so the spatula marks on the side keep their spacing:

```ts
// The top is flat: four rings draw exactly the surface twelve did.
for (let i = 1; i <= 4; i++) profile.push([Math.max(1e-4, (radius - edge) * (1 - i / 4)), h]);
// ...
uv.setY(i, (j < flat ? j : flat - 1 + (j - flat + 1) * 3) / (rows + 8));
```

- Silhouette columns were kept: `Math.round((144 * (a1 - a0)) / (Math.PI * 2))` in `layerGeometry`, 240 a turn in `coatGeometry`. The code does not record why; the reasoning that holds: columns are the outline seen against the background, where the sagitta shows; the coat's hand-spread wobble (`Math.sin(alpha * 11 - y * 23)`) must be sampled along the azimuth; and both numbers divide by 4, so the cut cake (¾ turn) and the slice (¼ turn, `arcOf("slice")`) get whole columns on the same azimuths and meet without a step.
- Other counts: `outlinePoints` `Math.max(24, …(sharp ? 240 : 120))`; `dripGeometry` 1040 columns a turn and rows every 0.0075 units, both times `fine`; `tartCaseGeometry` 480 (360 cut); `boardGeometry` 200; `domeShellGeometry` 96 lathe segments (72 cut).
- Pictures get finer shapes. `RenderView.tsx` calls `setGarnishDetail(2)` at module load. In garnish.ts `const n = (x: number) => Math.round(x * detail)` scales every grid, sphere and tube; `chipGeometry` takes icosahedron detail 2 instead of 1; `setGarnishDetail` clears the shape cache when the value changes; `Drip` passes `garnishDetail()` as `fine`. Pictures are up to 2400 px (`Math.min(2400, Number(q.w) || 1200)`), and the path tracer (trace.ts, three-mesh-bvh) hits the real triangles, so facets show in outlines, shadows and reflections that smooth normals hide in live shading.

## Supported technologies

three.js 0.187 on WebGL2, R3F 9.8. Counts live in `BufferGeometry`, so all of this applies unchanged under WebGPU (`WebGPURenderer` draws the same geometry). three.js has an `LOD` object that swaps meshes by distance; the project does not use it: its shapes are built once per spec and every swap would add uploads to prepare (see shader-compilation-caching).

## Optimization strategies

1. Spend columns on silhouettes and rings on curvature; give flat or hidden interiors the minimum.
2. When removing rows, keep texture coordinates continuous (the coat's remap) so grain and streaks do not stretch.
3. Use one detail factor (`n()`), not two code paths, so the live and picture shapes stay the same design.
4. Keep counts per turn divisible by 4 while cut cakes and slices exist.
5. Count triangles and bytes before and after (see Validation).

## Common mistakes

- Cutting columns because "most triangles are hidden": the silhouette is never hidden.
- Changing the ring count of a layer's top but not of the layer above's bottom: the waves no longer meet.
- Dropping rows without remapping `uv`: the `streak` bump map stretches on the side.
- Calling `setGarnishDetail` after meshes exist: the cache is cleared but built meshes keep their old geometry ("Call before anything is drawn").
- Using the overall radius for squares, hexagons or the heart's cusp instead of the tightest bend.
- Forgetting dpr (film up to 1.75, Stage up to 2 for pictures) when computing `k`.

## Validation rules

1. Fix camera and seed. Stage: same `azimuth`, `elevation`, `zoom`, `seed`; the render route in development, `/render/<slug>?view=section&w=1200&h=1200&az=42&el=24&trace=0` (`trace=0` skips the path tracer; production needs `VELOURS_RENDER=1`). Film: same `progress`; `CakeModel` there has `seed={11}`.
2. Screenshot before and after; compare with `see()` and `likeness()` from `apps/api/src/lib/perceptual.ts` (8×8-patch SSIM). Pass at or above `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }`, then look at the worst patches yourself. A change confined to flat regions should be pixel-identical.
3. Count: `estimateBytesUsed(geometry)` from BufferGeometryUtils, `geometry.index.count / 3`, and `gl.info.render.triangles` over a whole picture (set `gl.info.autoReset = false`, `gl.info.reset()`, draw, read): the film draws a picture in several steps and passes.

## Benchmarks

- 21 December 2026, docs/TESTING.md ("What changed on 21 December, second round"): with layer discs at 10 rings, the coat top at 4 and creased shapes welded again, the heaviest picture of the film draws 171,000 triangles instead of 244,000; the shapes take 1.8 MB of the graphics card instead of 2.6; on the slow phone the pauses while the film gets ready fell from 255 to about 130 ms. Screenshots of film, hero and builder were the same to the eye; the builder's identical to the pixel.
- No number isolates the ring change from the welding. To measure one alone, change one and repeat step 3 above.

## Example

```ts
import * as THREE from "three";

/** Pixels per world unit at distance `d`, on a canvas `height` device pixels tall. */
export function pixelsPerUnit(camera: THREE.PerspectiveCamera, d: number, height: number): number {
  return height / (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}

/**
 * Columns per full turn for an outline `r` from the middle whose tightest bend has radius `bend`
 * (r itself for a circle, far less at the corners of a square), so that the silhouette strays from
 * the true curve by at most `px` pixels. Rounded up to a multiple of four, so that a cut cake and its
 * slice get whole columns on the same azimuths.
 */
export function columnsFor(r: number, bend: number, pixels: number, px = 0.5): number {
  const n = Math.PI * r * Math.sqrt(pixels / (2 * bend * px));
  return Math.max(24, Math.ceil(n / 4) * 4);
}
```
