---
name: gpu-instancing
description: Draw many copies of one decoration with a single three.js InstancedMesh (per-instance matrices and instanceColor), decide when instancing pays (draw calls against triangles), and keep shadows and shader preparation right for instanced and tinted meshes. Use when adding or changing toppings, candles or strewn pieces (apps/web/src/three/toppings.tsx, garnish.ts), when draw calls are high, or when instanced pieces vanish, flicker or stall the film.
---

# GPU instancing

Instancing removes draw calls, not triangles. It pays where the cost is in the number of objects, not in their size.

## Mathematical foundations

**Cost model.** A frame costs roughly `Σ calls × c_call + Σ vertices × c_vertex + Σ fragments × c_fragment`. `c_call` is paid on the processor: state changes, uniform uploads and the browser's own checks (WebGL goes through ANGLE or Dawn). An `InstancedMesh` of `n` copies is one call with `n ×` the vertices and fragments. Instancing wins when `n` is large and each copy small (sprinkles, pearls, crumbs); for two large copies it saves one call and nothing else.

**Per-instance data.** Each copy has a 4×4 matrix (`instanceMatrix`, 16 floats, 64 bytes) built as `M = T·R·S` (`Matrix4.compose(position, quaternion, scale)`), and optionally a colour (`instanceColor`, 3 floats). three.js multiplies the colours: material colour × vertex colour (when `vertexColors`) × instance colour.

**Culling.** The whole `InstancedMesh` is tested against the view as one object, by a bounding sphere over all copies (`computeBoundingSphere()`). If copies move after the sphere was computed, they can be culled while on screen.

**Every pass draws it again.** A copy that casts shadows is drawn into the shadow map as well, instanced, with a depth program of its own (`USE_INSTANCING`, plus the instance-colour variant when it has colours). In the film a picture is a shadow update and the CAKE, SET, mirror and AIR steps (`develop` in darkroom.ts); decorations sit on the cake layer.

## How this project does it

toppings.tsx: "Each kind of piece is one shape drawn many times (InstancedMesh): a hundred sprinkles cost one draw call." `Garnish` arranges every topping of a surface (`arrange`, seeded), then draws one `Instances` per part of each model (a cherry is two: fruit and stem). Geometry comes from the `once()` cache in garnish.ts and materials from the `plainMaterial` cache in materials.ts, so all tiers share them.

```tsx
useLayoutEffect(() => {
  const mesh = ref.current;
  if (!mesh) return;
  const r = seeded(seed + 17);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  items.forEach((it, i) => {
    q.setFromEuler(it.rot);
    m.compose(it.pos, q, new THREE.Vector3(it.scale, it.scale, it.scale));
    mesh.setMatrixAt(i, m);
    if (colors?.length) mesh.setColorAt(i, new THREE.Color(colors[Math.floor(r() * colors.length)]!));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  shown.current = -1;
}, [items, colors, seed]);
// ...
return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={castShadow} receiveShadow frustumCulled={!falling} />;
```

- While the cake is decorated, `useFrame` rewrites every matrix from `landing(t)`, only when `falling()` changed (`if (p === shown.current) return;`), keeps the scale above zero (`Math.max(1e-4, it.scale * size)`), and culling is off because the sphere no longer covers the falling pieces.
- `Candles` draws candle and flame as two `Instances`; the flame has `castShadow={false}`.
- `Piece` draws one piece as plain meshes for small pastries; `Tinted` clones the shared material for a tint, which is one more material and one more call per piece.
- prepare.ts prepares the shadow program once per combination, because the depth program differs for instanced and tinted meshes:

```ts
const many = (o as THREE.InstancedMesh).isInstancedMesh === true;
const tinted = many && Boolean((o as THREE.InstancedMesh).instanceColor);
const key = `${side} ${many} ${tinted}`;
// ...
const double = many ? new THREE.InstancedMesh(o.geometry, material, 1) : new THREE.Mesh(o.geometry, material);
if (tinted) (double as THREE.InstancedMesh).setColorAt(0, new THREE.Color());
```

- trace.ts unrolls every copy (`getMatrixAt`, `getColorAt`) into one mesh for the path tracer.
- The lean canvas registers `InstancedMesh` in its `extend` list (Canvas.tsx); without it `<instancedMesh>` fails.

## Supported technologies

three.js 0.187 `InstancedMesh` on WebGL2 (instanced arrays are core), R3F 9.8 `<instancedMesh args={[geometry, material, count]}>`. `WebGPURenderer` also draws `InstancedMesh`; the WebGL-only parts here are prepare.ts and the GLSL materials around it. `BatchedMesh` (different shapes, one call) exists in 0.187 and drei 10.7 has `<Instances>`/`<Merged>`; the project uses neither.

## Optimization strategies

1. One `InstancedMesh` per (geometry, material) pair; anything else that differs per copy (roughness, clearcoat) means another part, as `MODELS` does.
2. Colour per instance instead of cloning materials, once more than a few copies share a shape.
3. Candidates to measure: repeated `<Piece model="kernel" …>` in assortments.tsx (`chunks.slice(0, 8).map(...)` and the row of kernels) are separate meshes and calls.
4. Small pieces whose shadows are not seen can drop `castShadow`: each caster is drawn again in every shadow update. Compare screenshots first.
5. For matrices rewritten every frame, `mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)` tells the driver; the project leaves the default. Measure before adopting.
6. Keep `count` stable: a new `items.length` changes `args`, R3F builds a new `InstancedMesh`, and its buffers and programs are new to the driver.

## Common mistakes

- Forgetting `instanceMatrix.needsUpdate` or `instanceColor.needsUpdate`: the old placement stays.
- Calling `setColorAt` for the first time after the scene was prepared: `instanceColor` is created on that call, the program changes, and the driver compiles mid-film (a stall).
- A stale bounding sphere: pieces disappear near the frame's edge. Recompute it, or turn culling off while they move.
- Scale 0 in a matrix: the normal matrix cannot be inverted and shading turns to NaN.
- Expecting instancing to lower the triangle count, or fragment cost.

## Validation rules

- Same camera and seed before and after (`seed` drives `arrange` through `seeded(seed * 7 + 5)` and colours through `seeded(seed + 17)`); compare screenshots with `likeness()` from `apps/api/src/lib/perceptual.ts`, at or above `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }`.
- Count calls and triangles over a whole picture: set `gl.info.autoReset = false`, `gl.info.reset()`, draw, read `gl.info.render.calls` and `gl.info.render.triangles`. Instanced triangles count every copy.
- After any change to colours or shadows, check the film still prepares everything: no long frame when decorations first appear.

## Benchmarks

docs/TESTING.md records no draw-call counts. "A hundred sprinkles cost one draw call" is a structural statement in toppings.tsx, not a measurement. To measure, count calls with the steps above for a cake with many toppings (sprinkles or crumbs), with `Instances` and with an equivalent set of `Piece` meshes, and time a picture in the browser's performance panel.

## Example

```ts
import * as THREE from "three";
import { seeded } from "./geometry";

interface Placement {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: number;
}

/**
 * Writes every piece's place, and a colour picked from `colors`, into one instanced mesh, then fixes
 * its bounds so the view test sees all of them. The mesh must have room for `items.length` copies, and
 * colours must be set before the scene is prepared, or the driver compiles a new program later.
 */
export function lay(mesh: THREE.InstancedMesh, items: Placement[], colors?: string[], seed = 1): void {
  const r = seeded(seed + 17);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    m.compose(it.pos, q.setFromEuler(it.rot), s.setScalar(Math.max(1e-4, it.scale)));
    mesh.setMatrixAt(i, m);
    if (colors?.length) mesh.setColorAt(i, c.set(colors[Math.floor(r() * colors.length)]!));
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}
```
