import { Ema, median, onePercentLow, RollingWindow } from "./stats";

/*
 * The frame budget: how long a picture may take at the frame rate the screen can show, and, when
 * pictures come late, why. A late picture has one of three causes, and each needs a different cure:
 *
 * - the graphics card (too many pixels to shade, too many triangles, too many passes): draw fewer
 *   pixels or less detail;
 * - the scene's own script on the processor (animation, physics, preparing the draw calls): do less
 *   of that work per picture;
 * - the rest of the page (layout, other scripts, the browser's compositing): nothing the scene draws
 *   will help, so it must not lose quality for it.
 *
 * The card's time comes from timer queries where the browser offers them (gpu-timer.ts); the script's
 * time is measured around the scene's work. Without timer queries the cause is "unknown", and the
 * quality controller finds out by trying (quality.ts).
 */

export interface FrameTarget {
  fps: number;
  /** Milliseconds a picture may take. */
  ms: number;
}

/** The frame rates the engine aims for, fastest first. */
export const FRAME_TARGETS: readonly FrameTarget[] = [
  { fps: 120, ms: 1000 / 120 },
  { fps: 90, ms: 1000 / 90 },
  { fps: 60, ms: 1000 / 60 },
  { fps: 30, ms: 1000 / 30 },
];

/** The fastest target this screen can show, from its refresh interval in milliseconds. */
export function targetFor(refreshMs: number): FrameTarget {
  for (const t of FRAME_TARGETS) if (t.ms >= refreshMs * 0.95) return t;
  return FRAME_TARGETS[FRAME_TARGETS.length - 1]!;
}

export type Bottleneck = "none" | "gpu" | "cpu" | "browser" | "unknown";

/** One picture: the time since the previous one, and where measured, the script's and the card's share. */
export interface FrameSample {
  intervalMs: number;
  /** The scene's own script time for this picture. */
  cpuMs?: number;
  /** The graphics card's time for this picture, when timer queries are available. */
  gpuMs?: number | null;
}

export interface BudgetReport {
  target: FrameTarget;
  /** The screen's refresh interval. */
  refreshMs: number;
  frames: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  /** Share of pictures that missed their slot (see `lateLimit`). */
  lateShare: number;
  droppedFrames: number;
  onePercentLowFps: number;
  cpuP75Ms: number;
  gpuP75Ms: number | null;
  bottleneck: Bottleneck;
  /**
   * Spare time as a share of the budget (0 to 1), from the slower of script and card. Null when the
   * card's time is unknown and the pictures are on time: then only trying more tells.
   */
  headroom: number | null;
  /** Smoothed picture time over the reports so far. */
  smoothedMs: number;
}

export interface FrameBudgetOptions {
  /** Pictures per report. */
  windowFrames?: number;
  /** Fixed target; otherwise found from the screen's refresh interval in the first pictures. */
  target?: FrameTarget;
  /** Pictures used to find the refresh interval. */
  calibrationFrames?: number;
}

export class FrameBudget {
  target: FrameTarget | null;
  private readonly windowFrames: number;
  private readonly calibrationFrames: number;
  private readonly calibration: number[] = [];
  private readonly intervals: RollingWindow;
  private readonly cpu: RollingWindow;
  private readonly gpu: RollingWindow;
  private readonly smoothed = new Ema(4);
  private refreshMs = 0;
  private count = 0;

  constructor(options: FrameBudgetOptions = {}) {
    this.windowFrames = options.windowFrames ?? 60;
    this.calibrationFrames = options.calibrationFrames ?? 24;
    this.target = options.target ?? null;
    this.intervals = new RollingWindow(this.windowFrames);
    this.cpu = new RollingWindow(this.windowFrames);
    this.gpu = new RollingWindow(this.windowFrames);
  }

  /** Takes one picture; every `windowFrames` pictures returns a report. */
  record(sample: FrameSample): BudgetReport | null {
    if (!this.target) {
      if (sample.intervalMs > 2 && sample.intervalMs < 100) this.calibration.push(sample.intervalMs);
      if (this.calibration.length < this.calibrationFrames) return null;
      this.refreshMs = median(this.calibration);
      this.target = targetFor(this.refreshMs);
      return null;
    }
    // A gap of many slots is the scene resting (drawn only on demand), not a slow picture.
    if (sample.intervalMs > this.target.ms * 6) return null;
    this.intervals.push(sample.intervalMs);
    this.cpu.push(sample.cpuMs ?? 0);
    if (sample.gpuMs != null) this.gpu.push(sample.gpuMs);
    if (++this.count < this.windowFrames) return null;
    this.count = 0;
    const report = this.report();
    this.intervals.clear();
    this.cpu.clear();
    this.gpu.clear();
    return report;
  }

  private report(): BudgetReport {
    const target = this.target!;
    const budget = target.ms;
    const refresh = this.refreshMs || budget;
    const limit = lateLimit(budget, refresh);
    const lateShare = this.intervals.shareAbove(limit);
    const p95 = this.intervals.percentile(0.95);
    const cpuP75 = this.cpu.percentile(0.75);
    const gpuP75 = this.gpu.size >= this.windowFrames / 3 ? this.gpu.percentile(0.75) : null;
    return {
      target,
      refreshMs: refresh,
      frames: this.intervals.size,
      meanMs: this.intervals.mean(),
      p50Ms: this.intervals.percentile(0.5),
      p95Ms: p95,
      p99Ms: this.intervals.percentile(0.99),
      lateShare,
      droppedFrames: Math.round(lateShare * this.intervals.size),
      onePercentLowFps: onePercentLow(this.intervals.values()),
      cpuP75Ms: cpuP75,
      gpuP75Ms: gpuP75,
      bottleneck: classify(budget, lateShare, p95, cpuP75, gpuP75, limit),
      headroom: headroomOf(budget, lateShare, cpuP75, gpuP75),
      smoothedMs: this.smoothed.push(this.intervals.mean()),
    };
  }
}

/**
 * The interval above which a picture missed its slot. Intervals come in whole refreshes of the
 * screen, so the limit sits half a refresh beyond the longer of budget and refresh: on a 60 Hz screen
 * aiming at 60, 25 ms (a picture shown a refresh late takes 33 ms); on a 165 Hz screen aiming at 120,
 * 11.4 ms (a picture that missed one refresh takes 12.1 ms).
 */
export function lateLimit(budget: number, refreshMs: number): number {
  return Math.max(budget, refreshMs) + refreshMs * 0.5;
}

/** Why pictures are late, from the late share, the slowest pictures and the script's and card's times. */
export function classify(budget: number, lateShare: number, p95: number, cpuP75: number, gpuP75: number | null, limit = budget * 1.5): Bottleneck {
  const over = lateShare > 0.1 || p95 > limit;
  if (!over) return "none";
  if (gpuP75 !== null && gpuP75 > budget * 0.75) return "gpu";
  if (cpuP75 > budget * 0.6) return "cpu";
  if (gpuP75 === null) return "unknown";
  return "browser";
}

function headroomOf(budget: number, lateShare: number, cpuP75: number, gpuP75: number | null): number | null {
  if (lateShare > 0.02) return 0;
  if (gpuP75 === null) return null;
  return Math.max(0, 1 - Math.max(cpuP75, gpuP75) / budget);
}
