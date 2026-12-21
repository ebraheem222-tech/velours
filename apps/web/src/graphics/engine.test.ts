import { describe, expect, it } from "vitest";
import { classify, FrameBudget, lateLimit, targetFor, type BudgetReport } from "./budget";
import { AdaptiveQualityController, type Knob } from "./quality";
import { onePercentLow, RollingWindow } from "./stats";

/** One late report is enough to act, and one report to judge: keeps the rule tests short. */
const QUICK = { downAfter: 1, judgeOver: 1 };

const KNOBS: Knob[] = [
  { name: "resolution", levels: 3, relieves: ["fragment"], visibility: 1 },
  { name: "detail", levels: 3, relieves: ["vertex"], visibility: 2 },
  { name: "particles", levels: 3, relieves: ["cpu"], visibility: 1 },
];

/** A budget report for a 60 fps screen. */
function report(over: Partial<BudgetReport>): BudgetReport {
  return {
    target: { fps: 60, ms: 1000 / 60 },
    refreshMs: 1000 / 60,
    frames: 60,
    meanMs: 16.7,
    p50Ms: 16.7,
    p95Ms: 16.9,
    p99Ms: 17,
    lateShare: 0,
    droppedFrames: 0,
    onePercentLowFps: 58,
    cpuP75Ms: 3,
    gpuP75Ms: 5,
    bottleneck: "none",
    headroom: 0.6,
    smoothedMs: 16.7,
    ...over,
  };
}
/** Late pictures; for a busy card, its time per picture (a step that helps makes it smaller). */
const late = (bottleneck: BudgetReport["bottleneck"], lateShare = 0.4, gpuP75Ms: number | null = 15) => report({ bottleneck, lateShare, p95Ms: 34, headroom: 0, gpuP75Ms });

describe("frame statistics", () => {
  it("keeps the latest samples and reads percentiles and the 1% low", () => {
    const w = new RollingWindow(4);
    for (const v of [10, 20, 30, 40, 50]) w.push(v);
    expect(w.size).toBe(4);
    expect(w.mean()).toBe(35);
    expect(w.percentile(0.5)).toBe(30);
    expect(w.percentile(1)).toBe(50);
    expect(w.shareAbove(35)).toBe(0.5);
    expect(onePercentLow([...Array(99).fill(10), 50])).toBe(20);
  });
});

describe("frame budget", () => {
  it("aims for the fastest rate the screen shows", () => {
    expect(targetFor(1000 / 165).fps).toBe(120);
    expect(targetFor(1000 / 120).fps).toBe(120);
    expect(targetFor(1000 / 90).fps).toBe(90);
    expect(targetFor(1000 / 60).fps).toBe(60);
    expect(targetFor(1000 / 30).fps).toBe(30);
  });

  it("finds the refresh rate first, then reports once a window", () => {
    const b = new FrameBudget({ windowFrames: 10, calibrationFrames: 5 });
    const reports = [];
    for (let i = 0; i < 25; i++) reports.push(b.record({ intervalMs: 1000 / 60, cpuMs: 2, gpuMs: 4 }));
    expect(b.target?.fps).toBe(60);
    const made = reports.filter(Boolean) as BudgetReport[];
    expect(made).toHaveLength(2);
    expect(made[0]!.bottleneck).toBe("none");
    expect(made[0]!.headroom).toBeCloseTo(1 - 4 / (1000 / 60), 2);
  });

  it("treats a long rest between pictures drawn on demand as a rest, not a slow picture", () => {
    const b = new FrameBudget({ windowFrames: 4, target: { fps: 60, ms: 1000 / 60 } });
    expect(b.record({ intervalMs: 2000 })).toBeNull();
    let r: BudgetReport | null = null;
    for (let i = 0; i < 4; i++) r = b.record({ intervalMs: 16.7 }) ?? r;
    expect(r?.lateShare).toBe(0);
  });

  it("counts a picture late when it missed a refresh, on fast screens too", () => {
    expect(lateLimit(1000 / 60, 1000 / 60)).toBeCloseTo(25, 1);
    expect(lateLimit(1000 / 120, 1000 / 165)).toBeCloseTo(11.36, 1);
    // A 165 Hz screen aiming at 120: pictures that missed one refresh (12.1 ms) are late.
    const b = new FrameBudget({ windowFrames: 20, calibrationFrames: 10 });
    for (let i = 0; i < 10; i++) b.record({ intervalMs: 1000 / 165 });
    let r: BudgetReport | null = null;
    for (let i = 0; i < 20; i++) r = b.record({ intervalMs: i % 2 ? 2000 / 165 : 1000 / 165, cpuMs: 1, gpuMs: 9 }) ?? r;
    expect(r?.target.fps).toBe(120);
    expect(r?.lateShare).toBe(0.5);
    expect(r?.bottleneck).toBe("gpu");
  });

  it("names the cause of late pictures", () => {
    const ms = 1000 / 60;
    expect(classify(ms, 0.3, 33, 2, 15)).toBe("gpu");
    expect(classify(ms, 0.3, 33, 12, 4)).toBe("cpu");
    expect(classify(ms, 0.3, 33, 2, 4)).toBe("browser");
    expect(classify(ms, 0.3, 33, 2, null)).toBe("unknown");
    expect(classify(ms, 0.01, 17, 12, 15)).toBe("none");
  });
});

describe("adaptive quality", () => {
  it("lowers the render size, not the geometry, when shading is the cause", () => {
    const q = new AdaptiveQualityController(KNOBS, { settle: 0, ...QUICK });
    const first = q.update(late("gpu"));
    expect(first?.knob).toBe("resolution");
    // It helped: the controller learns the card is busy with pixels and keeps to pixel knobs.
    expect(q.update(late("gpu", 0.15, 12))).toMatchObject({ knob: "resolution", to: 2 });
    expect(q.diagnostics().gpuKind).toBe("fragment");
    expect(q.current.detail).toBe(0);
  });

  it("undoes a step that did not help and tries the geometry instead", () => {
    const q = new AdaptiveQualityController(KNOBS, { settle: 0, ...QUICK });
    q.update(late("gpu", 0.4));
    const undo = q.update(late("gpu", 0.39));
    expect(undo).toMatchObject({ knob: "resolution", from: 1, to: 0, why: "did not help" });
    expect(q.diagnostics().gpuKind).toBe("vertex");
    expect(q.update(late("gpu", 0.39))?.knob).toBe("detail");
    expect(q.current.resolution).toBe(0);
  });

  it("cuts script work, not pixels, when the scene's script is the cause", () => {
    const q = new AdaptiveQualityController(KNOBS, { settle: 0, ...QUICK });
    expect(q.update(late("cpu"))?.knob).toBe("particles");
    expect(q.current.resolution).toBe(0);
  });

  it("keeps a knob that shows a lot for real trouble, not for chasing a faster screen", () => {
    const knobs: Knob[] = [
      { name: "contact", levels: 2, relieves: ["fragment"], visibility: 1 },
      { name: "shadows", levels: 2, relieves: ["fragment"], visibility: 2, onlyBelowFps: 55 },
    ];
    const q = new AdaptiveQualityController(knobs, { settle: 0, ...QUICK });
    // 100 fps on a 165 Hz screen: the contact shadow may go, the cast shadows stay.
    expect(q.update(report({ bottleneck: "gpu", lateShare: 0.4, meanMs: 10 }))?.knob).toBe("contact");
    expect(q.update(report({ bottleneck: "gpu", lateShare: 0.2, meanMs: 10, gpuP75Ms: 4 }))).toBeNull();
    // 40 fps: now the shadows go too.
    expect(q.update(report({ bottleneck: "gpu", lateShare: 0.4, meanMs: 25 }))?.knob).toBe("shadows");
  });

  it("judges by the card's own time when it is known, and gives up on a step that never helps", () => {
    // Relieving both kinds of work, so a failure teaches nothing about the card that would rule it out.
    const knobs: Knob[] = [{ name: "contact", levels: 2, relieves: ["fragment", "vertex"], visibility: 1 }];
    const q = new AdaptiveQualityController(knobs, { settle: 0, hold: 2, ...QUICK });
    const busy = (gpu: number, lateShare = 0.4) => report({ bottleneck: "gpu", lateShare, gpuP75Ms: gpu, p95Ms: 25 });
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(q.update(busy(10))?.knob).toBe("contact");
      // Fewer late pictures by chance, but the card is no faster: undone.
      expect(q.update(busy(9.9, 0.1))?.why).toBe("did not help");
      // Waits 2, then 4 reports (counted from the undoing one) before trying again.
      for (let i = 0; i < 2 ** attempt - 1 && attempt < 3; i++) expect(q.update(busy(10))).toBeNull();
    }
    for (let i = 0; i < 50; i++) expect(q.update(busy(10))).toBeNull();
    expect(q.diagnostics().held).toEqual(["contact"]);
  });

  it("guards only the later levels of a knob when asked", () => {
    const knobs: Knob[] = [{ name: "resolution", levels: 3, relieves: ["fragment"], visibility: 1, onlyBelowFps: 55, guardedFrom: 2 }];
    const q = new AdaptiveQualityController(knobs, { settle: 0, ...QUICK });
    expect(q.update(report({ bottleneck: "gpu", lateShare: 0.4, meanMs: 10, gpuP75Ms: 10 }))?.to).toBe(1);
    expect(q.update(report({ bottleneck: "gpu", lateShare: 0.4, meanMs: 10, gpuP75Ms: 8 }))).toBeNull();
    expect(q.update(report({ bottleneck: "gpu", lateShare: 0.4, meanMs: 25, gpuP75Ms: 8 }))?.to).toBe(2);
  });

  it("acts only on two late reports in a row, and judges on several reports against the earlier swing", () => {
    const knobs: Knob[] = [{ name: "contact", levels: 2, relieves: ["fragment", "vertex"], visibility: 1 }];
    const q = new AdaptiveQualityController(knobs);
    const at = (gpu: number, over: boolean) => report(over ? { bottleneck: "gpu", lateShare: 0.3, gpuP75Ms: gpu, p95Ms: 20 } : { gpuP75Ms: gpu });
    // One slow report between calm ones: nothing happens.
    expect(q.update(at(10, true))).toBeNull();
    expect(q.update(at(7, false))).toBeNull();
    expect(q.update(at(10, true))).toBeNull();
    // Two in a row: a step down, judged after one report of settling and three to judge.
    expect(q.update(at(10, true))?.knob).toBe("contact");
    expect(q.update(at(6, false))).toBeNull(); // settling: a lucky angle, not counted
    expect(q.update(at(8, true))).toBeNull();
    expect(q.update(at(9, true))).toBeNull();
    // Before: 10, 7, 10, 10 (average 9.25, swing a third), so an average below 7.8 is asked for; 8.3 is not.
    expect(q.update(at(8, true))).toMatchObject({ knob: "contact", to: 0, why: "did not help" });
  });

  it("leaves the scene alone when the rest of the page makes pictures late", () => {
    const q = new AdaptiveQualityController(KNOBS, { settle: 0, ...QUICK });
    for (let i = 0; i < 10; i++) expect(q.update(late("browser"))).toBeNull();
    expect(q.current).toEqual({ resolution: 0, detail: 0, particles: 0 });
  });

  it("finds an unknown cause by trying: pixels first, then script", () => {
    const q = new AdaptiveQualityController(KNOBS, { settle: 0, ...QUICK });
    expect(q.update(late("unknown"))?.knob).toBe("resolution");
    expect(q.update(late("unknown", 0.4))?.why).toBe("did not help");
    expect(q.diagnostics().unknownIsGpu).toBe(false);
    expect(q.update(late("unknown"))?.knob).toBe("particles");
  });

  it("comes back up only after calm reports, and waits twice as long after a failed try", () => {
    const q = new AdaptiveQualityController(KNOBS, { settle: 0, patience: 3, initial: { resolution: 1 }, ...QUICK });
    expect(q.update(report({}))).toBeNull();
    expect(q.update(report({}))).toBeNull();
    expect(q.update(report({}))).toMatchObject({ knob: "resolution", from: 1, to: 0 });
    // Too much: back down, and the next try needs 6 calm reports instead of 3.
    expect(q.update(late("gpu"))).toMatchObject({ knob: "resolution", to: 1, why: "too much" });
    for (let i = 0; i < 5; i++) expect(q.update(report({}))).toBeNull();
    expect(q.update(report({}))?.to).toBe(0);
  });

  it("waits for a change to show before judging it, and keeps a history", () => {
    const seen: number[] = [];
    const q = new AdaptiveQualityController(KNOBS, { settle: 2, onChange: (l) => seen.push(l.resolution!), ...QUICK });
    q.update(late("gpu"));
    expect(q.update(late("gpu"))).toBeNull();
    expect(q.update(late("gpu"))).toBeNull();
    expect(q.update(late("gpu", 0.1, 12))?.knob).toBe("resolution");
    expect(seen).toEqual([1, 2]);
    expect(q.diagnostics().history.map((c) => c.kept)).toEqual([true, undefined]);
  });
});
