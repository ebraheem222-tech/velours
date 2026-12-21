"use client";

import { useEffect, useState } from "react";

/** True when the visitor asked their system for less motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * Whether to load a live 3D scene: a large screen, no reduced-motion preference, no data saver and
 * WebGL 2 available. Decided after the page has loaded and gone idle, so the 3D never competes
 * with the first paint; until then (and on phones) the still picture is shown.
 */
export function useRich3D(minWidth = 1024): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.innerWidth < minWidth) return;
    if (nav.connection?.saveData) return;
    if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return;
    let cancelled = false;
    const go = () => {
      if (cancelled) return;
      const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      const run = () => !cancelled && webglOk() && setOk(true);
      if (idle) idle(run, { timeout: 2500 });
      else setTimeout(run, 800);
    };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", go);
    };
  }, [minWidth]);
  return ok;
}

/** True once the page has loaded and gone idle, for visitors who have not asked for less motion or less data. */
export function useSettled(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || nav.connection?.saveData) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => (timer = setTimeout(() => setOk(true), 900));
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", go);
    };
  }, []);
  return ok;
}
