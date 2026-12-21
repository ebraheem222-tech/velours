import type { BudgetReport } from "./budget";

/*
 * Adaptive quality: turns a scene's knobs (render size, shadows, detail…) down when pictures come
 * late and up again when there is time to spare, without visible pumping.
 *
 * - It acts on the cause the frame budget found (budget.ts). Shading-bound pictures lose pixels,
 *   not geometry; script-bound pictures lose script work, not pixels; pictures late because of the
 *   rest of the page cost the scene nothing.
 * - When the cause is unknown (no timer queries), or the card is busy but it is not known with what,
 *   it tries the step that shows least and watches: if the next pictures are not clearly better, the
 *   step is undone and that knob left alone for a while. What it learns steers the next step.
 * - Down only after two late reports in a row; one slow second is not a slow device.
 * - One step at a time, then it waits for the result, and judges it on the average of three reports
 *   against the average of those before. The card's time swings with what is on screen (a cake turned
 *   towards the camera fills more pixels), so the improvement asked for grows with how much the
 *   numbers were already swinging: chance cannot pass for an effect.
 * - Going up needs a run of calm reports, and each step up that has to be taken back doubles the wait
 *   before the next try on that knob, so the quality settles instead of swinging.
 * - Every change is kept in a history, so a session can be read back and every step undone.
 */

/** What turning a knob down relieves: shading pixels, processing geometry and passes, or the script. */
export type Relief = "fragment" | "vertex" | "cpu";

export interface Knob {
  name: string;
  /** Number of levels; 0 looks best. */
  levels: number;
  relieves: readonly Relief[];
  /** How much one step down shows, compared with the scene's other knobs: lower is stepped first. */
  visibility: number;
  /**
   * A knob that changes the look a lot (cast shadows, say) is only turned down when the scene runs
   * below this many pictures per second, not to chase a faster screen's rate.
   */
  onlyBelowFps?: number;
  /** The first level that `onlyBelowFps` guards (default 1: every step down). */
  guardedFrom?: number;
}

export type Levels = Readonly<Record<string, number>>;

export interface Change {
  /** Report number. */
  at: number;
  knob: string;
  from: number;
  to: number;
  why: string;
  /** For a trial: whether it was kept after judging it (undefined while it is being judged). */
  kept?: boolean;
}

export interface ControllerOptions {
  /** Reports to wait after a change before judging it. */
  settle?: number;
  /** Calm reports before trying a better level. */
  patience?: number;
  /** Spare share of the budget needed to try a better level (when the card's time is known). */
  spare?: number;
  /** "It helped" when the late share falls to this part of what it was. */
  helped?: number;
  /** Reports a knob that did not help is left alone (doubling with each failure). */
  hold?: number;
  /** Late reports in a row before a step down. */
  downAfter?: number;
  /** Reports a change is judged on, after settling. */
  judgeOver?: number;
  initial?: Partial<Record<string, number>>;
  onChange?: (levels: Levels, change: Change) => void;
}

/** What the reports before a change looked like: averages, and how much the card's time swung. */
interface Baseline {
  gpu: number | null;
  /** (largest − smallest) / average of the card's time. */
  spread: number;
  late: number;
  p95: number;
}

interface Trial {
  change: Change;
  before: BudgetReport;
  baseline: Baseline;
  direction: "down" | "up";
  after: BudgetReport[];
}

const isOver = (r: BudgetReport) => r.bottleneck === "gpu" || r.bottleneck === "cpu" || r.bottleneck === "unknown";
const average = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

function baselineOf(reports: readonly BudgetReport[]): Baseline {
  const gpus = reports.map((r) => r.gpuP75Ms).filter((g): g is number => g !== null);
  const gpu = gpus.length === reports.length && gpus.length > 0 ? average(gpus) : null;
  return {
    gpu,
    spread: gpu && gpus.length > 1 ? (Math.max(...gpus) - Math.min(...gpus)) / gpu : 0,
    late: average(reports.map((r) => r.lateShare)),
    p95: average(reports.map((r) => r.p95Ms)),
  };
}

export interface ControllerDiagnostics {
  levels: Levels;
  judging: Change | null;
  held: string[];
  /** What busies the card, once learnt by trying. */
  gpuKind: "fragment" | "vertex" | null;
  /** Whether an unknown cause turned out to be the card. */
  unknownIsGpu: boolean | null;
  history: readonly Change[];
}

export class AdaptiveQualityController {
  private readonly knobs: readonly Knob[];
  private readonly levels: Record<string, number> = {};
  private readonly settle: number;
  private readonly patience: number;
  private readonly spare: number;
  private readonly helped: number;
  private readonly holdFor: number;
  private readonly downAfter: number;
  private readonly judgeOver: number;
  private readonly recent: BudgetReport[] = [];
  private overStreak = 0;
  private readonly onChange?: (levels: Levels, change: Change) => void;
  private readonly holds = new Map<string, number>();
  private readonly backoff = new Map<string, number>();
  private readonly failed = new Map<string, number>();
  private readonly history: Change[] = [];
  private trial: Trial | null = null;
  private waiting = 0;
  private calm = 0;
  private at = 0;
  private gpuKind: "fragment" | "vertex" | null = null;
  private unknownIsGpu: boolean | null = null;

  constructor(knobs: readonly Knob[], options: ControllerOptions = {}) {
    this.knobs = knobs;
    this.settle = options.settle ?? 1;
    this.patience = options.patience ?? 5;
    this.spare = options.spare ?? 0.35;
    this.helped = options.helped ?? 0.7;
    this.holdFor = options.hold ?? 20;
    this.downAfter = options.downAfter ?? 2;
    this.judgeOver = options.judgeOver ?? 3;
    this.onChange = options.onChange;
    for (const k of knobs) this.levels[k.name] = clamp(Math.round(options.initial?.[k.name] ?? 0), 0, k.levels - 1);
  }

  get current(): Levels {
    return { ...this.levels };
  }

  /** Takes one budget report; returns the change made, if any. */
  update(report: BudgetReport): Change | null {
    this.at++;
    if (this.waiting > 0) {
      this.waiting--;
      return null;
    }
    if (this.trial) {
      this.trial.after.push(report);
      if (this.trial.after.length < this.judgeOver) return null;
      const undone = this.judge();
      // A new level: what came before it no longer describes the scene.
      this.recent.length = 0;
      this.overStreak = 0;
      if (undone) return undone;
    }
    this.recent.push(report);
    if (this.recent.length > 4) this.recent.shift();
    if (isOver(report)) {
      this.calm = 0;
      if (++this.overStreak < this.downAfter) return null;
      const knob = this.pickDown(report);
      if (!knob) return null;
      this.overStreak = 0;
      return this.step(knob, +1, `late ${pct(report.lateShare)} (${report.bottleneck})`, report);
    }
    this.overStreak = 0;
    if (report.bottleneck !== "none") {
      // Late because of the rest of the page: the scene keeps its quality.
      this.calm = 0;
      return null;
    }
    const spare = report.headroom === null ? report.lateShare === 0 : report.headroom >= this.spare;
    this.calm = spare ? this.calm + 1 : 0;
    const knob = this.pickUp();
    if (!knob || this.calm < this.patience * (this.backoff.get(knob.name) ?? 1)) return null;
    this.calm = 0;
    return this.step(knob, -1, report.headroom === null ? "every picture on time" : `${pct(report.headroom)} of the budget spare`, report);
  }

  diagnostics(): ControllerDiagnostics {
    return {
      levels: this.current,
      judging: this.trial?.change ?? null,
      held: [...this.holds.entries()].filter(([, until]) => until > this.at).map(([k]) => k),
      gpuKind: this.gpuKind,
      unknownIsGpu: this.unknownIsGpu,
      history: this.history,
    };
  }

  /** Judges the last change on the reports since; returns the undoing change if it is taken back. */
  private judge(): Change | null {
    const { change, before, baseline, direction, after } = this.trial!;
    this.trial = null;
    const report = after[after.length - 1]!;
    const knob = this.knobs.find((k) => k.name === change.knob)!;
    if (direction === "down") {
      // With the card's own time: did it get faster by a tenth, or by half its earlier swing if that is
      // more? Without it, the late share and the slowest pictures have to tell.
      const gpus = after.map((r) => r.gpuP75Ms).filter((g): g is number => g !== null);
      const timed = before.bottleneck === "gpu" && baseline.gpu !== null && gpus.length === after.length;
      const better = timed
        ? average(gpus) <= baseline.gpu! * (1 - Math.max(0.1, baseline.spread / 2))
        : average(after.map((r) => r.lateShare)) <= baseline.late * this.helped || average(after.map((r) => r.p95Ms)) <= baseline.p95 * 0.85;
      change.kept = better;
      if (better) {
        if (before.bottleneck === "unknown") this.unknownIsGpu = !knob.relieves.includes("cpu");
        if ((before.bottleneck === "gpu" || before.bottleneck === "unknown") && this.gpuKind === null) {
          if (knob.relieves.length === 1 && knob.relieves[0] === "fragment") this.gpuKind = "fragment";
          if (knob.relieves.length === 1 && knob.relieves[0] === "vertex") this.gpuKind = "vertex";
        }
        return null;
      }
      // It did not help: undo, and leave this knob for a while.
      // Each failure doubles the wait before the next try; after three it is not tried again this visit,
      // so a step that cannot help does not come back as a hitch every few seconds.
      const fails = (this.failed.get(knob.name) ?? 0) + 1;
      this.failed.set(knob.name, fails);
      this.holds.set(knob.name, fails >= 3 ? Infinity : this.at + this.holdFor * 2 ** (fails - 1));
      if (before.bottleneck === "gpu" && knob.relieves.length === 1 && knob.relieves[0] === "fragment") this.gpuKind = "vertex";
      if (before.bottleneck === "unknown" && !knob.relieves.includes("cpu") && this.unknownIsGpu === null) this.unknownIsGpu = false;
      return this.step(knob, -1, "did not help", report, false);
    }
    const worse = after.filter(isOver).length * 2 > after.length && average(after.map((r) => r.lateShare)) > Math.max(0.05, baseline.late * 1.5);
    change.kept = !worse;
    if (!worse) return null;
    // Too much for this device: back, and wait twice as long before trying this knob again.
    this.backoff.set(knob.name, Math.min(64, (this.backoff.get(knob.name) ?? 1) * 2));
    return this.step(knob, +1, "too much", report, false);
  }

  private pickDown(report: BudgetReport): Knob | null {
    const wanted = this.reliefsFor(report.bottleneck);
    const fps = 1000 / Math.max(1, report.meanMs);
    const guarded = (k: Knob) => k.onlyBelowFps !== undefined && this.levels[k.name]! + 1 >= (k.guardedFrom ?? 1) && fps >= k.onlyBelowFps;
    const options = this.knobs.filter((k) => this.levels[k.name]! < k.levels - 1 && (this.holds.get(k.name) ?? 0) <= this.at && !guarded(k));
    let best: Knob | null = null;
    let bestRank = Infinity;
    for (const k of options) {
      const rank = Math.min(...k.relieves.map((r) => wanted.indexOf(r)).filter((i) => i >= 0));
      if (!Number.isFinite(rank)) continue;
      const score = rank * 1000 + k.visibility;
      if (score < bestRank) {
        bestRank = score;
        best = k;
      }
    }
    return best;
  }

  /** Reliefs to try for a cause, most likely first. */
  private reliefsFor(bottleneck: BudgetReport["bottleneck"]): Relief[] {
    const gpu: Relief[] = this.gpuKind === "vertex" ? ["vertex"] : this.gpuKind === "fragment" ? ["fragment"] : ["fragment", "vertex"];
    if (bottleneck === "gpu") return gpu;
    if (bottleneck === "cpu") return ["cpu"];
    if (this.unknownIsGpu === false) return ["cpu"];
    if (this.unknownIsGpu === true) return gpu;
    return [...gpu, "cpu"];
  }

  /** The knob to bring back first: the one lowered last that is still down. */
  private pickUp(): Knob | null {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const c = this.history[i]!;
      if (c.to > c.from && this.levels[c.knob]! > 0) return this.knobs.find((k) => k.name === c.knob) ?? null;
    }
    return this.knobs.find((k) => this.levels[k.name]! > 0) ?? null;
  }

  private step(knob: Knob, by: 1 | -1, why: string, report: BudgetReport, trial = true): Change {
    const from = this.levels[knob.name]!;
    const to = clamp(from + by, 0, knob.levels - 1);
    this.levels[knob.name] = to;
    const change: Change = { at: this.at, knob: knob.name, from, to, why };
    this.history.push(change);
    if (this.history.length > 100) this.history.shift();
    if (trial) this.trial = { change, before: report, baseline: baselineOf(this.recent.length ? this.recent : [report]), direction: by > 0 ? "down" : "up", after: [] };
    this.waiting = this.settle;
    this.onChange?.(this.current, change);
    return change;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (v: number) => `${Math.round(v * 100)}%`;
