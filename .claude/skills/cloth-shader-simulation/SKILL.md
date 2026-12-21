---
name: cloth-shader-simulation
description: The homepage's live satin curtain, computed per pixel in a WebGL2 fragment shader (folds, reach at each height, lighting) instead of simulated with particles; its scroll wind and pointer hand, its late-frame "thrift" resolution scaling, low-power GPU request, context-loss stop, the still CSS curtain shown while the program compiles (data-wait), and why startCurtain must stay self-contained. Use when editing apps/web/src/components/motion/cloth.ts, Curtain.tsx or LiveCurtain.tsx, adding an effect to the curtain, or choosing between an analytic shader and a verlet/position-based cloth.
---

# Cloth as a shader

The curtain has no particles, springs or mesh. Each pixel asks: how far does the cloth reach from the
wall at this height, which fold am I in, how is that fold tilted towards the lamp? The answer is a
height field z(x, y) worked out from scratch every picture. The only state carried between pictures is
a handful of numbers (`wind`, `hand`, the opening time).

## Mathematical foundations

**Reach.** `reach(v)` (v = height from 0 at the top to 1 at the hem, tie at `TIE = 0.6`) blends a
tied-back profile into the closed width `size.x * 0.515` by k = smoothstep of
`open * 1.42 - far * 0.62 - 0.02`, where `far = sqrt((v - TIE)² + 0.006) - 0.077` is the distance from
the tie: the middle goes first, the top and hem follow.

**Folds.** u = x / reach(v) normalises across the cloth, so the same 7.7 folds squeeze together as it
is drawn back. Phase f = 7.7 · 2π · w, with w = u plus small sines (static wrinkles, slow breathing
where the cloth hangs free, wind and opening speed, and the hand). Height: crest = sign(sin f)·|sin f|^0.74
(broader crests than a sine), times a depth proportional to fold spacing (`min(e, size.x * 0.3) / 7.7 *
0.2`), so slopes stay alike whether folds are tight or loose. A pinch at the tie narrows them.

**Normals and light.** Finite differences with a 1.2 px step give ∂z/∂x and ∂z/∂y; n = normalize(−∂z/∂x,
−∂z/∂y, 1). Diffuse = max(0, n·l)^1.25, sheen = max(0, n·normalize(l + (0, 0, 1)))^16 (a Blinn-style half
vector towards the viewer). Brightness indexes a five-stop colour ramp from the theme (`--cloth-0…4`).

**The hand.** A pointer presses a hollow: `hand.z * bell(dx, 95) * bell(dy, 130)` with
bell(x, w) = e^(−(x/w)²). A mouse counts by `pointermove`, a finger by `touchmove` with its path measured
on the screen, because it takes the page along with it (its way up or down counts for the direction, at
0.4). Its strength grows with pointer speed and decays exponentially:
`hand.force *= Math.exp(-dt * 1.7)`, half-life ln 2 / 1.7 ≈ 0.41 s, the same at any frame rate.

**Wind.** A leaky integrator of scroll velocity: `wind += ((scrollY - scrolled) / 260 - wind * 1.9) *
Math.min(1, dt * 5)`, clamped to ±1 for the shader.

**Opening.** `ease(x) = 1 - (1 - x)³(1 + 0.9x)` over `LONG = 2.5` s after `WAIT = 0.22` s; `speed` is the
finite difference of the ease over 16 ms, times 22, and makes the pulled cloth swing after the hand.

**Analytic shader versus verlet or position-based cloth.** Verlet integrates particles
(x ← 2x − x_prev + a·dt²) and then projects distance constraints k times per frame: cost O(N·k), state
that must persist (ping-pong textures or CPU arrays and uploads), a mesh with normals to draw, and
stability that depends on dt and k. The shader's cost is fixed per pixel (fold() three times, each a
few sines), it has no state to diverge, and it is exact at any resolution. Choose the shader when the
cloth is pinned, moves by small perturbations of a known rest shape, touches nothing, and reads mainly
through folds and sheen, as a stage curtain does. Choose verlet or position-based dynamics when it
must collide with geometry, be picked up, drape over arbitrary shapes, tear, or be seen in 3D from a
moving camera.

## How this project does it

- `startCurtain(canvas)` in `apps/web/src/components/motion/cloth.ts`: returns at once if already
  running or `prefers-reduced-motion`. Sets `data-wait` (unless `curtainOpened`), which in theatre.css
  pauses the still CSS curtain closed and hides its tied drapes. A 1400 ms `patience` timer removes
  `data-wait`, so the still curtain opens by itself if the program is slow.
- `calm(prepare)`: waits for two pictures in a row under 26 ms (or 1200 ms) before touching WebGL,
  because a driver query that needs an answer makes the page wait for all queued GPU work.
- `prepare()`: `getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth:
  false, powerPreference: "low-power" })`, compiles and links, then polls
  `KHR_parallel_shader_compile`'s `COMPLETION_STATUS_KHR` every 24 ms (via `calm`) before reading
  `LINK_STATUS`. If the still curtain was already released, the live one takes its place 2400 ms after
  the release, already open (`curtainOpened = true`).
- `hang()`: two draws per picture (left and right, `side` ±1) of one quad; the vertex shader limits the
  quad to `span` of the width and the fragment shader `discard`s past the cloth and its shadow.
- Thrift, "cloth is soft: a device that falls behind draws it smaller, and nobody can tell":

```ts
if (opening || stirred) {
  if (dt > 0.004) least = Math.min(least, dt);
  if (dt > least * 1.6) late++;
  if (++beats === 24) {
    if (late > 3 && thrift > 0.5) {
      thrift -= 0.2;
      measure();
    }
    beats = late = 0;
  }
}
```

  `measure()` sets `scale = Math.min(devicePixelRatio || 1, innerWidth < 1024 ? 1.25 : 1.4) * thrift`.
  Thrift only goes down (1 → 0.8 → 0.6 → about 0.4), and pixel count falls with its square.
- Pausing: `run()` from an IntersectionObserver and `visibilitychange`; at rest at most one picture per
  15 ms (30 ms under 1024 px). Colours are read by `dye()` once and on the `vl:mode` event.
- `webglcontextlost` calls `stopCurtain()`: stop drawing, abort listeners, remove `data-on`; the still
  drapes return. No attempt to restore.
- `apps/web/src/components/motion/Curtain.tsx` writes `startCurtain.toString()` into the page as an
  inline script with the page's nonce, after stripping `//` comments and indentation, so the curtain
  opens with the first pictures. `LiveCurtain.tsx` adopts it once React runs (or starts it after a
  client-side navigation) and stops it on leaving.

## Supported technologies

- Raw WebGL2 with GLSL ES 3.00 (`#version 300 es`); `KHR_parallel_shader_compile` where offered (without
  it the status is read at once). No three.js: the curtain must not wait for any library.
- CSS fallback: the still curtain in theatre.css, used for reduced motion, no WebGL2, no scripts, a
  failed link, or a lost context.
- WebGPU: not used. The same field would port to a WGSL fragment shader, compiled with
  `createRenderPipelineAsync` instead of polling `COMPLETION_STATUS_KHR`; WebGL2 is still the wider
  target for an inline script that must run on every browser.

## Optimization strategies

- Draw only the part of the width the cloth covers (`span`), and `discard` beyond it and its shadow.
- Let the shader do the maths and keep CPU work to a few uniforms per picture.
- Scale resolution, not detail, when late: soft cloth hides a lower pixel ratio well.
- Ask for the low-power GPU: the curtain should never be the reason a laptop wakes its graphics card.
- Never read driver state synchronously while the page is busy (`calm`, parallel compile).

## Common mistakes

- Importing anything into `startCurtain` or using a module-level constant: the inlined copy has no
  module scope and throws. Everything lives inside the function.
- Writing ` // ` inside a string other than a GLSL comment: Curtain.tsx's comment stripping would cut it.
- Calling `getProgramParameter(…, LINK_STATUS)` straight after linking: it stalls until compiled.
- Removing `data-wait` handling: the still curtain would open and then be replaced by a closed one.
- Frame-rate-dependent decay (`force *= 0.97` per frame): the hand fades twice as fast at 120 Hz.
- Letting thrift recover upward without a probe: it would oscillate (the film's Metronome shows how).
- Retrying after context loss in a loop; the still curtain is the designed answer.

## Validation rules

1. Look: freeze `time` (a fixed `age`) in a development build and compare screenshots before and after
   with `see()`/`likeness()` from `apps/api/src/lib/perceptual.ts`, judged on both page colours.
2. Opening on a 4× slowed CPU: the still curtain must stay closed until the live one is ready, never
   open twice, and give way after 1400 ms if the program is late.
3. Frame times while scrolling and while moving the pointer: p50, p95, p99 of rAF gaps; log `thrift`.
4. Force a context loss (`WEBGL_lose_context`): the still drapes return and nothing throws.
5. `tests/e2e/motion.spec.ts`: live on a first visit and after coming from another page; still under
   reduced motion.

## Benchmarks

- docs/TESTING.md (list without a date, alongside the 21 December rounds): preparing the curtain's
  program in the background while the still curtain stays closed; waiting for it had cost 0.26 s of
  LCP on the slow phone (4× slower CPU), now 0.02 s.
- docs/TESTING.md, "Smoothness" (no date given): the top of the homepage, where the curtain hangs among
  other things, went from 49 to 144 pictures/s on a first visit and 160–165 later (Intel UHD).
- No measurement isolates the cloth shader's GPU time. To measure, time the two `drawArrays` calls with
  `EXT_disjoint_timer_query_webgl2` where available, at thrift 1, 0.8 and 0.6.

## Example

A new stir inside `hang()`: a gust when the theme switches. Everything stays inside the function.

```ts
// Next to `wind` and `hand`, inside hang():
let gust = 0;
addEventListener("vl:mode", () => (gust = 1), listen);

// In draw(): the gust also counts as stirring, so the idle throttle does not slow it.
const stirred = scrollY !== scrolled || hand.force > 0.06 || Math.abs(wind) > 0.04 || gust > 0.04;
// ...after dt is known, decaying the same at every frame rate:
gust *= Math.exp(-dt * 2.4);
gl.uniform1f(where.wind, Math.max(-1, Math.min(1, wind + gust * 0.5)));
```
