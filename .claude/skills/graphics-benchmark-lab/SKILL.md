---
name: graphics-benchmark-lab
description: Run and extend the repeatable graphics lab (npm run bench:3d) that measures the store's live scenes (scroll film, cake builder, product 3D view, cloth curtain) for fps, p95/p99, 1% low, dropped frames, long tasks, draw calls, triangles, GPU uploads, heap and GPU time, with fixed versus adaptive quality and a visual comparison. Use before and after any 3D or rendering change, and when someone asks how fast a scene is.
---

# Graphics benchmark lab

## Mathematical foundations

- Frame intervals come from `requestAnimationFrame` while the visitor's action runs (scrolling the
  film, turning a cake): fps = frames / time; p50/p95/p99 by nearest rank; 1% low = 1000 / mean of
  the slowest 1 %; dropped = intervals above 1.5 × the refresh interval (the 10th percentile of the
  intervals, so a 165 Hz screen is recognised).
- Draw calls and triangles per picture: every `drawElements`/`drawArrays` (and instanced) call is
  counted per canvas between two animation frames; triangles from the primitive mode and count
  (× instances).
- GPU upload: bytes passed to `bufferData`, `texImage2D` and `texStorage2D` per canvas: a lower
  bound of the card's memory for geometry and textures.
- Repeatability: same viewport, pixel ratio, CPU slowdown, scroll speed and drag path; scenes are
  seeded. Compare runs on the same machine only.

## How this project does it

`scripts/bench-3d.mts` (`npm run bench:3d`, run with tsx):

- profiles: `desktop` (1440×900, ratio 1), `igpu` (the same with `--force_low_power_gpu` and ratio 2:
  laptop graphics on a sharp screen), `phone` (390×844, ratio 2.625, touch, 4× slower processor);
- scenes: `film` (/en, scroll through the story), `builder` (/en/build, drag), `product`
  (/en/p/noir-velours, 3D view, drag), `curtain` (/en, opening and wind; desktop only);
- each scene twice: `?gfx=fixed` (every quality knob at its best, measuring only) and adaptive;
- a still picture of each scene in both runs, compared with `compareImages` from
  `packages/shared/src/similarity.ts`;
- the adaptive stage's own view from `window.__graphics[scene]` (levels, last bottleneck, card time
  where timer queries exist, number of changes);
- full results in `bench-3d.json` (`--out=`), a summary per scene on the console.

Options: `--profiles=desktop,igpu,phone`, `--scenes=film,builder`, `BASE=http://localhost:3150`.

## Supported technologies

Playwright with installed Google Chrome, WebGL2. GPU time needs `EXT_disjoint_timer_query_webgl2`
(desktop Chromium usually; reported as n/a otherwise). `performance.memory` is Chromium only.

## Optimization strategies

- Measure a production build (`npm run build` then the store), never the development server.
- Run before and after a change with the same profiles; keep both JSON files.
- Add a scene by adding an entry to `SCENE` with `ready`, `act` and `still` (null for scenes that
  never hold still), and its canvas selector.

## Common mistakes

- Comparing numbers from different machines or power modes (laptop on battery throttles).
- Reading fps on a scene drawn on demand while nothing moves: there are no frames to measure.
- Forgetting that a headless or remote session may use another graphics card: the lab prints the
  card's name per run.
- Writing numbers into docs that no run produced.

## Validation rules

- The adaptive run must not be slower than the fixed run on a device that keeps up (it should change
  nothing there: identical stills, levels all 0).
- Where adaptive lowered a knob, its still is judged against `SCENE_THRESHOLDS` and reported.

## Benchmarks

Results of the run of 21 December 2026 are recorded in `docs/TESTING.md` (graphics lab). Earlier
film measurements on this machine (same date, before/after the geometry and bundle work): heaviest
picture 244,000 → 171,000 triangles, uploads 2.62 → 1.76 MB, film preparation pauses on the slow
phone profile 255 → about 130 ms.

## Example

```bash
npm run build && npm run start            # or the project's preview
npm run bench:3d -- --profiles=desktop,phone --scenes=film,builder --out=before.json
# … change something …
npm run bench:3d -- --profiles=desktop,phone --scenes=film,builder --out=after.json
```
