#!/usr/bin/env node
/*
 * The graphics lab: measures the store's own live scenes the same way every time, with the adaptive
 * quality at work and with every knob held at its best (?gfx=fixed), and compares how they look.
 *
 *   npm run bench:3d                                  every scene, desktop and phone profiles
 *   npm run bench:3d -- --profiles=desktop,igpu       igpu forces the laptop graphics (dual-GPU machines)
 *   npm run bench:3d -- --scenes=builder,product      some scenes only
 *   BASE=http://localhost:3150 npm run bench:3d       another address (default http://localhost:3050)
 *   npm run bench:3d -- --out=bench-3d.json           where the full results go
 *
 * Needs the store running (npm run dev, or a production build for numbers worth comparing) and
 * Google Chrome. Every number it prints was measured in that run; nothing is estimated.
 *
 * Per scene: frames per second, frame time percentiles, the 1% low, dropped frames, long tasks, draw
 * calls and triangles per picture, bytes sent to the graphics card, the page's script heap, the
 * graphics card's time where the browser has timer queries, the levels the adaptive quality chose,
 * and SSIM, PSNR, edges and colour difference between the fixed and the adaptive picture.
 */
import { writeFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { compareImages, failures, type VisualReport } from "../packages/shared/src/similarity.ts";

const BASE = process.env.BASE ?? "http://localhost:3050";
const arg = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const PROFILES = arg("profiles", "desktop,phone").split(",");
const SCENES = arg("scenes", "film,builder,product,curtain").split(",");
const OUT = arg("out", "bench-3d.json");

interface Profile {
  name: string;
  launch: string[];
  context: Parameters<Browser["newContext"]>[0];
  cpu: number;
}
const PROFILE: Record<string, Profile> = {
  desktop: { name: "desktop", launch: [], context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, cpu: 1 },
  // The laptop graphics of a dual-GPU machine, on a sharp screen: the case adaptive quality is for.
  igpu: { name: "igpu", launch: ["--force_low_power_gpu"], context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, cpu: 1 },
  phone: { name: "phone", launch: [], context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true }, cpu: 4 },
};

interface Scene {
  name: string;
  path: string;
  canvas: string;
  /** Gets the scene drawing and returns once it is ready to be measured. */
  ready: (page: Page) => Promise<void>;
  /** What a visitor does while it is measured. */
  act: (page: Page) => Promise<void>;
  /**
   * A still moment to photograph for the comparison, before the visitor's action (the same camera in
   * every run), or null for a scene that never holds still.
   */
  still: ((page: Page) => Promise<void>) | null;
  /** Back to where the action starts, after the still. */
  reset?: (page: Page) => Promise<void>;
  /** Quality knobs to photograph level by level (the adaptive stages). */
  knobs?: Record<string, number>;
}

const drag = async (page: Page, selector: string, ms: number) => {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) return;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const start = Date.now();
  for (let i = 0; Date.now() - start < ms; i++) {
    const a = (i / 40) * Math.PI * 2;
    await page.mouse.move(cx + Math.cos(a) * box.width * 0.25, cy + Math.sin(a) * box.height * 0.08, { steps: 1 });
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
};

const SCENE: Record<string, Scene> = {
  film: {
    name: "film",
    path: "/en",
    canvas: ".story canvas",
    ready: async (page) => {
      await page.evaluate(async () => {
        const story = document.querySelector(".story")!;
        for (let i = 0; i < 80 && story.getBoundingClientRect().top > innerHeight * 2.4; i++) {
          scrollBy(0, innerHeight * 0.6);
          await new Promise((r) => setTimeout(r, 120));
        }
      });
      await page.waitForFunction(() => (document.querySelector(".story-sticky") as HTMLElement | null)?.dataset.live === "true", null, { timeout: 60_000 });
      await page.evaluate(() => document.querySelector(".story")!.scrollIntoView());
      await page.waitForTimeout(800);
    },
    act: async (page) => {
      await page.evaluate(async () => {
        const story = document.querySelector(".story") as HTMLElement;
        const end = story.offsetTop + story.offsetHeight - innerHeight;
        while (scrollY < end - 5) {
          scrollBy(0, 30);
          await new Promise((r) => requestAnimationFrame(r));
        }
      });
    },
    still: async (page) => {
      await page.evaluate(() => {
        const s = document.querySelector(".story") as HTMLElement;
        scrollTo(0, s.offsetTop + (s.offsetHeight - innerHeight) * 0.6);
      });
      await page.waitForTimeout(3500);
    },
    reset: async (page) => {
      await page.evaluate(() => document.querySelector(".story")!.scrollIntoView());
      await page.waitForTimeout(800);
    },
  },
  builder: {
    name: "builder",
    path: "/en/build",
    canvas: ".builder-stage canvas",
    ready: async (page) => {
      await page.locator(".builder-stage canvas").first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(2500);
    },
    act: (page) => drag(page, ".builder-stage canvas", 5000),
    still: async (page) => {
      await page.waitForTimeout(1500);
    },
    knobs: { resolution: 3, contact: 2, shadows: 2 },
  },
  product: {
    name: "product",
    path: "/en/p/noir-velours",
    canvas: ".gallery-stage canvas",
    ready: async (page) => {
      await page.locator(".gallery-thumb").last().click();
      await page.locator(".gallery-stage canvas").first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(2500);
    },
    act: (page) => drag(page, ".gallery-stage canvas", 5000),
    still: async (page) => {
      await page.waitForTimeout(1500);
    },
    knobs: { resolution: 3, contact: 2, shadows: 2 },
  },
  curtain: {
    name: "curtain",
    path: "/en",
    canvas: ".th-live",
    ready: async (page) => {
      await page.waitForTimeout(300);
    },
    act: async (page) => {
      // The curtain opens; then scrolling a little back and forth stirs it.
      await page.waitForTimeout(3000);
      for (let i = 0; i < 6; i++) {
        await page.mouse.wheel(0, i % 2 ? -260 : 260);
        await page.waitForTimeout(300);
      }
    },
    still: null,
  },
};

/** Counts, per canvas, draw calls, triangles and bytes sent to the card; per page, frame intervals and long tasks. */
function instrument() {
  type Stats = { calls: number; tris: number; frames: { calls: number; tris: number }[]; bytes: number; first: number };
  const w = window as unknown as { __lab: { intervals: number[]; recording: boolean; long: { t: number; d: number }[] }; __canvasStats: (c: Element) => Stats | undefined };
  const lab = (w.__lab = { intervals: [] as number[], recording: false, long: [] as { t: number; d: number }[] });
  const stats = new WeakMap<object, Stats>();
  const live = new Set<Stats>();
  let last = 0;
  const tick = (now: number) => {
    if (lab.recording && last) lab.intervals.push(now - last);
    last = now;
    for (const s of live) {
      if (s.calls) s.frames.push({ calls: s.calls, tris: s.tris });
      s.calls = 0;
      s.tris = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const of = (gl: { canvas: object }) => {
    let s = stats.get(gl.canvas);
    if (!s) {
      s = { calls: 0, tris: 0, frames: [], bytes: 0, first: 0 };
      stats.set(gl.canvas, s);
      live.add(s);
    }
    return s;
  };
  w.__canvasStats = (c: Element) => stats.get(c);
  const tri = (mode: number, count: number) => (mode === 4 ? count / 3 : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0);
  for (const P of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype] as unknown as Record<string, (...a: unknown[]) => unknown>[]) {
    const wrap = (name: string, f: (s: Stats, a: unknown[]) => void) => {
      const o = P[name];
      if (!o) return;
      P[name] = function (this: { canvas: object }, ...a: unknown[]) {
        const s = of(this);
        if (!s.first) s.first = performance.now();
        f(s, a);
        return o.apply(this, a);
      };
    };
    wrap("drawElements", (s, a) => ((s.calls += 1), (s.tris += tri(a[0] as number, a[1] as number))));
    wrap("drawArrays", (s, a) => ((s.calls += 1), (s.tris += tri(a[0] as number, a[2] as number))));
    wrap("drawElementsInstanced", (s, a) => ((s.calls += 1), (s.tris += tri(a[0] as number, a[1] as number) * (a[4] as number))));
    wrap("drawArraysInstanced", (s, a) => ((s.calls += 1), (s.tris += tri(a[0] as number, a[2] as number) * (a[3] as number))));
    wrap("bufferData", (s, a) => (s.bytes += typeof a[1] === "number" ? a[1] : ((a[1] as ArrayBufferView | null)?.byteLength ?? 0)));
    wrap("texImage2D", (s, a) => {
      const pixels = a.length >= 9 ? (a[8] as ArrayBufferView | null) : null;
      if (pixels?.byteLength) s.bytes += pixels.byteLength;
      else if (typeof a[3] === "number" && typeof a[4] === "number") s.bytes += (a[3] as number) * (a[4] as number) * 4;
      else {
        const src = a[a.length - 1] as { width?: number; height?: number } | null;
        if (src?.width && src.height) s.bytes += src.width * src.height * 4;
      }
    });
    wrap("texStorage2D", (s, a) => (s.bytes += (a[3] as number) * (a[4] as number) * 4 * Math.max(1, a[1] as number)));
  }
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) lab.long.push({ t: e.startTime, d: e.duration });
  }).observe({ type: "longtask", buffered: true });
}

interface Run {
  profile: string;
  scene: string;
  mode: "fixed" | "adaptive";
  gpu: string | null;
  refreshHz: number;
  frames: number;
  fps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  onePercentLowFps: number;
  droppedFrames: number;
  longTasks: { count: number; totalMs: number };
  drawCalls: { median: number; max: number };
  triangles: { median: number; max: number };
  gpuUploadMB: number;
  heapMB: number | null;
  firstDrawMs: number | null;
  scriptKB: number;
  adaptive: { levels: Record<string, number>; bottleneck: string | null; gpuP75Ms: number | null; cpuP75Ms: number | null; gpuTimer: boolean; changes: number } | null;
  shot: Buffer | null;
}

const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]!;
};
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

async function measure(browser: Browser, profile: Profile, scene: Scene, mode: "fixed" | "adaptive"): Promise<Run> {
  const ctx = await browser.newContext(profile.context);
  // tsx keeps function names with a helper (__name) that the page does not have: give it one.
  await ctx.addInitScript({ content: "globalThis.__name = globalThis.__name || ((f) => f);" });
  await ctx.addInitScript(instrument);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  if (profile.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  const url = `${BASE}${scene.path}${mode === "fixed" ? "?gfx=fixed" : ""}`;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: "load" });
  await scene.ready(page);
  let shot: Buffer | null = null;
  if (scene.still) {
    await scene.still(page);
    shot = await page.locator(scene.canvas).first().screenshot().catch(() => null);
    await scene.reset?.(page);
  }
  const actStart = await page.evaluate(() => {
    const lab = (window as unknown as { __lab: { intervals: number[]; recording: boolean } }).__lab;
    lab.intervals = [];
    lab.recording = true;
    return performance.now();
  });
  await scene.act(page);
  const data = await page.evaluate(
    ({ selector, since }) => {
      const w = window as unknown as {
        __lab: { intervals: number[]; recording: boolean; long: { t: number; d: number }[] };
        __canvasStats: (c: Element) => { frames: { calls: number; tris: number }[]; bytes: number; first: number } | undefined;
        __graphics?: Record<string, { device: { gpu: string }; gpuTimer: boolean; levels: Record<string, number>; reports: { bottleneck: string; gpuP75Ms: number | null; cpuP75Ms: number }[]; controller: { history: unknown[] } }>;
      };
      w.__lab.recording = false;
      const canvas = document.querySelector(selector);
      const st = canvas ? w.__canvasStats(canvas) : undefined;
      const long = w.__lab.long.filter((l) => l.t >= since);
      const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      const scripts = performance.getEntriesByType("resource").filter((e) => (e as PerformanceResourceTiming).initiatorType === "script");
      const g = w.__graphics ? Object.values(w.__graphics)[0] : undefined;
      let gpu: string | null = g?.device.gpu ?? null;
      if (!gpu) {
        const c = document.createElement("canvas").getContext("webgl2");
        const info = c?.getExtension("WEBGL_debug_renderer_info");
        gpu = c && info ? String(c.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
      }
      return {
        intervals: w.__lab.intervals,
        frames: st?.frames ?? [],
        bytes: st?.bytes ?? 0,
        first: st?.first ?? null,
        long: { count: long.length, totalMs: long.reduce((s, l) => s + l.d, 0) },
        heap: mem ? mem.usedJSHeapSize : null,
        scriptBytes: scripts.reduce((s, e) => s + ((e as PerformanceResourceTiming).transferSize || 0), 0),
        gpu,
        graphics: g ? { levels: g.levels, last: g.reports.at(-1) ?? null, gpuTimer: g.gpuTimer, changes: g.controller.history.length } : null,
      };
    },
    { selector: scene.canvas, since: actStart },
  );
  await ctx.close();
  const iv = data.intervals.filter((x) => x > 0 && x < 1000);
  const refresh = pct(iv, 0.1) || 16.7;
  const calls = data.frames.map((f) => f.calls);
  const tris = data.frames.map((f) => f.tris);
  const worst = [...iv].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(iv.length / 100)));
  void t0;
  return {
    profile: profile.name,
    scene: scene.name,
    mode,
    gpu: data.gpu,
    refreshHz: round(1000 / refresh, 0),
    frames: iv.length,
    fps: round(iv.length / (iv.reduce((s, x) => s + x, 0) / 1000 || 1)),
    p50Ms: round(pct(iv, 0.5)),
    p95Ms: round(pct(iv, 0.95)),
    p99Ms: round(pct(iv, 0.99)),
    onePercentLowFps: round(1000 / (worst.reduce((s, x) => s + x, 0) / worst.length || 1)),
    droppedFrames: iv.filter((x) => x > refresh * 1.5).length,
    longTasks: { count: data.long.count, totalMs: round(data.long.totalMs, 0) },
    drawCalls: { median: pct(calls, 0.5), max: Math.max(0, ...calls) },
    triangles: { median: pct(tris, 0.5), max: Math.max(0, ...tris) },
    gpuUploadMB: round(data.bytes / 1048576, 2),
    heapMB: data.heap === null ? null : round(data.heap / 1048576, 1),
    firstDrawMs: data.first === null ? null : round(data.first, 0),
    scriptKB: round(data.scriptBytes / 1024, 0),
    adaptive: data.graphics
      ? { levels: data.graphics.levels, bottleneck: data.graphics.last?.bottleneck ?? null, gpuP75Ms: data.graphics.last?.gpuP75Ms ?? null, cpuP75Ms: data.graphics.last?.cpuP75Ms ?? null, gpuTimer: data.graphics.gpuTimer, changes: data.graphics.changes }
      : null,
    shot,
  };
}

/** A still of the scene with its knobs held as `gfx` says, and the levels it really applied. */
async function stillAt(browser: Browser, profile: Profile, scene: Scene, gfx: string): Promise<{ shot: Buffer | null; levels: Record<string, number> | null }> {
  const ctx = await browser.newContext(profile.context);
  await ctx.addInitScript({ content: "globalThis.__name = globalThis.__name || ((f) => f);" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${scene.path}?gfx=${gfx}`, { waitUntil: "load" });
  await scene.ready(page);
  await scene.still!(page);
  const shot = await page.locator(scene.canvas).first().screenshot().catch(() => null);
  const levels = await page.evaluate(() => {
    const g = (window as unknown as { __graphics?: Record<string, { levels: Record<string, number> }> }).__graphics;
    return g ? (Object.values(g)[0]?.levels ?? null) : null;
  });
  await ctx.close();
  return { shot, levels };
}

/** What each lower level of each knob costs the eye, against every knob at its best, same camera. */
async function knobCosts(browser: Browser, profile: Profile, scene: Scene) {
  const out: { knob: string; level: number; visual: VisualReport & { failures: string[] } }[] = [];
  const base = await stillAt(browser, profile, scene, "fixed");
  if (!base.shot) return out;
  const a = await decode(base.shot);
  for (const [knob, count] of Object.entries(scene.knobs ?? {}))
    for (let level = 1; level < count; level++) {
      const s = await stillAt(browser, profile, scene, `${knob}=${level}`);
      if (!s.shot || s.levels?.[knob] !== level) continue; // this screen has no such level
      const b = await decode(s.shot);
      if (a.width !== b.width || a.height !== b.height) continue;
      const r = compareImages(a, b);
      out.push({ knob, level, visual: { ...r, failures: failures(r) } });
      console.log(`  knob ${knob}=${level}: SSIM ${r.ssim.mean.toFixed(4)} (worst ${r.ssim.worst.toFixed(3)}) edges ${r.edges.toFixed(3)} ΔE ${r.colour.mean.toFixed(2)}${failures(r).length ? "  beyond the thresholds" : "  within the thresholds"}`);
    }
  return out;
}

async function decode(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}

const results: (Omit<Run, "shot"> & { visual?: (VisualReport & { failures: string[] }) | null })[] = [];
const costs: { profile: string; scene: string; knob: string; level: number; visual: VisualReport & { failures: string[] } }[] = [];
for (const p of PROFILES) {
  const profile = PROFILE[p];
  if (!profile) throw new Error(`unknown profile ${p}`);
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist", ...profile.launch] });
  try {
    for (const s of SCENES) {
      const scene = SCENE[s];
      if (!scene) throw new Error(`unknown scene ${s}`);
      if (scene.name === "curtain" && profile.context?.isMobile) continue;
      const fixed = await measure(browser, profile, scene, "fixed");
      const adaptive = await measure(browser, profile, scene, "adaptive");
      let visual: (VisualReport & { failures: string[] }) | null = null;
      if (fixed.shot && adaptive.shot) {
        const [a, b] = await Promise.all([decode(fixed.shot), decode(adaptive.shot)]);
        if (a.width === b.width && a.height === b.height) {
          const r = compareImages(a, b);
          visual = { ...r, failures: failures(r) };
        }
      }
      for (const run of [fixed, adaptive]) {
        const { shot: _shot, ...rest } = run;
        void _shot;
        results.push({ ...rest, visual: run.mode === "adaptive" ? visual : undefined });
      }
      const v = visual ? `SSIM ${visual.ssim.mean.toFixed(4)} PSNR ${Number.isFinite(visual.psnr) ? visual.psnr.toFixed(1) : "∞"} edges ${visual.edges.toFixed(3)} ΔE ${visual.colour.mean.toFixed(2)}${visual.failures.length ? "  FAILS: " + visual.failures.join(", ") : ""}` : "no still picture";
      console.log(`\n${profile.name} / ${scene.name}   (${fixed.gpu ?? "?"})`);
      for (const r of [fixed, adaptive])
        console.log(
          `  ${r.mode.padEnd(8)} ${String(r.fps).padStart(5)} fps  p50 ${r.p50Ms} p95 ${r.p95Ms} p99 ${r.p99Ms} ms  1% low ${r.onePercentLowFps}  dropped ${r.droppedFrames}/${r.frames}  long ${r.longTasks.count} (${r.longTasks.totalMs} ms)  calls ${r.drawCalls.median}/${r.drawCalls.max}  tris ${r.triangles.median}/${r.triangles.max}  upload ${r.gpuUploadMB} MB  heap ${r.heapMB} MB${r.adaptive ? `  levels ${JSON.stringify(r.adaptive.levels)} ${r.adaptive.bottleneck ?? ""} gpu ${r.adaptive.gpuP75Ms === null ? "n/a" : round(r.adaptive.gpuP75Ms, 2) + " ms"}` : ""}`,
        );
      console.log(`  looks: ${v}`);
      if (scene.knobs) for (const c of await knobCosts(browser, profile, scene)) costs.push({ profile: profile.name, scene: scene.name, ...c });
    }
  } finally {
    await browser.close();
  }
}
writeFileSync(OUT, JSON.stringify({ base: BASE, at: new Date().toISOString(), results, knobCosts: costs }, null, 2));
console.log(`\nfull results: ${OUT}`);
