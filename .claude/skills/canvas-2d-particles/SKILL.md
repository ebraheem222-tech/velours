---
name: canvas-2d-particles
description: The sugar dust over the homepage hero (a small seeded Canvas 2D particle field capped at 30 fps, paused off screen and in hidden tabs, its colour read only when the theme changes) and its GPU counterpart, the Dust points in the 3D film. Use when editing apps/web/src/components/motion/Motes.tsx or the Dust component in apps/web/src/three/Film.tsx, adding any decorative particles, or chasing style recalculation, battery drain or jank caused by a small animated canvas.
---

# Particles on a 2D canvas, and on the GPU

A few dozen soft dots drift up through the light of the hero. They are drawn on a plain 2D canvas,
because a WebGL context, a shader compile and three.js would cost far more than 34 arcs. Inside the
3D film, where dust must sit in depth and glow in the lamp's beam, the same idea runs as GPU points.

## Mathematical foundations

**Seeded randomness.** Both use the Park–Miller "minimal standard" generator,
seed ← seed · 16807 mod (2³¹ − 1), divided by 2³¹ − 1 for a number in (0, 1). Period 2³¹ − 2. In
JavaScript the product stays below 2⁴⁶, so doubles hold it exactly. Motes start from seed 7, the film's
Dust from 41: the same arrangement on every visit, and screenshots that can be compared.

**Sizes.** r = 0.8 + u³ · 5: cubing skews towards small dots (P(r < 1.8) = 0.2^(1/3) ≈ 0.58). Opacity
a / max(1, 0.8·r) makes big dots fainter, as if nearer the lens and out of focus; a twinkle of
0.6 + 0.4·sin(t/1400 + p) and a sway of 0.018·sin(t/4000 + p) in width units.

**Motion.** y (from the top, in canvas heights) decreases by v·dt·3 per drawn picture, so the dots
rise (v between 0.004 and 0.014); below −0.03 a dot wraps to 1.03, leaving and entering off the edge.

**The 30 fps cap.** `if (now - last < 33) return;` draws on every second frame at 60 Hz (33.3 ms), on
every fifth at 144 Hz (34.7 ms, about 29 per second) and every sixth at 165 Hz (36.4 ms, about 27 per
second). `dt` is measured, so speed does not change with the rate (worked out from the code).

**Why a computed-style read per frame is costly.** `getComputedStyle(el).color` must return an
up-to-date value. If anything has invalidated style since the last frame (the stage's CSS animations
do, continuously), the read forces the browser to recalculate style synchronously inside the script,
on top of the recalculation it will do anyway before painting. Thirty reads a second meant thirty
forced recalculations a second for a colour that changes only when the visitor switches theme.

## How this project does it

`apps/web/src/components/motion/Motes.tsx` (`<Motes className="th-motes" />` in
`components/home/Sections.tsx`), shown once `useSettled()` allows (page quiet, no reduced motion, no
data saver), on phones too, with fewer dots on a smaller stage (17 of 34 on a 390 px phone):

```ts
// The dust takes the theme's colour. Asking the browser for it at every picture made it work out
// the page's styles thirty times a second; it is asked again only when the theme changes.
let colour = "";
const recolour = () => {
  colour = getComputedStyle(canvas).color;
};
recolour();
// Once at the switch, and again when a colour transition of the theme has run its course.
let later = 0;
const themes = new MutationObserver(() => {
  recolour();
  clearTimeout(later);
  later = window.setTimeout(recolour, 700);
});
themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode"] });
```

That is the fix of 21 December 2026; before it, the colour was read inside `draw()`. `theme-mode.ts`
sets `data-theme` and `data-mode` on `<html>` in `apply()`, which is what the observer watches.

- Drawing: `clearRect`, `fillStyle` set once, then per dot `globalAlpha`, `beginPath`, `arc`, `fill`.
- The canvas is sized in CSS pixels (`canvas.width = canvas.clientWidth`), not multiplied by
  `devicePixelRatio`: soft dots do not need it, and it is a quarter of the pixels on a 2× screen.
  A ResizeObserver resizes it.
- `update()` starts or cancels the rAF from an IntersectionObserver (last report) and
  `document.visibilityState`; clean-up cancels the frame, disconnects all three observers and clears
  the pending timeout.

The GPU counterpart, `Dust` in `apps/web/src/three/Film.tsx`, is `<Dust count={strong ? 420 : 190} />`
(`strong` is false for built-in Intel and Radeon graphics and on phones). Positions and two random
numbers per point (`own`) are made once with seed 41; all motion is in the vertex shader from one
`time` uniform: `p.y = mod(p.y - time * (0.02 + 0.045 * own.x), 3.6)`, a sway, brightness from the
distance to the beam's axis (the cone narrows from 1.75 to 0.16 over 6 units), and
`gl_PointSize = clamp(scale * (0.006 + 0.016 * own.y * own.y) / -m.z, 1.0, 26.0)`. Additive blending,
`depthWrite: false`, `frustumCulled={false}`, on the `AIR` layer so the floor's mirror skips it.
Per picture the CPU sets two uniforms.

## Supported technologies

- Canvas 2D (`getContext("2d")`), MutationObserver, IntersectionObserver, ResizeObserver, Page
  Visibility. Works before and without any 3D library.
- three.js 0.187 `Points` with a `ShaderMaterial` and custom attributes, WebGL2, inside R3F 9.8.
- WebGPU: Motes are unaffected. Under `WebGPURenderer` the Dust material would be rewritten in TSL;
  the attributes and the maths stay. An `OffscreenCanvas` in a worker could take Motes off the main
  thread, but at 34 dots it is not worth the extra script.

## Optimization strategies

- Read styles at events, never in a draw loop; theme changes come through `data-theme`/`data-mode`.
- Cap decorative motion at 30 fps and measure `dt` so speed holds.
- Size soft canvases in CSS pixels; set state that does not change per dot (`fillStyle`) once.
- Count by GPU strength: 420 points on a graphics card, 190 on built-in graphics.
- Move per-particle motion into the vertex shader; upload nothing per picture.
- Choose by scale: tens of flat dots over HTML → Canvas 2D; hundreds or more in a lit 3D scene → points.

## Common mistakes

- `getComputedStyle` or `getBoundingClientRect` inside `draw()`: forced style or layout every frame.
- Reading the colour once only: the dust keeps the old theme's colour after a switch. Reading it only
  at the switch: it catches the colour at the start of a transition (hence the second read at 700 ms).
- `Math.random()` for layout: a different arrangement each visit, and screenshots never match.
- Multiplying the canvas by `devicePixelRatio` without need, or resizing it inside the loop.
- Forgetting the hidden-tab check because rAF already pauses there: the observer and the state still
  need to agree when the tab comes back.
- Updating thousands of particles on the CPU and re-uploading a buffer each frame instead of a shader.

## Validation rules

1. Chrome Performance panel, hero on screen and idle, 10 s: per drawn frame there must be no forced
   "Recalculate style" attributed to Motes.tsx; compare the count before and after a change.
2. Switch light and dark: the dust takes the new colour at once and the final colour after the
   transition.
3. Scroll the hero away and hide the tab: no frames from Motes (`FireAnimationFrame` stops).
4. Look: with the seed fixed and time frozen, screenshots before and after match; compare with
   `likeness()` from `apps/api/src/lib/perceptual.ts` if not identical to the pixel.

## Benchmarks

- No measured figure exists for the 21 December 2026 colour fix or for the dust's cost; docs/TESTING.md
  and docs/INSTALL.md do not mention it. To measure: record 10 s of the idle hero in the Performance
  panel before and after, and count `UpdateLayoutTree` (Recalculate style) events and their total time.
- docs/TESTING.md, "Smoothness" (no date given) covers the whole page, dust included: top of the page 49
  → 144 pictures/s on a first visit and 160–165 later on Intel UHD; it does not isolate the dust.

## Example

The colour watcher on its own, for any canvas that takes a colour from the stylesheet.

```ts
/**
 * Calls `then` with the element's colour now, when the page's theme or mode changes, and once more when
 * the theme's colour transition has run its course. Never per frame. Returns the clean-up.
 */
export function watchColour(el: Element, then: (colour: string) => void, settle = 700): () => void {
  let later = 0;
  const read = () => then(getComputedStyle(el).color);
  read();
  const themes = new MutationObserver(() => {
    read();
    clearTimeout(later);
    later = window.setTimeout(read, settle);
  });
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode"] });
  return () => {
    themes.disconnect();
    clearTimeout(later);
  };
}

// In a draw loop capped at 30 pictures a second:
// let colour = "";
// const stop = watchColour(canvas, (c) => (colour = c));
// const draw = (now: number) => {
//   raf = requestAnimationFrame(draw);
//   if (now - last < 33) return;
//   c.fillStyle = colour;
//   ...
// };
```
