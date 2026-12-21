---
name: shader-compilation-caching
description: Prepare every three.js WebGL program before it is drawn (gl.compile on the right render target, a little at a time, waiting with program.isReady through KHR_parallel_shader_compile), prepare shadow and PMREM programs, and upload geometry and textures unseen, so a 3D scene never stalls the page. Use when a 3D scene jerks the first time something appears, when adding materials, lights, shadows or instanced colours to the film or stage, or when touching apps/web/src/three/prepare.ts or Projector.tsx.
---

# Shader compilation and caching

The page stood still for 1.6 seconds while the graphics driver prepared the film's materials (docs/TESTING.md, Smoothness). The fix is a rule: ask for every program early, wait without blocking, draw only what is ready.

## Mathematical foundations

There is little arithmetic here; there is a cost model.

- **What a program is.** three.js writes GLSL for each set of material parameters: material type, which maps are present, vertex colours, instancing and instance colours, the number of lights and shadows, fog, and the output of the current render target (colour space and tone mapping). Programs are cached by that key (`gl.info.programs`); materials with the same key share one. `customProgramCacheKey` adds to the key (the `pouring` material in materials.ts returns `"pouring"`).
- **When it costs.** `compileShader` and `linkProgram` return at once; the driver works afterwards. The cost lands on whoever asks for the result: `getProgramParameter(LINK_STATUS)`, an info log, or the first draw with the program, which blocks until it is done. BRAND.md: "a graphics driver needs up to a tenth of a second for each new material".
- **KHR_parallel_shader_compile** lets the driver compile on its own threads and answer `COMPLETION_STATUS_KHR` without blocking. three.js wraps it as `program.isReady()`; without the extension `isReady()` says true at once ("It may cause a stall when it's first used", three.module.js).
- **Uploads.** Vertex buffers and textures travel to the card on their first draw. One large first draw is one long frame.
- **Frame budget.** At 60 pictures a second a frame has 16.7 ms; the page's own work needs part of it. prepare.ts works in slices of 3 ms.

## How this project does it

`Projector.tsx` runs the steps in order, with `breath()` (one animation frame plus a task) between them:

1. `studio(gl, room.film, lamps, strong ? 256 : 128, still)` builds the light map. It first compiles the lamp sheets on the film target, then makes `PMREMGenerator` only compile its programs by swapping its private `_renderCube` for `_compileMaterial` ("This reaches into the library's own parts: if they change, the map is still made, only less smoothly"), waits with `settled()`, and only then calls `fromScene`.
2. `room.compile()` compiles each post pass of the darkroom for the target it draws into.
3. `prepare(gl, scene, camera, room.film, still)`:

```ts
const layers = camera.layers.mask;
camera.layers.enableAll();
await littleByLittle(all, alive, (o) => {
  gl.setRenderTarget(film);
  gl.compile(o, camera, scene);
  gl.setRenderTarget(null);
});
```

`all` holds every mesh and point cloud, hidden ones too: the film reveals layers, coating and decorations as it runs. The scene is passed as the third argument so the program sees the scene's lights. The film target matters: three.js gives a render target linear output without tone mapping and the canvas `outputColorSpace` with tone mapping, which are different programs.

`gl.compile` does not build shadow programs, so prepare.ts adds one `MeshDepthMaterial` per combination of turned side, instanced and tinted (see gpu-instancing), compiles those, then waits:

```ts
async function settled(gl: THREE.WebGLRenderer, alive: () => boolean) {
  const waiting = new Set(gl.info.programs as unknown as { isReady(): boolean }[]);
  while (alive()) {
    await calm();
    for (const p of waiting) if (p.isReady()) waiting.delete(p);
    if (waiting.size === 0) return;
    await new Promise((go) => setTimeout(go, 24));
  }
}
```

`calm()` waits for two on-time frames first: a question to the driver waits for everything the card still has to do.

4. Uploads, one object at a time and unseen: the film target gets a 1 × 1 scissor, each object is moved alone onto layer `ALONE` (darkroom.ts), its hidden parents made visible and culling switched off, and the scene is drawn. Pixel cost is nil; the upload happens in its own slice.
5. `gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production"`: "Reading the driver's remarks makes the page wait for it: only while developing."

The hero's curtain (`components/motion/cloth.ts`) does the same in plain WebGL2: link, then poll `COMPLETION_STATUS_KHR` every 24 ms, and keep the still curtain until it is ready.

## Supported technologies

WebGL2 in three.js 0.187 with R3F 9.8. `renderer.compileAsync(scene, camera, targetScene)` is the public form of compile-and-wait; prepare.ts adds slicing, shadow programs and uploads. Under WebGPU, pipelines are created asynchronously and `WebGPURenderer.compileAsync` exists, but `gl.info.programs`, `isReady()`, the `PMREMGenerator` internals and `onBeforeCompile` are WebGL only: prepare.ts would need rewriting.

## Optimization strategies

1. Fewer distinct programs: share materials (`remember()` in materials.ts) and avoid needless variations (a map present on one material and absent on another, `DoubleSide` on one, vertex colours on another).
2. Prepare before it is seen: on computers the film prepares while the visitor is still at the top of the page (BRAND.md, Motion).
3. Keep slices short (3 ms) and never ask the driver a question that needs an answer on the main path.
4. Prepare every pass's target type: film target, mirror, shadow map, post passes.
5. After preparing, keep the parameters fixed: lights, shadows and instance colours decided before `prepare()`.

## Common mistakes

- Drawing right after `gl.compile`: the draw blocks until the driver finishes.
- Compiling while the canvas is the target and drawing into a render target, or the reverse.
- Forgetting shadow, instanced or tinted variants, or objects that are hidden or on other layers.
- Adding a texture, `instanceColor` or a light after preparing: a new program mid-film.
- Turning shadows or lights on or off while the scene runs (a quality setting that drops cast shadows, for example): every lit material gets a new program key and is compiled again.
- `onBeforeCompile` without its own `customProgramCacheKey`: the changed shader can share the cache entry of the plain material.
- Leaving `checkShaderErrors` on in production.

## Validation rules

- Smoothness as docs/TESTING.md measures it: scroll the whole homepage at an even 900 px a second and record every frame; the worst one should stay under about 50 ms on later visits.
- Note `gl.info.programs.length` when `onReady` fires and again after scrolling through the film: it must not grow.
- A performance profile of the film's start should show slices of a few milliseconds, not one long task.
- No visual change is expected: screenshots before and after at the same camera and seed, compared with `likeness()` from `apps/api/src/lib/perceptual.ts`.

## Benchmarks

docs/TESTING.md, Smoothness (the section gives no date; the file's measurements are dated 21 December 2026), worst single frame while scrolling at 900 px/s:

| | Worst picture |
| --- | --- |
| Before (laptop graphics, Intel UHD) | 1.6 s |
| Laptop graphics, first visit / later visits | 73 ms / 18 ms |
| Graphics card (RTX 2060), first visit / later visits | 0.3 s / 12 ms |
| Phone-size window, later visits | 37 ms |

"The 1.6 s were the page waiting for the graphics driver to prepare the film's materials." The remaining first-visit time is the browser's own programs (through Dawn, "about a quarter of a second each"). Also in docs/TESTING.md: waiting for the curtain's program cost 0.26 s of LCP on the slow phone, 0.02 s once prepared in the background.

## Example

```ts
import * as THREE from "three";
import { breath, calm } from "./prepare";

/**
 * Asks the driver for every program `scene` needs when drawn into `target`, a few milliseconds at a
 * time, and resolves when all are finished. Hidden objects count: they appear later. Shadow programs
 * are not included; prepare.ts shows how to add them.
 */
export async function ready(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, alive: () => boolean) {
  const all: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) all.push(o);
  });
  const mask = camera.layers.mask;
  camera.layers.enableAll();
  const waiting: Promise<unknown>[] = [];
  let start = performance.now();
  for (const o of all) {
    if (!alive()) break;
    gl.setRenderTarget(target);
    waiting.push(gl.compileAsync(o, camera, scene));
    gl.setRenderTarget(null);
    if (performance.now() - start < 3) continue;
    await breath();
    start = performance.now();
  }
  camera.layers.mask = mask;
  await Promise.all(waiting);
  await calm();
}
```
