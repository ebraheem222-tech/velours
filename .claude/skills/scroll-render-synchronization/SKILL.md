---
name: scroll-render-synchronization
description: How the homepage turns scrolling into the film's progress (read once per frame from the page, passed through a ref, followed with frame-rate-independent exponential smoothing) and why lazy sections keep measured placeholder heights. Use when changing apps/web/src/components/home/Story.tsx, the FOLLOW/follow() code in apps/web/src/three/Projector.tsx, LazySection.tsx or the .defer heights in scene.css, or when anything scroll-driven drifts out of step, jitters, re-renders too often or loads too early.
---

# Scroll and render in step

Scrolling is the projector. The pinned story turns the scroll position into a number from 0 to 1 that
the film, frames player, video and small 3D stage read at their own beat. It never passes through
React state at frame rate, and nothing assumes the layout is still what it was when the effect began.

## Mathematical foundations

**Progress.** For the section `el` and its pinned child `.story-sticky`:
p = clamp(−top / (el.offsetHeight − frame.offsetHeight), 0, 1), where top is
`el.getBoundingClientRect().top`. The pinned range is the section's height minus one pinned frame.

**Stages.** stage = min(4, ⌊5p⌋): five stages, so the React state that drives the stage list changes
only four times over the whole scroll. React skips a state update whose value has not changed.

**Exponential smoothing.** The film follows p with x ← x + (t − x)(1 − e^(−k·dt)), k = `FOLLOW` = 7.5
per second. The gap shrinks by e^(−k·dt) per step, and two steps of dt₁ and dt₂ shrink it by
e^(−k·dt₁)·e^(−k·dt₂) = e^(−k(dt₁+dt₂)), exactly one step of dt₁ + dt₂: the motion is the same at 30, 60
or 165 pictures per second. Time constant 1/k ≈ 133 ms, half-life ln 2 / k ≈ 92 ms, 95 % of the way after
3/k = 0.4 s (worked out from k, not measured).

**The linear shortcut.** `x += (t − x)·min(1, k·dt)` (`Spin` in Stage.tsx, k = 3; the curtain's wind
takes a similar step) matches only while k·dt is small: with k = 7.5 at 30 pictures per second it moves
0.25 of the gap against 1 − e^(−0.25) ≈ 0.221, about 13 % more, and it overshoots once k·dt > 1.

**Prediction.** If the target holds still, the filter's position s seconds ahead is the same formula
with dt = s. `begin()` in Projector.tsx uses `follow(now, progress.current, ahead)` to place the camera
where it will be when the picture being made is shown.

**Distance triggers.** An IntersectionObserver with `rootMargin: "250% 0px"` fires when the element is
2.5 viewport heights away in layout. At scroll speed v and screen height h the warning time is 2.5·h/v
(for h = 900 px at 900 px/s, 2.5 s). It is only true if the layout above is as tall as it will be.

## How this project does it

`apps/web/src/components/home/Story.tsx` reads the page itself, at most once per animation frame:

```ts
const read = () => {
  waiting = 0;
  const top = el.getBoundingClientRect().top;
  const p = Math.min(1, Math.max(0, -top / Math.max(1, el.offsetHeight - frame.offsetHeight)));
  progress.current = p;
  setStage(Math.min(4, Math.floor(p * 5)));
  // ...the header makes way while the film runs forward (rolling(), a data attribute on <html>)
};
const moved = () => {
  if (!waiting) waiting = requestAnimationFrame(read);
};
window.addEventListener("scroll", moved, { passive: true });
window.addEventListener("resize", moved);
```

- `progress` is a `useRef(0)` handed to `Film`, `StoryScene`, `FramesPlayer` and `SceneVideo`. `Film` is
  wrapped in `memo` ("the page around it changes with every stage, and nothing in here has to follow").
- The comment says why the position is read every time instead of remembered: sections above only get
  their real height when they come near, so cached offsets would put the film out of step.
- `apps/web/src/three/Projector.tsx`:

```ts
const FOLLOW = 7.5;
const follow = (from: number, to: number, seconds: number) => from + (to - from) * (1 - Math.exp(-seconds * FOLLOW));
// in the beat loop: the step is capped, so a long stall does not jump the film
const step = Math.min(dt, 0.1);
shown.current = follow(shown.current, progress.current, step);
```

  Everything in the scene (lights, the making of the cake) goes by `shown`, not `progress`.
- `apps/web/src/components/home/LazySection.tsx`: a section not yet near is a `<div className="defer"
  data-type=… data-variant=…>`. An IntersectionObserver with `rootMargin: "200% 0px"` asks for it with
  the two after it in one request (`want()` then `flush()` through `loadHomeSections`).
- `apps/web/src/styles/scene.css`, `.defer { min-height: var(--h, 900px); }` with `--h` per section type,
  measured on the store's homepage for phones and for screens from 1024 px (bestsellers 1600/1460 px,
  reviews 1300/550 px, scroll cinema 300svh when motion is allowed, and so on).
- `apps/web/src/styles/motion.css`: homepage sections after the first use `content-visibility: auto`
  with `contain-intrinsic-size: auto 800px`, except `.story`, whose pinned film depends on its real
  height (below 1024 px a non-theatre story gets it, with `auto 1100px`).

## Supported technologies

- DOM: passive scroll listeners, rAF, `getBoundingClientRect`, `position: sticky`,
  IntersectionObserver, `content-visibility` with `contain-intrinsic-size: auto`. React 19 refs and
  `memo`; R3F 9.8 / three.js 0.187 read the ref inside their own loop. WebGPU changes nothing here.
- CSS scroll-driven animations: motion.css uses `animation-timeline: view()` (under `@supports`) for
  purely visual reveals. They cannot feed a WebGL camera, which is why the film reads scroll in script.

## Optimization strategies

- One layout read per frame: coalesce scroll and resize into a single rAF callback.
- Read first, write after: `read()` measures, then sets a data attribute; never interleave the two.
- Keep per-frame values in refs; quantise what React must see (five stages, not a float).
- Predict, then correct: set the scene for the moment the picture will be seen (`begin()`).
- Placeholders as tall as the real thing, per breakpoint: distance triggers stay honest and CLS stays 0.

## Common mistakes

- `setState(progress)` on scroll: the whole section renders 60–165 times a second.
- Caching `offsetTop` at mount: wrong as soon as a lazy section above arrives or `content-visibility`
  learns a real size.
- Reading layout in the scroll handler itself (several reads per frame, forced layouts after writes),
  or a non-passive listener, which can hold scrolling up on touch screens.
- Clamping inside `follow()`: `begin()` calls it with a look-ahead longer than 0.1 s. Cap the frame step
  at the call site, as the beat loop does.
- `min(1, k·dt)` smoothing for anything that must look the same at every frame rate.
- Guessed placeholder heights: TESTING.md records the film seeming nearer on a Hebrew phone, which then
  fetched its 316 KB at once.

## Validation rules

1. Scroll the homepage at an even 900 px/s (the TESTING.md method) and compare p50, p95, p99 and the
   worst rAF gap before and after; scroll back up too.
2. React Profiler during a full scroll: `Story` commits about five times, `Film` not at all.
3. Step through stage boundaries: the highlighted stage and the film agree (the header hides only while
   scrolling forward between p = 0.015 and 0.985). Reload while scrolled so lazy sections arrive above:
   the film must still start and end at the section's edges.
4. `npm run measure`: CLS must stay 0.000 on the homepages; record the network to check the film's
   scripts are not fetched before the visitor is within 2.5 screens (phones).

## Benchmarks

- docs/TESTING.md, 21 December 2026: homepage CLS 0.000 on phone and desktop in all three languages.
  First round that day: the homepage is sent with its first screen only (and the film), 54 → 35 KB
  compressed, 288 → 122 KB of HTML; with guessed placeholder heights the film had seemed nearer on a
  Hebrew phone and its 316 KB were fetched at once (an observation, no timing given).
- docs/TESTING.md, "Smoothness" (no date given): the film part of the page went from 52 to 124–141
  pictures/s on a first visit and 160–165 later (Intel UHD, 165 Hz screen).
- The smoothing itself has no measured figure; measure the lag by logging `progress.current −
  shown.current` per frame during the even scroll.

## Example

A reusable hook for another pinned section, with the same reading rule and smoothing.

```ts
"use client";

import { useEffect, useRef, type RefObject } from "react";

/** How far the visitor is through a pinned section, 0 to 1, read from the page at most once a frame. */
export function useScrollProgress(section: RefObject<HTMLElement | null>, pinned: string, on = true) {
  const progress = useRef(0);
  useEffect(() => {
    const el = section.current;
    const frame = el?.querySelector<HTMLElement>(pinned);
    if (!on || !el || !frame) return;
    let waiting = 0;
    const read = () => {
      waiting = 0;
      // Measured now, never remembered: sections above may have arrived since.
      const top = el.getBoundingClientRect().top;
      progress.current = Math.min(1, Math.max(0, -top / Math.max(1, el.offsetHeight - frame.offsetHeight)));
    };
    const moved = () => {
      if (!waiting) waiting = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", moved, { passive: true });
    window.addEventListener("resize", moved);
    return () => {
      window.removeEventListener("scroll", moved);
      window.removeEventListener("resize", moved);
      cancelAnimationFrame(waiting);
    };
  }, [section, pinned, on]);
  return progress;
}

/** Follows a target with a weight that does not depend on the frame rate: `rate` per second. Cap `seconds` at the call site. */
export const follow = (from: number, to: number, seconds: number, rate = 7.5) => from + (to - from) * (1 - Math.exp(-seconds * rate));
```
