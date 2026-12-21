---
name: main-thread-script-startup
description: Keeping large script chunks and 3D preparation from blocking the main thread on slow phones: starting libraries in separate tasks with a breath between them (loadFilm in Story.tsx, breath() in prepare.ts), doing small units of work a few milliseconds at a time (littleByLittle), keeping three.js tree-shakeable, and finding long tasks in a Chrome trace. Use when adding a heavy dependency or dynamic import, when INP or the film's start-up pauses get worse, when a page freezes while something loads, or when reviewing content-visibility and deferred loading.
---

# Script start-up off the critical path

Downloading a chunk happens off the main thread; evaluating it does not. Running three.js's module
code, then React Three Fiber's, then the film's, in one go is one long task, and a tap during it waits
for all of it. The store splits that start-up into separate tasks with a picture of the page in between,
and does its 3D preparation in slices of a few milliseconds.

## Mathematical foundations

**Long tasks.** A task over 50 ms is a long task; Total Blocking Time sums max(0, dᵢ − 50). A tap
arriving at a random moment during a task of length d waits d/2 on average and d at worst, which feeds
INP directly. One task of d₁ + d₂ + d₃ blocks for d₁ + d₂ + d₃ − 50; three tasks for Σ max(0, dᵢ − 50),
with input handled between them. Splitting does not shorten any one module's evaluation: three.js
alone was still 85 ms on the slow phone (below), 35 ms of blocking. Only removing code shortens that.

**The breath.** `requestAnimationFrame(() => setTimeout(go))`: the rAF callback runs just before the
next paint, and the timeout queued from it runs after that paint. So exactly one picture of the page is
shown between two chunks of work. A resolved promise (a microtask) would not yield at all; a bare
`setTimeout` might run before the browser paints.

**Time slicing.** `littleByLittle` works until 3 ms have passed, then breathes. Each task is then at
most 3 ms plus one unit of work, at the price of one frame per slice: W ms of work takes about W / 3
frames (300 ms of `gl.compile` calls ≈ 100 frames ≈ 1.7 s at 60 Hz; worked out, not measured). Fine for
work done ahead of need; wrong for work the visitor is waiting for.

## How this project does it

`apps/web/src/components/home/Story.tsx`:

```ts
const Film = dynamic(loadFilm, { ssr: false });

/** Fetches the film and starts its libraries one after another: all at once would hold the page up. */
async function loadFilm() {
  const breath = () => new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go)));
  await import("@/three/warm-three");
  await breath();
  await import("@/three/warm-fiber");
  await breath();
  return import("@/three/Film");
}
```

- `warm-three.ts` is `export { WebGLRenderer } from "three";` (a name, not the whole library, so the
  build can still leave out what no scene uses); `warm-fiber.ts` is `export { createRoot } from
  "@react-three/fiber";`. The same chunks are then already evaluated when Film imports them.
- Story.tsx defines its own `breath` rather than importing the one in `three/prepare.ts`: prepare.ts
  imports three, and a static import would pull three.js into Story's own chunk, which every
  homepage visitor downloads, 3D or not.
- `apps/web/src/three/Canvas.tsx`: a lean `<Canvas>` that `extend()`s only the classes the scenes use,
  instead of R3F's, which registers all of three.js (animation, audio and loaders included).
- `apps/web/src/three/prepare.ts`: `breath()`, `calm()` (two pictures in a row under 26 ms, or 1.5 s),
  `littleByLittle(list, alive, work)` (3 ms slices), `settled()` (polls each program's `isReady()`
  after `calm()`), `studio()` (the light map: its programs are only compiled first, then made), and
  `prepare()`: compile every object (hidden ones too) slice by slice, compile one depth material per
  kind of shadow caster, wait for the driver, then upload shapes and textures by drawing each object
  alone into a 1×1 scissor.
- `Projector.tsx` chains it: `breath` → `resize` → `studio` → `breath` → `room.compile()` → `breath` →
  `prepare`, checking `alive` after each await.
- `Film.tsx`, `Gently`: the scene's children mount inside `startTransition`, so React can yield while
  building them.
- When it starts (`lib/motion.ts`): `useRich3D` waits for `load` and idle time, `useSettled` for `load`
  plus 900 ms; computers fetch the film once the page is settled; phones only when the story is 2.5
  screens away.
- docs/TESTING.md lists the rest: far parts of the page sleep (`content-visibility: auto` in
  `motion.css`, `contain-intrinsic-size: auto 800px`); a card's second picture is fetched only after
  `load` (`data-warm`); the homepage arrives with its first screen and fetches other sections two
  screens ahead; `@velours/shared` is split so zod stays out of the browser.

## Supported technologies

- Next.js 16 `next/dynamic` (`ssr: false`, async loader); React 19 `startTransition`; R3F 9.8 `extend`.
- three.js 0.187 `WebGLRenderer.compile` and `WebGLProgram.isReady()` (what three's own `compileAsync`
  polls), over `KHR_parallel_shader_compile` where offered. Chrome traces and the Long Animation
  Frames API (`long-animation-frame`, Chromium) attribute the time to scripts.
- WebGPU: the same splitting applies; pipelines compile asynchronously (`createRenderPipelineAsync`) and
  `WebGPURenderer` needs `await renderer.init()`, itself a natural breath point.

## Optimization strategies

- Import names, not namespaces, from three where tree shaking matters; register only used classes.
- One library per task, a breath between; check `alive` after every await so leaving cancels the rest.
- Prepare ahead of need, in slices; draw nothing until the driver says programs are ready.
- Defer by intent: device gating first, then distance, then idle time; let far sections sleep.

## Common mistakes

- `import * as THREE` in a module that the first chunk reaches: all of three.js on every page.
- Awaiting imports back to back with no breath: once the chunks are downloaded (prefetched, cached),
  the continuations run as microtasks and the evaluations merge into one long task.
- `await Promise.resolve()` or `queueMicrotask` as a "yield": neither lets the browser paint or handle input.
- Asking the driver for a result (`LINK_STATUS`, `readPixels`) while the GPU is busy: the page waits.
- Time slices with no cancellation: work continues after the visitor has left the page.
- Measuring on a fast desktop only; long tasks show at 4× CPU slowdown, as `npm run measure` uses.

## Validation rules

1. Trace on a 4× slowed CPU (DevTools Performance panel, or Playwright as below) around the moment the
   film loads: no `RunTask` over 50 ms that was not there before; list `EvaluateScript` and
   `FunctionCall` time per script URL to see which chunk costs what.
2. `npm run measure` (production build): INP and LCP on phone and desktop no worse than before; film
   and hero screenshots before and after compared with `likeness()` from `apps/api/src/lib/perceptual.ts`.

```ts
import { chromium } from "@playwright/test";

type Event = { name: string; dur?: number; args?: { data?: { url?: string } } };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "toplevel", "v8.execute"] });
await page.goto(process.env.BASE ?? "http://localhost:3050/en");
for (let i = 0; i < 12; i++) {
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(250);
}
await page.waitForTimeout(4000);
const { traceEvents } = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: Event[] };
const long = traceEvents.filter((e) => e.name === "RunTask" && (e.dur ?? 0) > 50_000).map((e) => Math.round(e.dur! / 1000));
const byUrl = new Map<string, number>();
for (const e of traceEvents)
  if ((e.name === "EvaluateScript" || e.name === "FunctionCall") && e.args?.data?.url) byUrl.set(e.args.data.url, (byUrl.get(e.args.data.url) ?? 0) + (e.dur ?? 0) / 1000);
console.log("long tasks (ms):", long.sort((a, b) => b - a));
console.table([...byUrl].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([url, ms]) => ({ url, ms: Math.round(ms) })));
await browser.close();
```

## Benchmarks

From docs/TESTING.md; the "slow phone" there has a 4× slower CPU, 150 ms round trips and 1.6 Mbit/s.
- 21 December 2026, second round: pauses while the film gets ready 255 → about 130 ms; starting
  three.js alone 115 → 85 ms. That round made the lean canvas and the lighter shapes together; the doc
  does not split the gain between them. three.js 151 → 124 KB compressed; the film's scripts 909 →
  764 KB unpacked.
- 21 December 2026, main table: homepage JavaScript 192 KB, the film following on computers once the
  page is quiet (281 KB, was 316); phone INP on the English homepage 112 ms.
- Undated paragraphs of the same file: desktop homepage 509 → 228 KB of JavaScript once the hero stopped
  loading 3D; the curtain's background compile took LCP waiting from 0.26 s to 0.02 s on the slow phone.

## Example

A staged loader for another 3D feature, and the slicing helper, in the codebase's style.

```ts
/** Gives the browser a turn: the next piece of work waits until a picture of the page has been shown. */
const breath = () => new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go)));

/** Fetches the builder's stage and starts its libraries one after another, each in a task of its own. */
export async function loadBuilderStage() {
  await import("@/three/warm-three");
  await breath();
  await import("@/three/warm-fiber");
  await breath();
  return import("@/three/Stage");
}

/** Does a list of small things, a few thousandths of a second at a time; stops when `alive` turns false. */
export async function littleByLittle<T>(list: Iterable<T>, alive: () => boolean, work: (x: T) => void, budget = 3) {
  let start = performance.now();
  for (const x of list) {
    if (!alive()) return;
    work(x);
    if (performance.now() - start < budget) continue;
    await breath();
    start = performance.now();
  }
}

// const BuilderStage = dynamic(loadBuilderStage, { ssr: false });
```
