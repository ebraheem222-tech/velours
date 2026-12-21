---
name: threejs-bundle-tree-shaking
description: Keep the parts of three.js that no scene uses out of the browser bundle: register only the classes the scenes use in the lean R3F canvas (apps/web/src/three/Canvas.tsx), avoid passing the three namespace around or importing it dynamically (warm-three.ts, warm-fiber.ts), and prove it by grepping and weighing the built chunks. Use when adding a JSX element to a 3D scene, when an "is not part of the THREE namespace" error appears, when changing how the 3D is loaded, or when the 3D's JavaScript grows.
---

# three.js bundle tree shaking

three.js exports several hundred classes; the store's scenes use a few dozen. Whatever the build cannot prove unused travels to every visitor who sees a cake, and is then parsed and run on their processor.

## Mathematical foundations

- **Reachability.** A bundler keeps an export only if something reachable uses it. It needs static `import`/`export`, and it may drop a module that is never used only if the package says it has no side effects: `@react-three/fiber` and `@react-three/drei` declare `"sideEffects": false`; three.js lists only `./src/nodes/**/*`.
- **Namespaces.** `import * as THREE from "three"` is safe while it is used only as `THREE.Mesh`: each access names one export. A namespace used as a value (passed to a function, spread, iterated, or the result of `await import("three")`) could have any property read at run time, so every export is kept.
- **Side effects at the top level** keep code no matter what. In `three.core.js`, `PropertyBinding.Composite = Composite;` and `PropertyBinding.prototype.BindingType = { … }` run when the module loads, so `PropertyBinding` stays in the bundle even when nothing animates.
- **Two sizes.** Compressed bytes (brotli) are the download; unpacked bytes are what the browser parses and compiles. Both matter on a slow phone.

## How this project does it

R3F's own `<Canvas>` registers the whole library: its module does `import * as THREE from 'three'` and calls `React.useMemo(() => extend(THREE), [])`. Importing `Canvas` is enough to keep everything. Canvas.tsx is a lean replacement (same sizing, pointer events and error handling, built on `createRoot`) that registers only what the scenes draw as JSX, and what the drei helpers in Stage.tsx draw:

```ts
/*
 * A scene that uses an element not listed here fails with "R3F: X is not part of the THREE
 * namespace": add the class to the list.
 */
extend({
  AmbientLight,
  BoxGeometry,
  // ... CircleGeometry, CubeCamera, CylinderGeometry, DirectionalLight, DodecahedronGeometry, Group,
  // HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial,
  // OrthographicCamera, PlaneGeometry, PointLight, Points, RingGeometry, SphereGeometry, SpotLight
  TorusGeometry,
});
```

The full error is `R3F: TubeGeometry is not part of the THREE namespace! Did you forget to extend?`, with the JSX tag in PascalCase (`<tubeGeometry>` → `TubeGeometry`). Only JSX tags need registering: `new THREE.TubeGeometry()` in code and `<primitive object={…}>` do not. Film.tsx and Stage.tsx import `Canvas` from `./Canvas`, never from `@react-three/fiber`.

The second trap is loading. Starting three.js, R3F and the film all at once is one long pause, so `loadFilm()` in components/home/Story.tsx starts them one after another:

```ts
async function loadFilm() {
  const breath = () => new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go)));
  await import("@/three/warm-three");
  await breath();
  await import("@/three/warm-fiber");
  await breath();
  return import("@/three/Film");
}
```

Warming with `await import("three")` would hand back the whole namespace and keep every export. warm-three.ts takes one name instead: `export { WebGLRenderer } from "three";` ("A name is taken rather than the whole library, so the build can still leave out the parts that no scene uses"), and warm-fiber.ts `export { createRoot } from "@react-three/fiber";`. next.config.ts also lists `three` and `@react-three/drei` in `experimental.optimizePackageImports`.

## Supported technologies

three.js 0.187, R3F 9.8 (`extend` with an object of constructors, `createRoot`), drei 10.7, Next.js 16 with Turbopack. Under WebGPU the same rule holds: `three/webgpu` shares `three.core.js` with `three` but brings its own renderer and node materials, so register only what is used and do not import both entries without need.

## Optimization strategies

1. Register a class in Canvas.tsx only when a scene uses its JSX tag; remove it when the last use goes.
2. Never pass `THREE` as a value; import names (`import { Mesh } from "three"`) where a module only needs a few.
3. Load in turns, a picture of the page apart, and give each warm module a single named re-export.
4. Import drei helpers by name; each one may pull in more (Stage.tsx's `ContactShadows` brings `three-stdlib` blur shaders).
5. Re-check after upgrading three or R3F: their internals decide what stays.

## Common mistakes

- Importing `Canvas` from `@react-three/fiber` in a new scene: the whole library is back.
- `const THREE = await import("three")` or `import("three").then((m) => …)` to warm or to lazy-load.
- `extend(THREE)` or `Object.keys(THREE)` anywhere.
- Treating `PropertyBinding` (or `parseTrackName`) in the build as a failure: it stays because of its top-level assignments.
- Grepping built chunks for class names: the minifier shortens them, so `PositionalAudio` or `AnimationMixer` never appear, even when their code is there.

## Validation rules

1. Build the storefront (`npm run build --workspace @velours/web`) when nothing else is using the machine.
2. Find the chunk that carries three.js: `grep -l isWebGLRenderer apps/web/.next/static/chunks/*.js`.
3. Grep strings the minifier leaves alone: property names and messages. Audio (`Audio`, `PositionalAudio`): `webkitAudioContext`, `createPanner`. Animation (`AnimationMixer`): `clipAction`, `_activateAction`. None should be found. In the build present on 21 December 2026 none were, while `parseTrackName` was, for the reason above.
4. Weigh the chunks, unpacked and compressed (the example below), and compare with the numbers below.
5. `npm run measure` reports the JavaScript downloaded per page; the 3D must still work: `npm run test:e2e` covers the film (motion.spec.ts) and the builder.
6. No visual change is expected: screenshots of film, hero and builder at the same camera and seed compared with `likeness()` from `apps/api/src/lib/perceptual.ts`.

## Benchmarks

From docs/TESTING.md, measured 21 December 2026 (that morning's figure in brackets):

- three.js: 151 KB → 124 KB compressed; the film's scripts 909 KB → 764 KB unpacked.
- Home page on computers: the film follows once the page is quiet, 281 KB (316) compressed. Cake builder: 483 KB (518).
- On the slow phone, starting three.js alone went from 115 to 85 ms (stated in the same round, in the paragraph on the cake's shapes).

## Example

```ts
// scripts/three-weight.mts: run with `npx tsx scripts/three-weight.mts` after a build.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";

/*
 * Every built chunk that carries three.js: its size unpacked and compressed, and any part of the
 * library that no scene uses but is still there. Class names are shortened by the minifier, so these
 * look for property names, which it leaves alone.
 */
const DIR = "apps/web/.next/static/chunks";
const UNUSED: Record<string, string[]> = { audio: ["webkitAudioContext", "createPanner"], animation: ["clipAction", "_activateAction"] };

for (const name of readdirSync(DIR).filter((f) => f.endsWith(".js"))) {
  const code = readFileSync(join(DIR, name));
  const text = code.toString("utf8");
  if (!text.includes("isWebGLRenderer")) continue;
  const kept = Object.entries(UNUSED).filter(([, marks]) => marks.some((m) => text.includes(m))).map(([part]) => part);
  const kb = (n: number) => `${Math.round(n / 1024)} KB`;
  console.log(name, kb(code.length), `${kb(brotliCompressSync(code).length)} brotli`, kept.length ? `still has ${kept.join(", ")}` : "lean");
}
```
