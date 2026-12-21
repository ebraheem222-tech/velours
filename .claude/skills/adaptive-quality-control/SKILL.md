---
name: adaptive-quality-control
description: Turn a scene's quality knobs (render size, shadows, detail, particles) down and up from measured frame budgets, aimed at the real bottleneck, with probing, hysteresis and back-off so quality never pumps. Use when a 3D stage should adapt to weak devices, when replacing drei's PerformanceMonitor, or when adding a new quality knob to a scene in this project.
---

# Adaptive quality control

## Mathematical foundations

- **Knob model.** A knob has levels 0…*n*−1 (0 looks best), the costs it relieves
  (`fragment` = shading pixels, `vertex` = geometry and passes, `cpu` = the scene's script) and a
  visibility rank. A step down picks the knob that relieves the measured cause with the lowest
  visibility: score = rank of its relief in the wanted list × 1000 + visibility.
- **Probing instead of guessing.** A step down is a trial, judged after one settling report on the
  average of the next three (`judgeOver`) against the average of the four before (the baseline).
  With the card's time (timer queries) it counts as helping only if the card got faster by 10 % or by
  half its earlier swing, whichever is more: the card's time swings with the camera (a cake turned
  towards the lens fills more pixels; 6.7–9.9 ms within seconds on the product view), and a single
  report after a step can look better by chance. Without timer queries the late share must fall to
  ≤ 0.7 of before, or p95 by ≥ 15 %. A step that did not help is undone and its knob held for 20
  reports, doubling with each failure, and not tried again in the visit after three, so it cannot
  return as a hitch every few seconds. The controller learns (`gpuKind` = fragment or vertex,
  `unknownIsGpu`) and the next step follows what it learnt, the same rule as the film's `Metronome`
  ("if slowing down did not help, something else is busy").
- **Hysteresis.** Down: two late reports in a row (`downAfter`). Up: `patience` (5) calm reports in
  a row, with ≥ 35 % of the budget spare when the card's time is known, or every picture on time.
- **Guarded steps.** A knob (or its later levels, `guardedFrom`) that the eye can see is only used
  below `onlyBelowFps` (55 in the stage), never to chase a 120 Hz screen.
- **Exponential back-off.** A step up that has to be taken back doubles that knob's wait (up to 64×),
  so a device on the edge settles instead of oscillating.
- **One change per window**, then `settle` (1) window before judging: the effect of a change must be
  visible in the numbers before the next decision.

## How this project does it

- `apps/web/src/graphics/quality.ts`: `AdaptiveQualityController(knobs, options)`, `update(report)`
  returns the change made or null; `diagnostics()` gives levels, the trial being judged, held knobs,
  what was learnt and the history (every change, `kept` true/false: the history is reversible).
- `apps/web/src/three/AdaptiveQuality.tsx`: the R3F component that feeds it inside a canvas.
- `apps/web/src/three/Stage.tsx` (hero, builder, product 3D): knobs `resolution` [1.5, 1.25, 1] max
  pixel ratio, capped at the screen's own (fragment, visibility 1; the smallest size only below
  55 fps), `contact` shadow size [512, 256] (fragment+vertex, 2), `shadows` on/off (fragment+vertex,
  3, only below 55 fps). What each step costs the eye was measured by the lab (same camera, SSIM). Level 0 of every knob is what the stage always drew, so a
  device that keeps up loses nothing. It replaced drei's `PerformanceMonitor`, which dropped the pixel
  ratio and the shadows together, forever, whatever the cause.
- `?gfx=fixed` keeps every knob at 0 and only measures (the lab's baseline).

## Supported technologies

Pure TypeScript, no browser APIs: the same controller works for WebGL2, WebGPU or Canvas 2D scenes;
only the knobs' effects differ. Transitions are discrete steps; a continuous knob (a pixel ratio) can
be eased by the consumer.

## Optimization strategies

- Order knobs by what shows least: render size first (shading only), shadow sizes next, removing
  shadows or detail last.
- Give every knob an honest relief list: a shadow map relieves both fragment and vertex work (it
  re-draws the scene), resolution relieves fragment only.
- Remember levels that held (`rememberLevels` in `device.ts`) so the next visit starts there.
- Never adapt offline renders (`quality="high"` in Stage, used by the path-traced pictures).

## Common mistakes

- Lowering the pixel ratio when the script is the bottleneck: nothing improves and the picture is
  blurrier.
- Changing several knobs at once: you cannot tell which helped, and quality drops more than needed.
- Raising quality as soon as one window is calm: it oscillates.
- Starting high on every visit on a device known to be weak.

## Validation rules

- `apps/web/src/graphics/engine.test.ts`: the right knob for each cause, undo when it did not help,
  learning, nothing for "browser", patience and back-off, settling and history, judging by the card's
  time, escalating holds, guarded levels, two late reports before acting, and a chance dip in the
  card's time not passing for an effect.
- In the lab: the adaptive run must not be slower than the fixed run where the device keeps up, and
  its still picture must pass `SCENE_THRESHOLDS` (`visual-quality-protection`) unless a knob was
  actually lowered.

## Benchmarks

See `docs/TESTING.md` (graphics lab, 21 December 2026). Only numbers from a real `npm run bench:3d`
run belong there.

## Example

```ts
import { AdaptiveQualityController, type Knob } from "@/graphics/quality";

const knobs: Knob[] = [
  { name: "resolution", levels: 3, relieves: ["fragment"], visibility: 1 },
  { name: "particles", levels: 3, relieves: ["cpu"], visibility: 1 },
];
const quality = new AdaptiveQualityController(knobs, {
  onChange: (levels) => {
    renderer.setPixelRatio([1.5, 1.25, 1][levels.resolution!]!);
    dust.count = [400, 200, 100][levels.particles!]!;
  },
});
// once a second, from the frame budget:
quality.update(report);
```
