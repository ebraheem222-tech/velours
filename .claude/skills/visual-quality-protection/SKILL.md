---
name: visual-quality-protection
description: Prove that an optimisation kept the look: compare original and optimised pictures with SSIM (mean and worst patches), PSNR, edge preservation, colour difference (ΔE) and frame-to-frame stability, against per-scene thresholds, and reject changes that fail. Use before keeping any graphics, geometry, image-compression or shader optimisation in this project.
---

# Visual quality protection

## Mathematical foundations

- **SSIM** per 8×8 patch (step 4), on luminance *Y* = 0.2126 R + 0.7152 G + 0.0722 B:
  SSIM = ((2μₐμ_b + C₁)(2σₐ_b + C₂)) / ((μₐ² + μ_b² + C₁)(σₐ² + σ_b² + C₂)),
  C₁ = (0.01·255)², C₂ = (0.03·255)². Report the mean and the **worst patches** (the lowest one in a
  hundred): a local smudge must not hide behind a large clean area.
- **PSNR** = 10 log₁₀(255² / MSE) over RGB: simple, blind to structure; useful as a second opinion.
- **Edge preservation**: correlation of Sobel gradient magnitudes. Silhouettes going soft (lower
  render size, fewer segments) or jagged show here before SSIM moves much.
- **Colour difference**: mean and p99 ΔE (CIE 1976) in Lab (D65). About 2.3 is a just noticeable
  difference side by side.
- **Temporal stability**: the ratio of frame-to-frame change between optimised and original
  sequences showing the same motion; above 1 means added flicker or shimmer.
- **Masking**: for cut-outs, judge only patches where something is drawn, on each page colour the
  picture can sit on; an empty background would make every version look perfect.

## How this project does it

- `packages/shared/src/similarity.ts` (no dependencies): `luminance`, `drawnPatches`, `blockSsim`,
  `psnr`, `edgePreservation`, `colourDifference`, `toLab`, `temporalStability`, `compareImages`,
  `failures(report, limits)`, `SCENE_THRESHOLDS` (SSIM ≥ 0.97, worst ≥ 0.85, edges ≥ 0.95, ΔE ≤ 2.3).
- `apps/api/src/lib/perceptual.ts` uses the same SSIM to pick the smallest image that still looks the
  same (thresholds mean ≥ 0.96, worst ≥ 0.78, tuned by eye on the store's pictures at 1.5× zoom).
- `scripts/bench-3d.mts` photographs each 3D scene at a fixed moment with every knob at its best
  (`?gfx=fixed`) and with adaptive quality, and prints the comparison and any failed measure.

## Supported technologies

Any raw RGBA pixels: Playwright screenshots decoded with sharp in Node, `ImageData` in a browser,
`readPixels` from a render target.

## Optimization strategies

- Fix everything that is not under test: camera, light, animation time, random seeds, viewport,
  pixel ratio. The store's scenes are seeded (`seeded()` in geometry.ts, `seed` props).
- Set thresholds per scene and per effect; tune them once by eye on real pictures, side by side and
  zoomed, then let the numbers guard them.
- Keep a reversible history: the adaptive controller records every change and whether it was kept.

## Common mistakes

- Judging by PSNR alone (it punishes harmless noise and misses lost structure).
- Comparing pictures taken at different moments of an animation or progressive render: wait until
  the film's darkroom has accumulated (the lab waits 3.5 s at a fixed scroll position).
- Comparing a moving scene (the live curtain sways with time and wind): the lab skips its still.
- Averaging over an empty background.

## Validation rules

- `packages/shared/src/similarity.test.ts`: identical pictures pass every measure; a softened outline
  fails edges; a colour cast fails ΔE; flicker raises temporal change; Lab matches the standard.
- `apps/api/test/perceptual.test.ts`: the image encoder judges cut-outs only where drawn.
- A geometry change in this project (layer discs 24 → 10 rings, coating top 12 → 4, welding) was
  accepted after before/after screenshots of the film, hero and builder looked the same; the
  builder's were identical to the pixel (21 December 2026).

## Benchmarks

Image compression with these measures: demo pictures AVIF −24 %, WebP −30 %; storefront art 1193 KB
WebP → 462 KB AVIF (docs/TESTING.md, 21 December 2026).

## Example

```ts
import { compareImages, failures, SCENE_THRESHOLDS } from "@velours/shared/similarity";

const report = compareImages(original, optimised);
const failed = failures(report, { ...SCENE_THRESHOLDS, edges: 0.97 });
if (failed.length) throw new Error(`optimisation rejected: ${failed.join(", ")}`);
```
