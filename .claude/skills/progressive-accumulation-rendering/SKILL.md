---
name: progressive-accumulation-rendering
description: How the homepage film builds each picture in steps, accumulates jittered low-resolution samples over time, reprojects the last finished picture to where the camera is now, and paces the work with the Pacer. Use when editing apps/web/src/three/darkroom.ts, pacer.ts, leash.ts or Projector.tsx, adding a render pass or step, fixing ghosting, smearing or flicker in the film, or when the film stutters or wastes time on slow or fast devices.
---

# Progressive accumulation and temporal reprojection

The film never waits for a picture. At every beat of the screen it shows the last finished picture,
moved to where the camera is at that moment (`Darkroom.show`); in the time left over it works on the
next one a few steps at a time (`Darkroom.develop`). The camera moves evenly on a slow laptop too;
only what moves inside the scene is renewed less often.

## Mathematical foundations

**Jitter and reconstruction.** Each picture is drawn with the projection shifted by (dx, dy) from the
Halton sequence in bases 2 and 3 over 16 positions (`halton(turn + 1, 2)`, minus 0.5), which covers a
pixel evenly at every prefix length. Clip space is 2 units wide, so the shift enters the projection
matrix as `2·dx / width` (element 8) and `2·dy / height` (element 9). RESOLVE weights the 3×3
low-resolution samples round each full-size pixel by w = e^(−2.29·d²): the full size fills in over a
few pictures (temporal upsampling).

**Exponential moving average.** History H and the new sample C mix as H ← (1 − α)·H + α·C, with
α = `share` = mix(0.035, 0.15, best) + 0.12·clamp(over − 1, 0, 1), where `best` is the weight of the new
sample nearest the pixel's centre. A sample k pictures old weighs α(1 − α)^k: about 1/α samples in
effect (≈ 28 at 0.035, ≈ 7 at 0.15), half-life ln 0.5 / ln(1 − α) ≈ 19.5 and 4.3 pictures (worked out
from the constants, not measured). The mixing happens after `hold` (clamp at 24, c → c / (1 + max c),
luma/chroma axes; `free_` inverts it), so one very bright sample cannot dominate a pixel for many
pictures, which is what made bright points flicker.

**History rejection.** The 3×3 neighbourhood gives a mean μ and deviation σ per axis; history outside
μ ± γσ is pulled towards μ until inside, γ going from 1.7 (still) to 1.1 (moved 16 full-size pixels or
more). When it had to be pulled, α rises by up to 0.12 so stale history fades faster. Motion vectors come
from depth and cameras only, so pieces that move by themselves (falling garnish, layers coming down)
leave see-through copies. `haste`, a smoothstep of the film's progress between two pictures (0.004 to
0.025), therefore takes γ to 0.7 and α to 0.85: a fast film relies on the new picture nearly alone.

**Reprojection and showing.** `toBefore = (P·V)before · ((P·V)now)⁻¹` maps (uv, z) in clip space to
where that point was; z is the nearest depth of the cross (`x == 0 || y == 0`), so an edge moves with
what stands in front. History is read with a 5-tap Catmull-Rom (`was`): bilinear reads would blur a
little more every picture. SHOW asks the inverse question (which point of the finished picture lands
here now?) and solves it by fixed-point iteration, two steps: at ← at + uv − project(at).

**Late-frame ratio.** The Pacer (`pacer.ts`) keeps the shortest gap seen (×1.02, gaps under 4 ms ignored) as
the beat, and over 48 gaps counts L = (gaps longer than 1.6 beats, or than 13.5 ms on a faster screen) / 48.

**Even beats against new pictures.** With G seconds of graphics card for a picture, S to show one and k beats
per picture, a gap is about S + G / k and a picture's period k·S + G: spreading the work makes the camera
more even and the scene older. The eye forgives 40 even pictures a second, not 5 a second behind a camera at
165. So the period is bounded (`LONGEST`, 36 ms on average) and only then evenness counts.

**Why a probe beats guessing.** A late frame has two causes that look the same from `dt` alone: the
film's own work, or something else (layout, another window, garbage collection, heat). A controller that
always slows down ratchets to the slowest pace for causes it cannot fix; the film's first one did, down to a
step a beat on a card that makes a whole picture in 2.5 ms. The Pacer intervenes and watches: after
spreading the work wider it remembers L; if the next window is still late (L > 0.1) and L > 0.7 × the
remembered value, it did not help, so it undoes the step and holds for 30 windows (1440 beats).

**Closer together with back-off.** It tries fewer beats per picture after `patience` windows in a row with
L < 0.03; patience starts at 4 and doubles each time, up to 64. The gap between 0.1 and 0.03 is hysteresis.

**Size last.** Only when nothing is spread any more and the mean period is still above 42 ms is the card
itself too busy (other windows use it too): then pictures are taken in the next of `SIZES` (scene 0.8 and 0.64,
the finished picture 0.85 and 0.7), kept if the period falls by a tenth within 30 pictures, else undone.

## How this project does it

- `apps/web/src/three/darkroom.ts`, class `Darkroom`. `develop()` is a generator with one `yield` per
  step (`STEPS = 8`): CAKE layer (and the shadow map), SET layer, the floor mirror, AIR layer, RESOLVE
  into `kept`, LENS (only when `focusing`, a strong GPU), the glow chain (BRIGHT, DOWN ×4, UP ×4), then
  GRADE into `done[next]`, recording the camera. Two of everything (`taken`, `done`, `cameras`) so the
  picture on screen is never the one being made. `resize()` drops history (`count = 0`, `shown = -1`).
- `apps/web/src/three/pacer.ts`: `Pacer`, plain numbers in and out, tested on made-up devices in
  `pacer.test.ts`. `beats` (1, 2 or 4 per picture), `size` (an index of `SIZES`), `pulse` (mean gap).
- At each beat `Projector.tsx` runs `STEPS / pacer.beats` steps of the current job (all `STEPS` until
  two pictures are finished, so the film is "primed" before it is shown), then always `rig(live, …)` and
  `room.show(live, clock.current)`. `pacer.tick(dt, counts)` runs before that, `pacer.made(seconds)` at every finished picture; it resizes
  only when its `size` differs.
- The leash (`apps/web/src/three/leash.ts`, `keepNear`): reprojection cannot invent what the picture does
  not show, so `room.away(live)` measures how far seven marks about the cake have moved on the screen since
  the picture was taken (in parts of its height). Beyond `LEASH` (0.03) the view stops there and waits for
  the next picture; beyond `RUSH` (0.06) that one is finished in the same beat (all `STEPS`), and those
  beats and the four after them are kept from the Pacer. Without it a page thrown up or down
  smeared the cake and curtain by up to a third of the screen's height (21 December 2026, Intel UHD).
- `begin()` sets the scene for the middle of the time the picture will be seen: `ahead = pacer.pulse *
  pacer.beats * 1.5` (the shortest gap promised too little on a slow card),
  camera at `follow(now, progress.current, ahead)`, then the store's `advance(seconds, false)` runs
  every `useFrame` at that future time while `shown.current` briefly holds the future value.
  Reprojection then covers only the error of the guess.
- It starts with a picture at every beat on a graphics card of its own, and over two beats otherwise.

## Supported technologies

- three.js 0.187 `WebGLRenderer` on WebGL2: `ShaderMaterial` passes in the WebGL1 dialect
  (`texture2D`, `gl_FragColor`), converted by three.js; `HalfFloatType` targets; `DepthTexture` with
  `UnsignedIntType`; `Reflector` from `three/examples/jsm`.
- R3F 9.8 with `frameloop="never"`: there `advance(t)` takes t as the clock's elapsed seconds, and
  `useFrame(() => undefined, 1)` (priority above 0) stops R3F calling `gl.render` by itself.
- WebGPU: not used. `WebGPURenderer` would need every pass rewritten as TSL node materials (GLSL
  strings do not run there). The Pacer, the stepping and the maths carry over; WebGPU's optional
  `timestamp-query` could time GPU work directly instead of inferring it from frame gaps.

## Optimization strategies

- Shrink the cost of a step, not the number of steps: the whole picture is often made in one beat. On built-in
  graphics RESOLVE is the dearest (6.4 of 16 ms); `LEAN` reads five samples there instead of nine (about a
  third less, the same look: PSNR 36 to 40 dB, edges 0.98 to 0.99 against the full one).
- Keep the layer order: CAKE first, so the curtain and floor (SET) fail the depth test behind it.
- Put what is not worth mirroring on AIR; the mirror's camera enables SET only.
- Never buy an even camera with old pictures: beyond 36 ms take them smaller instead.
- Keep shadows manual (`gl.shadowMap.autoUpdate = false`, `needsUpdate = true` once per picture) and
  `gl.debug.checkShaderErrors` off in production: reading driver logs stalls the page.

## Common mistakes

- Drawing to the canvas inside `develop`; only `show` writes to the screen.
- Changing camera or scene between the steps of one picture: `develop` captures one camera (`now`) at
  its start. Time-dependent state goes through `begin()` and `advance`; `useFrame` code that reads
  `shown.current` must expect the future value during `begin()`.
- A hard cut without resetting history: it smears until the history fades. Reset as `resize()` does.
- Bilinear history, averaging raw HDR, or clipping without the motion-aware γ: blur, fireflies, ghosts.
- Slowing down on every late window with no probe (a busy tab sinks the film to a crawl), or speeding
  up with a fixed patience (it oscillates between two paces).
- A new pass without its own `yield`: it joins the previous step and can overrun the beat.

## Validation rules

1. Look: stop at a fixed progress and wait for several history half-lives (about 60 pictures at the
   lowest α) before a screenshot. Take two screenshots of the unchanged build first: SHOW's grain moves
   with time, so their similarity is the noise floor. Compare before and after with `see()` and
   `likeness()` from `apps/api/src/lib/perceptual.ts`; the change must not fall below the floor.
2. Motion: scroll the homepage at an even 900 px/s (the docs/TESTING.md method), record every rAF gap,
   report p50, p95, p99 and the worst, on built-in graphics and a graphics card, first and later visits.
3. Pace: log `pacer.beats`, `pacer.size` and finished pictures a second. Idle, it settles and stays; with a busy tab beside it,
   it probes once, undoes and holds instead of sinking. Scrub fast across the slice coming out and
   look for trails behind moving edges.

## Benchmarks

- docs/TESTING.md, "Smoothness" (no date given): film 52 pictures/s before on Intel UHD, 124–141 on a
  first visit and 160–165 later (165 Hz screen); worst picture 1.6 s → 73 ms (first visit) and 18 ms
  (later). RTX 2060: film 160–165, worst 12 ms on later visits. The 1.6 s was the page waiting for the
  driver to prepare the film's materials.
- docs/TESTING.md, 21 December 2026 (second round): heaviest film picture 244,000 → 171,000 triangles;
  shapes on the graphics card 2.6 → 1.8 MB.
- 21 December 2026, 1900×940 at 165 Hz, an ordinary scroll through the film in 6 s (production build, Edge and
  Chrome without a window, middle of the timer queries of `EXT_disjoint_timer_query_webgl2`). Intel UHD, ms
  per step: cake and shadow 3.0, set 1.2, mirror 0.9, air 1.4, resolve 6.4 (lean about 4.2), glow 1.6, grade
  1.9, showing it 1.5. RTX 2060: 2.4 for all, 1.1 of it the lens.
- New pictures a second, before and after the Pacer: Intel 13 to 17 → 34 to 44; Intel with another program
  using the card 10 to 14 → 25 to 30; RTX 18 to 36 → 132 to 157.

## Example

A pacer for another heavy effect, with the same probe and back-off as the film's `Pacer`.

```ts
/** Finds the richest level (0) at which the screen does not wait; if slowing down did not help, goes back and holds. */
export class Pacer {
  private times: number[] = [];
  private before = 0;
  private hold = 0;
  private calm = 0;
  private patience = 12;

  /** `beat`: seconds between two beats of this screen, refined as shorter gaps are seen. */
  constructor(public level: number, private readonly levels: number, public beat = 1 / 60) {}

  /** Takes the seconds since the last beat; true when the level changes. */
  tick(dt: number): boolean {
    if (dt > 0.004) this.beat = Math.min(this.beat, dt * 1.02);
    this.times.push(dt);
    if (this.times.length < 48) return false;
    const late = this.times.filter((t) => t > this.beat * 1.6).length / this.times.length;
    this.times = [];
    if (this.hold > 0) this.hold--;
    const { before } = this;
    this.before = 0;
    if (late > 0.1) {
      this.calm = 0;
      if (before && late > before * 0.7) {
        // It did not help, so something else keeps the computer busy: back, and leave it.
        this.hold = 30;
        this.level--;
        return true;
      }
      if (this.hold || this.level === this.levels - 1) return false;
      this.before = late;
      this.level++;
      return true;
    }
    this.calm = late < 0.03 ? this.calm + 1 : 0;
    if (this.calm < this.patience || this.level === 0) return false;
    this.calm = 0;
    this.patience *= 2;
    this.level--;
    return true;
  }
}
```
