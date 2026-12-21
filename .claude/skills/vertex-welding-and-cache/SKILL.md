---
name: vertex-welding-and-cache
description: Share vertices between triangles in three.js geometry (indexed vs non-indexed, creased normals then mergeVertices, tolerance), keep the GPU's post-transform vertex cache busy, and avoid the mergeGeometries index/attribute trap. Use when a shape is built with toCreasedNormals, toNonIndexed, ExtrudeGeometry or PolyhedronGeometry, when merging parts in apps/web/src/three, or when geometry memory or vertex work is too high.
---

# Vertex welding and the vertex cache

Welding does not change a single triangle or pixel. It changes how many corners the graphics card stores and runs through the vertex shader.

## Mathematical foundations

**Corners per triangle.** Non-indexed geometry stores three corners for every triangle, and every one is shaded. Indexed geometry stores each distinct corner once. For a closed triangle mesh, Euler's formula (V − E + F = 2) with E = 3F/2 gives V ≈ F/2: about one vertex per two triangles, so a smooth closed shape can need as little as one sixth of the non-indexed corners. Creases keep corners apart (each side has its own normal), so real shapes land above that; geometry.ts says welding leaves "about a fifth of the corners".

**Post-transform vertex cache.** The GPU keeps recently shaded vertices by index; a triangle whose corners were shaded a moment ago reuses them instead of running the vertex shader again. The measure is vertex shader runs per triangle: 3 for non-indexed (no index, nothing to reuse), approaching 0.5 for a well-ordered closed mesh. Strips built row by row, as `gridGeometry` builds them, reuse most of the row before when rows are short; long rows (144 or 240 columns) miss part of it. Only indexed geometry can benefit at all.

**Memory.** A corner here carries position (12 bytes), normal (12) and uv (8); garnish adds colour (12). An index is 2 bytes (Uint16) while the largest index fits, otherwise 4: `setIndex(array)` picks Uint32 by itself when needed.

**Tolerance.** `mergeVertices(geometry, tolerance = 1e-4)` hashes every attribute (position, normal, uv, colour) after rounding to a grid of that size: `Math.trunc(value * 10^k + half)` with `k = log10(1 / tolerance)`. Corners merge only when all attributes land in the same cells. Two values closer than the tolerance can still straddle a cell edge and stay apart; the tolerance is absolute, the same for positions in cake units (radius about 0.9), unit normals and uv already scaled to lengths by `scaleUv`.

## How this project does it

`toCreasedNormals` must give corners at one position different normals where the surface folds, so it first turns the geometry non-indexed (`geometry.index ? geometry.toNonIndexed() : geometry`) and returns triangles that share nothing. geometry.ts welds straight after:

```ts
function finish(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.rotateX(-Math.PI / 2);
  return weld(toCreasedNormals(geo, Math.PI / 5), geo);
}

function weld(creased: THREE.BufferGeometry, before: THREE.BufferGeometry): THREE.BufferGeometry {
  before.dispose();
  const welded = mergeVertices(creased);
  creased.dispose();
  welded.computeBoundingSphere();
  return welded;
}
```

`finish` serves `slabGeometry` and `ringGeometry` (both `ExtrudeGeometry`, non-indexed); `boardGeometry` calls `weld(toCreasedNormals(g, Math.PI / 5), g)` on a grid. Corners that are the same point facing the same way become one; across a fold the normals differ, the hashes differ, and the corners stay apart, so creases survive.

`gridGeometry` is indexed from the start and smooth everywhere; with `wrap` the last column joins the first, so a closed shape has no seam to weld.

`mergeGeometries` needs every input indexed or every input non-indexed, and every input with the same attribute names; otherwise it logs "All geometries must have compatible attributes" and returns `null`. garnish.ts meets the first rule with a trivial index:

```ts
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map((p) => (p.index ? p : indexed(p))))!;
}

function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
  return g;
}
```

and the second with `paint()`, which gives spheres, cylinders and wicks a `color` attribute so they merge with coloured grids. `indexed()` is for compatibility only: it shares nothing, and costs index memory. The same pattern appears in geometry.ts for the non-indexed cut faces from `sectionGeometry` (`g.setIndex(Array.from({ length: count }, (_, v) => v))` plus zero `uv`) before `join()`. `toFlat` (`toNonIndexed`, `computeVertexNormals`, `indexed`) keeps crisp faces on the chocolate bar while staying mergeable. `chipGeometry` (icosahedron), `shardGeometry` and `barGeometry` (extrusions) go through `indexed()`; `strandGeometry` only when the capsule has no index.

## Supported technologies

`mergeVertices`, `toCreasedNormals`, `mergeGeometries` and `estimateBytesUsed` come from `three/examples/jsm/utils/BufferGeometryUtils.js` (three.js 0.187). Indexed drawing and the vertex cache work the same under WebGL2 and WebGPU; the welded geometry needs no change for `WebGPURenderer`.

## Optimization strategies

1. Crease first, weld second: normals must be final before corners are compared.
2. Weld in the shape's own units (garnish pieces are about 1 wide), never after scaling to world size, where 1e-4 becomes coarse.
3. Shapes cached once per session (`once()` in garnish.ts, `shape()` in assortments.tsx) are candidates for `mergeVertices` in place of `indexed()`; the weld runs once. Measure corners and build time before keeping it.
4. Leave indexed grids alone: welding a `gridGeometry` result finds nothing to share.
5. Dispose intermediates as `weld` does; a creased copy of a 240-column coat is several times the welded size.

## Common mistakes

- `computeVertexNormals()` after welding a creased shape: it averages across the fold and the crease is gone.
- Mixing indexed and non-indexed parts in `mergeGeometries`, or parts with and without `color` or `uv`: `null`, then a crash at the `!`.
- Expecting fewer triangles: welding changes corners and vertex work only; fragment work is unchanged.
- Expecting a uv seam to weld: different uv means different hashes. Close seams with `wrap` instead.
- Welding two separately computed copies of one point (for example `cos(0)` and `cos(2π)`) and trusting the tolerance: they can straddle a cell edge.
- Disposing the creased copy while still using the source: `toCreasedNormals` returns the very same object when given non-indexed geometry (so `weld` disposes one object twice, harmlessly).

## Validation rules

- Before and after screenshots at the same camera and seed (render route or Stage props, see adaptive-level-of-detail) compared with `likeness()` from `apps/api/src/lib/perceptual.ts`: a correct weld changes no normal, so expect the same picture; anything at or below `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }` means creases were lost.
- Triangle count (`index.count / 3`) identical; corner count (`attributes.position.count`) and `estimateBytesUsed` lower.
- `gl.info.memory.geometries` and the triangles of a whole picture with `gl.info.autoReset = false`.

## Benchmarks

- 21 December 2026, docs/TESTING.md: "creased shapes share their corners again" was part of the round in which the shapes went from 2.6 to 1.8 MB of the graphics card and the slow phone's pauses while the film gets ready fell from 255 to about 130 ms. The ring reductions landed in the same round; no figure separates the two.
- "About a fifth of the corners" is the comment in geometry.ts, not a dated measurement. Measure a shape with the example below.

## Example

```ts
import * as THREE from "three";
import { estimateBytesUsed, mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Creased normals, then shared corners, as finish() in geometry.ts does, with what it saved. */
export function weldWithReport(source: THREE.BufferGeometry, crease = Math.PI / 5) {
  // Given non-indexed geometry, toCreasedNormals hands back the same object: dispose once, at the end.
  const creased = toCreasedNormals(source, crease);
  const welded = mergeVertices(creased);
  welded.computeBoundingSphere();
  const report = {
    triangles: welded.index!.count / 3,
    cornersBefore: creased.attributes.position!.count,
    cornersAfter: welded.attributes.position!.count,
    bytesBefore: estimateBytesUsed(creased),
    bytesAfter: estimateBytesUsed(welded),
  };
  creased.dispose();
  if (creased !== source) source.dispose();
  return { geometry: welded, report };
}
```
