---
name: environment-and-shadow-cost
description: Weigh what lighting costs in the three.js scenes: the studio light map made from glowing sheets (PMREM 128/256), spot and directional shadow maps (size, PCF, bias, normalBias, update rate), drei ContactShadows (resolution, frames), drei Environment and the Reflector floor, each in passes, fragment work and memory. Use when changing lights, shadows, reflections or the environment in apps/web/src/three (Film.tsx, Projector.tsx, prepare.ts, Stage.tsx), or when the film or stage is slow on built-in graphics.
---

# Environment and shadow cost

Light in these scenes is paid three ways: extra passes (anything that draws the scene again), fragment work in every lit pixel, and memory for the maps. Know which one a change moves.

## Mathematical foundations

- **Passes.** Every pass that draws the scene runs the vertex work of everything it sees again, plus fragment work for its own pixels. A shadow map is a pass from the light; a mirror is a pass from a mirrored camera; contact shadows are a pass from below plus blur passes.
- **Shadow map memory.** `mapSize²` texels. In three.js 0.187 a PCF shadow map is a render target with a 32-bit depth texture (hardware comparison, linear filtering): 4 bytes a texel for depth alone, so 4 MiB at 1024² and 16 MiB at 2048², with the target's colour texture on top. 2048 has four times the texels of 1024, and four times the shadow pass's fragments.
- **Shadow texel size.** One texel covers `frustum width / mapSize` of the world. Edges alias when a texel is larger than a screen pixel; a tight shadow camera (`near`, `far`, angle or orthographic bounds) puts the texels where the cake is.
- **PCF sampling.** In 0.187, `getShadow` takes five hardware-filtered taps on a Vogel disk, turned per pixel by interleaved gradient noise. `shadow.radius` widens the disk; it does not add taps. The cost per lit pixel is fixed per shadowed light.
- **Bias.** `bias` shifts the depth compared; `normalBias` moves the lookup along the surface normal. Too little gives acne (stripes on lit faces); too much detaches shadows from their objects at the foot of the cake.
- **PMREM light map.** The environment is rendered into a cube of `size` per face and prefiltered into mip levels for rough surfaces: memory grows with `6 × size²`, so 256 holds four times the texels of 128. It is built once; every frame afterwards pays only the lookups in each standard or physical material.
- **Mirror.** The `Reflector` draws the scene again into a `textureWidth × textureHeight` half-float target; the floor then reads it (here 21 taps per floor pixel, a 3 × 7 blur).

## How this project does it

**Film** (Film.tsx, Projector.tsx, darkroom.ts):

- Light map: `studio(gl, room.film, lamps, strong ? 256 : 128, still)` puts the six glowing sheets of `LAMPS` in a dark room and makes a PMREM (prepare.ts); `scene.environment = light?.texture ?? null; scene.environmentIntensity = 0.8`. `strong` is a graphics card of its own: `builtIn()` tests the renderer name for Intel or Radeon integrated graphics; phones are never strong.
- One shadow: the lamp's spot light, `castShadow shadow-mapSize={[map, map]} shadow-bias={-0.0016} shadow-normalBias={0.03} shadow-radius={5} shadow-camera-near={2} shadow-camera-far={9}` with `const map = strong ? 2048 : 1024;`, on a canvas with `shadows="percentage"` (PCF). The other lights cast none.
- Once per picture: Projector sets `gl.shadowMap.autoUpdate = false`; `develop()` sets `gl.shadowMap.needsUpdate = true` and draws the steps `take(CAKE, true)`, `take(SET, false)`, `mirror.reflect(...)`, `take(AIR, false)`, then the post passes. The `Reflector` also turns shadow updates off while it draws ("Avoid re-computing shadows").
- Mirror floor: `usePolish(phone ? 0 : strong ? 1024 : 640)`; width 0 means no mirror at all. `new Reflector(new THREE.CircleGeometry(5.6, 64), { color: 0xffe3ea, textureWidth: width, textureHeight: Math.round(width * 0.625), clipBias: 0.002, shader: POLISH, multisample: 0 })`; its own `onBeforeRender` is switched off and darkroom.ts calls it as a step. The `AIR` layer (beam, dust, polish) is "seen by the visitor, not worth mirroring".
- Other knobs by strength: `dpr={strong ? [1, 1.75] : [1, phone ? 1.75 : 1.25]}`, `Dust count={strong ? 420 : 190}`, `density` 1.2 / 0.95 / 0.74.

**Stage** (Stage.tsx):

- Key directional light: `shadow-mapSize={[1024, 1024]}`, bias −0.0004, normalBias 0.02, orthographic bounds ±2, near 0.5, far 12.
- drei `Environment` with seven `Lightformer` panels: `resolution={hiRes ? 1024 : 512} frames={1}`: one half-float cube render, once.
- drei `ContactShadows`: `resolution` 512, `frames={animate ? Infinity : 1}`, `blur={animate ? 1.1 : 2.6}`, `key={specKey}` so a new cake gets a fresh one. Each update is a depth render of the scene from below plus blur draws (horizontal and vertical, twice with drei's default `smooth`).
- In the working tree at the time of writing, an adaptive quality controller (three/AdaptiveQuality.tsx, `KNOBS` in Stage.tsx) can lower the render size, step the contact shadow to 256 (`CONTACT = [512, 256]`) and drop cast shadows on a device that cannot keep up.

## Supported technologies

three.js 0.187 on WebGL2, R3F 9.8 (`shadows="percentage"` selects `PCFShadowMap`), drei 10.7 (`ContactShadows`, `Environment`, `Lightformer`). `WebGPURenderer` has its own shadows and PMREM generator, and `ReflectorNode` in place of `Reflector`, but the GLSL here (`POLISH`, the film's `ShaderMaterial`s, drei's blur shaders from three-stdlib) and the PMREM internals used by `studio()` are WebGL only.

## Optimization strategies

1. Size by device, as the film does: 2048 / 256 / 1024-wide mirror for a graphics card, 1024 / 128 / 640 for built-in graphics, no mirror on phones.
2. Draw shadows when something moved: once per picture in the film; on change only in still scenes (example below).
3. `frames={1}` for contact shadows and environments that do not change.
4. Fit shadow cameras tightly instead of raising `mapSize`.
5. Keep what need not be mirrored off the mirror's layers; keep `castShadow` off where no shadow shows (the flames in toppings.tsx).
6. Decide sizes before preparing the scene: changing them later rebuilds targets, and turning shadows on or off compiles every lit material again (see shader-compilation-caching).

## Common mistakes

- Raising `mapSize` to cure acne (that is bias) or to soften edges (that is `shadow.radius`).
- `normalBias` so high that the cake floats above its own shadow.
- `ContactShadows` left at `frames={Infinity}` in a still scene: a depth pass and four blur draws every frame for nothing.
- `Reflector` with its default `multisample` of 4: more memory and a resolve per picture; the film passes 0.
- Leaving `scene.environment` set after the canvas goes; Projector clears it and disposes the map.

## Validation rules

- Count a whole picture: `gl.info.autoReset = false`, `gl.info.reset()`, draw (the film needs all `STEPS` of `develop`), then read `gl.info.render.calls` and `gl.info.render.triangles`; shadow and mirror passes are included. Remove one pass (no mirror, no cast shadow) to see its share.
- Check what the mirror draws: `getReflectionCamera(camera).layers.mask` after the first picture. The camera is cloned when it is first needed and copies the layers the scene camera has at that moment: in the film that was the set alone (darkroom draws one layer at a time), so the floor mirrored the curtain but never the cake. Fixed on 21 December 2026 in `usePolish` (Film.tsx): the copy is set to `CAKE` and `SET` explicitly. Measured on the laptop graphics: up to 64 draw calls a picture instead of 49, frame times unchanged within run-to-run noise (p50 6.3–6.6 ms against 6.2–6.6).
- Memory: `gl.info.memory.textures`, and the arithmetic above for each target.
- Look: screenshots at the same camera and seed compared with `likeness()` from `apps/api/src/lib/perceptual.ts`. Shadows live in a small part of the picture, so read `worst` as well as `mean` against `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }`.
- Time on the hardware that matters: built-in graphics (the Smoothness table in docs/TESTING.md uses Intel UHD) as well as a graphics card.

## Benchmarks

- 21 December 2026, docs/TESTING.md: the heaviest picture of the film draws 171,000 triangles instead of 244,000 after the geometry work. A picture includes the shadow update and the mirror step (darkroom.ts); TESTING.md does not split the figure by pass.
- No measured cost exists for shadow-map size, PMREM size, contact shadows or the mirror. Measure each with the pass-removal method above and a GPU timer (`EXT_disjoint_timer_query_webgl2` where the browser offers it).

## Example

```tsx
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";

/**
 * Shadows for a scene that stands still (frameloop "demand"): the shadow map is drawn again for the
 * first few pictures after `token` changes (a new cake, a new look) and not otherwise. The film does
 * the same once per picture. Not for scenes that turn or move: their shadows change every frame.
 */
export function ShadowsOnChange({ token, frames = 8 }: { token: string; frames?: number }) {
  const gl = useThree((s) => s.gl);
  const left = useRef(frames);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  useEffect(() => {
    left.current = frames;
  }, [token, frames]);
  useFrame(() => {
    if (left.current <= 0) return;
    left.current -= 1;
    gl.shadowMap.needsUpdate = true;
  });
  return null;
}
```
