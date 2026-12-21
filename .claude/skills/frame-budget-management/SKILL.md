---
name: frame-budget-management
description: Measure frame time against a 120/90/60/30 fps budget and find out WHY frames are late (graphics card, the scene's own script, or the rest of the page) before changing anything. Use when a 3D or canvas scene stutters, when adding a render loop, or before any performance optimisation of a scene in this project.
---

# Frame budget management

## Mathematical foundations

- **Budget.** At a target rate *f* a picture may take *B* = 1000 / *f* ms: 8.33 (120), 11.11 (90),
  16.67 (60), 33.33 (30). The target is the fastest one the screen can show: from the median of
  the first ~24 `requestAnimationFrame` intervals *r*, the first target with *B* ≥ 0.95 *r*
  (`targetFor` in `apps/web/src/graphics/budget.ts`). A 165 Hz screen aims at 120.
- **Late share.** Intervals are locked to the screen's refresh, so averages hide stutter. Count the
  share of intervals above 1.5 *B* (a missed slot): that is the stutter a visitor sees.
- **Percentiles, not means.** p50 says "usually", p95/p99 say "the jerks". The 1% low is
  1000 / mean(slowest 1% of intervals).
- **Smoothing.** An exponential moving average with half-life *h* samples keeps
  *k* = 2^(−1/*h*) of the old value per sample: *x* ← *k x* + (1 − *k*) *s*.
- **Cause.** For each picture, measure the scene's script time *c* (first frame callback → end of the
  last render) and, where timer queries exist, the card's time *g*. With p75 over a window of 60
  pictures: *g* > 0.75 *B* → card; else *c* > 0.6 *B* → script; else unknown (no timer) or the rest
  of the page (`classify`).

## How this project does it

- `apps/web/src/graphics/stats.ts`: `RollingWindow` (ring buffer, percentiles without allocating
  while recording), `Ema`, `onePercentLow`, `median`.
- `apps/web/src/graphics/budget.ts`: `FrameBudget.record({ intervalMs, cpuMs, gpuMs })` returns a
  `BudgetReport` every 60 pictures: p50/p95/p99, late share, dropped frames, 1% low, cpu/gpu p75,
  `bottleneck` and `headroom`. A gap of more than six slots is a scene resting (drawn on demand),
  not a slow picture, and is skipped.
- `apps/web/src/graphics/gpu-timer.ts`: `GpuTimer` over `EXT_disjoint_timer_query_webgl2`; results
  are polled without waiting and dropped after a disjoint event.
- `apps/web/src/three/AdaptiveQuality.tsx`: a `useFrame(…, -1000)` callback marks the start of each
  picture, a wrapper around `gl.render` times every render of it (contact shadows render too), and
  `addAfterEffect` closes the picture and feeds the budget.
- The film keeps its own pacing (`Metronome` in `apps/web/src/three/Projector.tsx`), which uses the
  same idea: the late share over 48 beats.

## Supported technologies

WebGL2 with three.js 0.187 / R3F 9.8. Timer queries are offered by Chromium on most desktops; many
phones and Safari do not offer them, which is why "unknown" exists. WebGPU has timestamp queries
(`timestamp-query` feature); the budget takes any `gpuMs`, so a WebGPU timer can feed it.

## Optimization strategies

- Decide the cure from the cause: pixels for the card, script work for the script, nothing for
  the rest of the page (see `adaptive-quality-control`).
- Measure in windows (60 pictures ≈ 1 s at 60 fps) and act at most once per window.
- Keep the measuring code allocation-free: no arrays or objects per frame.

## Common mistakes

- Using the mean frame time: one 200 ms stall and 59 fast frames average to "fine".
- Treating vsync-locked intervals as the card's time: a picture done in 3 ms still waits 16.7 ms.
- Counting the rest between on-demand renders as slow pictures.
- Reading a timer query that is not ready (`QUERY_RESULT` before `QUERY_RESULT_AVAILABLE`): the page
  waits for the card.
- Reducing quality when the page itself (layout, other scripts) makes the frames late.

## Validation rules

- Unit tests with synthetic streams: `apps/web/src/graphics/engine.test.ts` (target detection,
  window reports, rests, every cause).
- In the browser: `window.__graphics[scene].reports` shows the last 30 reports of each 3D stage.
- Compare against Chrome's own frame timing in a performance trace when in doubt.

## Benchmarks

Measured with `npm run bench:3d` (see `graphics-benchmark-lab`); the results of the run of
21 December 2026 are in `docs/TESTING.md`. Do not quote numbers that were not measured.

## Example

```ts
import { FrameBudget } from "@/graphics/budget";

const budget = new FrameBudget();
let last = 0;
function frame(now: number) {
  const start = performance.now();
  drawScene();
  const report = budget.record({ intervalMs: last ? now - last : 0, cpuMs: performance.now() - start });
  last = now;
  if (report && report.bottleneck !== "none") console.debug("late", report.bottleneck, report.p95Ms);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```
