---
name: render-on-demand-and-visibility
description: When the storefront's canvases draw at all: R3F frameloop "never"/"demand"/"always", invalidate() after changes, pausing on IntersectionObserver and visibilitychange, creating the 3D scene only a few screens ahead, and the device and idle gating in useRich3D. Use when adding or changing any canvas (3D Stage, the film, the cloth curtain, the sugar dust), when something keeps drawing off screen or in a hidden tab, when a demand-mode scene freezes, or when deciding whether a device gets live 3D.
---

# Render on demand, and only when seen

A frame not drawn costs nothing. Every canvas in the store answers three questions before it draws:
is this visitor's device meant to have it (`useRich3D`), is it on screen or about to be
(IntersectionObserver), and is the tab visible (`visibilitychange`). Then, if it is drawing, it draws
only as often as something changes.

## Mathematical foundations

**Cost model.** GPU and battery cost is roughly pictures drawn × cost per picture. "always" draws at
the screen's rate (60–165 Hz) whether or not anything moved; "demand" draws n·s pictures for n changes,
s being the frames needed to settle (`Settle` in Stage.tsx asks for 8): a still cake draws 8, then none.
The curtain at rest draws at most once per 15 ms from 1024 px wide and once per 30 ms below
(`now - last < (innerWidth < 1024 ? 30 : 15)`): at most about 66 and 33 pictures a second.

**Lead distance.** A scene that needs time T to prepare must start when the visitor is at least v·T
away, v the scroll speed. A root margin of m viewport heights gives m·h/v seconds of warning: the
story's `rootMargin: "250% 0px"` gives 2.5 screens, the film's pausing observer only `80px`, because
pausing and resuming are cheap while creating is not.

**Combining signals.** draw = deviceAllowed ∧ near ∧ tabVisible. Each signal arrives from a different
event source; store each one and recompute the conjunction, never derive one from another.

## How this project does it

- `apps/web/src/three/Film.tsx`: `<Canvas frameloop="never" …>`. R3F never draws; the Projector runs its
  own rAF loop and calls `advance(seconds, false)`. `invalidate()` does nothing in "never" mode. The
  Projector's loop runs while `running || !primed`: the first two pictures are made even off screen, so
  the film can begin without a wait; after that `running` (the `visible` state) stops it.

```ts
let near = true;
const update = () => setVisible(near && document.visibilityState === "visible");
const io = new IntersectionObserver((reports) => {
  near = Boolean(reports.at(-1)?.isIntersecting);
  update();
}, { rootMargin: "80px" });
```

- `apps/web/src/three/Stage.tsx`:

```ts
const animate = continuous || autoRotate;
const frameloop = !visible ? "never" : animate || quality === "high" ? "always" : "demand";
```

  In "demand", every change asks for a picture: `Framing` calls `invalidate()` after placing the camera,
  `Settle` keeps 8 frames coming after the cake or look changes and then calls `onReady` once, `Spin`
  invalidates on pointer moves and while it eases back. `StoryScene`'s `Circling` invalidates every
  frame, which is fine because it is `continuous` anyway. With `quality === "auto"`, drei's
  `PerformanceMonitor` lowers the pixel ratio to 1 and turns shadows off on decline.
- `apps/web/src/components/motion/cloth.ts`: `run()` starts or cancels its rAF from `seen` (an
  IntersectionObserver, last report wins) and `document.visibilityState`; the idle throttle above.
  `LiveCurtain.tsx` also sets `data-rest` on the hero when the curtain is off screen so its CSS
  animations stop.
- `apps/web/src/components/motion/Motes.tsx`: the same `update()` pattern, plus a 30 fps cap.
- `apps/web/src/components/home/Story.tsx`: the film or stage is mounted only when `near` is true,
  set by an IntersectionObserver with `rootMargin: "250% 0px"`. On computers (`theatre && motion &&
  rich && settled && large`) `loadFilm()` is called once the page has settled and `near` follows after
  2800 ms; phones wait until somebody scrolls.
- `apps/web/src/lib/motion.ts`, `useRich3D(minWidth = 1024)`: false for reduced motion, a window
  narrower than `minWidth`, `connection.saveData`, or `deviceMemory < 4`; otherwise decided after
  `load`, in `requestIdleCallback` (timeout 2500 ms) or `setTimeout(…, 800)`, and only if a WebGL2
  context can be made. The film's story calls `useRich3D(theatre ? 0 : 1024)`; Motes, which needs
  no WebGL, uses `useSettled()` and so runs on phones too.
  `useSettled()` turns true 900 ms after `load`.

## Supported technologies

- R3F 9.8: `frameloop` "always" | "demand" | "never", `invalidate()` (ignored under "never"), the store's
  `advance(timestamp, runGlobalEffects)`; any `useFrame` with priority above 0 stops R3F's own render.
- IntersectionObserver, Page Visibility API; three.js 0.187 on WebGL2, raw WebGL2 (cloth), Canvas 2D
  (Motes). `requestIdleCallback` is missing in Safari (hence the timeout fallback); `deviceMemory` and
  `connection.saveData` exist only in Chromium and are undefined elsewhere, which lets the device through.
- WebGPU: the scheduling carries over unchanged (frameloop, observers, visibility). Differences: three's
  `WebGPURenderer` must finish `await renderer.init()` before the first picture, and a lost GPU arrives
  as the device's `lost` promise rather than a `webglcontextlost` event.

## Optimization strategies

- Default to "demand"; use "always" only while something animates by itself, and switch back.
- Pause, do not destroy: the film keeps its context and compiled programs off screen; recreating them
  would cost the preparation pauses again.
- Create early, draw late: wide margin for creating (250 %), narrow for drawing (80–120 px or none).
- Gate by device before downloading: `useRich3D` decides before the dynamic import, so devices without
  the means (little memory, Save-Data, no WebGL2, reduced motion) never fetch three.js.
- Settle and stop: after a change, a fixed handful of frames for shadows and textures, then nothing.

## Common mistakes

- Calling `invalidate()` on the film and expecting a picture: it is in "never" mode.
- A "demand" scene with a `useFrame` animation that never invalidates: it freezes after one picture.
  The opposite, invalidating every frame unconditionally, silently turns "demand" into "always".
- Trusting the browser to pause: rAF stops in hidden tabs, but timers do not, and an off-screen
  canvas in a visible tab keeps drawing.
- Using the first IntersectionObserver report when several arrive at once; use the last.
- Re-deriving one signal from another. Stage.tsx's `visibilitychange` handler used to set visible
  from `getBoundingClientRect().bottom > -120` only, so a canvas far below the screen counted as
  visible again when the tab returned, until the observer next reported. Fixed on 21 December 2026:
  it now keeps the observer's last answer (`near`) and combines it with the tab's state. Keep the two
  signals separately.
- Mounting 3D before the page is idle: it competes with the largest picture and the first input.
- Forgetting `cancelAnimationFrame` and `disconnect()` in the effect's clean-up.

## Validation rules

1. Chrome Performance panel: scroll the film off screen, then hide the tab; record 5 s each. There
   must be no `FireAnimationFrame` from the film or the curtain, and the GPU track must go quiet.
2. A demand-mode Stage left still: after the 8 settling frames, no further GPU work. Its screenshots
   before and after the change are identical, or compared with `likeness()` from
   `apps/api/src/lib/perceptual.ts`.
3. Network panel on a phone profile: three.js and the film's chunks are not fetched until the visitor
   is within 2.5 screens of the story; with reduced motion or Save-Data, never.
4. `npm run test:e2e`: `tests/e2e/motion.spec.ts` covers the live curtain, the film on a computer and on
   a phone, and the still versions under reduced motion.

## Benchmarks

- docs/TESTING.md (paragraph without a date): the homepage no longer loads the 3D library for the hero,
  which took the desktop homepage from 509 to 228 KB of JavaScript.
- docs/TESTING.md, 21 December 2026: homepage 192 KB of JavaScript; on computers the film follows once
  the page is quiet (281 KB, was 316).
- No measurement exists of energy or GPU time saved by pausing. To measure: Chrome's Performance
  monitor (CPU and GPU usage) for 30 s with the canvas on screen, off screen and in a hidden tab, before
  and after.

## Example

The visibility half of a new canvas, in the codebase's pattern, and how it drives the frame loop.

```ts
"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True while the element is on screen (or within `margin`) and the tab is visible. Kept as two facts:
 * the observer says nothing about hidden tabs, and visibilitychange says nothing about scrolling.
 */
export function useShown(el: RefObject<HTMLElement | null>, margin = "80px"): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    let near = true;
    const update = () => setShown(near && document.visibilityState === "visible");
    const io = new IntersectionObserver((reports) => {
      // Several reports can arrive at once while the page is laid out: the last one is how it is now.
      near = Boolean(reports.at(-1)?.isIntersecting);
      update();
    }, { rootMargin: margin });
    io.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [el, margin]);
  return shown;
}

// In a component: draw only when asked, and not at all when nobody can see it.
// const shown = useShown(holder, "120px");
// <Canvas frameloop={!shown ? "never" : spinning ? "always" : "demand"}>…</Canvas>
```
