"use client";

import { addAfterEffect, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { FrameBudget, type BudgetReport, type FrameTarget } from "@/graphics/budget";
import { detectDevice, recallLevels, rememberLevels, type DeviceProfile } from "@/graphics/device";
import { GpuTimer } from "@/graphics/gpu-timer";
import { AdaptiveQualityController, type ControllerDiagnostics, type Knob, type Levels } from "@/graphics/quality";

/*
 * The quality controller inside a 3D canvas. Each picture it measures the scene's script time (from
 * its first frame callback to the end of its last render) and, where the browser allows, the card's
 * time; every second the frame budget says whether pictures were late and why, and the controller
 * turns the scene's knobs (graphics/quality.ts). Levels that held for a while are remembered for this
 * device, so the next visit starts there.
 *
 * `?gfx=fixed` in the address keeps every knob at its best and only measures: the lab
 * (scripts/bench-3d.mts) compares that with the adaptive run. `?gfx=shadows=1,contact=1` holds the
 * named knobs at those levels (the lab photographs what each level costs the eye). What it sees is
 * published on `window.__graphics[scene]`.
 */

export interface GraphicsDiagnostics {
  scene: string;
  fixed: boolean;
  device: DeviceProfile;
  gpuTimer: boolean;
  target: FrameTarget | null;
  levels: Levels;
  reports: BudgetReport[];
  controller: ControllerDiagnostics;
}

declare global {
  interface Window {
    __graphics?: Record<string, GraphicsDiagnostics>;
  }
}

/** Reports in a row without a change, on time, before the levels are remembered for this device. */
const STABLE = 10;

export function AdaptiveQuality({ scene, knobs, onChange }: { scene: string; knobs: readonly Knob[]; onChange: (levels: Levels) => void }) {
  const gl = useThree((s) => s.gl);
  const changed = useRef(onChange);
  changed.current = onChange;
  const frame = useRef({ start: 0, previous: 0, open: false });

  // The first callback of every picture: the scene's work starts here.
  useFrame(() => {
    const f = frame.current;
    f.start = performance.now();
    f.open = true;
  }, -1000);

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("gfx") ?? "";
    const held = asked.includes("=") ? Object.fromEntries(asked.split(",").map((p) => p.split("=")).map(([k, v]) => [k, Number(v)])) : null;
    const fixed = asked === "fixed" || held !== null;
    const context = gl.getContext();
    const device = detectDevice(context);
    const recalled = held ?? (fixed ? null : recallLevels(scene, device));
    const budget = new FrameBudget();
    const timer = GpuTimer.create(context);
    const reports: BudgetReport[] = [];
    let stable = 0;
    const controller = new AdaptiveQualityController(knobs, {
      initial: recalled ?? undefined,
      onChange: (levels) => {
        stable = 0;
        changed.current(levels);
      },
    });
    if (recalled) changed.current(controller.current);
    const publish = () => {
      window.__graphics ??= {};
      window.__graphics[scene] = { scene, fixed, device, gpuTimer: timer !== null, target: budget.target, levels: controller.current, reports, controller: controller.diagnostics() };
    };
    publish();

    // Every render of the picture (contact shadows render too) counts; the card is timed from the first.
    const render = gl.render;
    let timing = false;
    let renderedUntil = 0;
    gl.render = function timed(this: typeof gl, ...args: Parameters<typeof render>) {
      if (frame.current.open && timer && !timing) {
        timer.begin();
        timing = true;
      }
      render.apply(gl, args);
      renderedUntil = performance.now();
    } as typeof render;

    let gpuMs: number | null = null;
    const stop = addAfterEffect(() => {
      const f = frame.current;
      if (!f.open) return;
      f.open = false;
      if (timing) timer!.end();
      timing = false;
      for (const t of timer?.poll() ?? []) gpuMs = t;
      const interval = f.previous ? f.start - f.previous : 0;
      f.previous = f.start;
      if (!interval) return;
      const report = budget.record({ intervalMs: interval, cpuMs: Math.max(0, renderedUntil - f.start), gpuMs });
      if (!report) return;
      reports.push(report);
      if (reports.length > 30) reports.shift();
      if (!fixed) {
        const change = controller.update(report);
        stable = change || report.bottleneck !== "none" ? 0 : stable + 1;
        if (stable === STABLE) rememberLevels(scene, device, controller.current);
      }
      publish();
    });

    return () => {
      stop();
      gl.render = render;
      timer?.dispose();
    };
    // The knobs are fixed for a scene: a new list does not start a new controller.
  }, [gl, scene]);

  return null;
}
