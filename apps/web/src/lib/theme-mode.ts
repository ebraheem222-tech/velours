"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { ThemeKey } from "@velours/shared";
import type { StageLook } from "@/three/Stage";
import { useStore } from "./store-context";

/*
 * Light and dark versions of the same theme. Both palettes arrive with the page (see theme-css.ts),
 * so switching only changes the attributes on <html>. The choice is kept in a cookie: the next page
 * is then drawn by the server in the right colours from its first byte, with no flash.
 */

export type Mode = "light" | "dark";

/** What changes on <html> when the visitor switches. */
export interface ThemeFace {
  key: ThemeKey;
  mode: Mode;
  texture: string;
  ground: string;
}
export type ThemeFaces = Record<Mode, ThemeFace>;

const EVENT = "vl:mode";
const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};

/** The version on screen now. */
export function useMode(): Mode {
  const { mode } = useStore();
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.mode === "dark" ? "dark" : "light"),
    () => mode,
  );
}

/** The 3D lighting for the version on screen: the page's own, or its counterpart's after a switch. */
export function useLook(look: StageLook, other?: StageLook | null): StageLook {
  const { mode } = useStore();
  return useMode() === mode ? look : (other ?? look);
}

function apply(face: ThemeFace) {
  const html = document.documentElement;
  html.dataset.theme = face.key;
  html.dataset.mode = face.mode;
  html.dataset.texture = face.texture;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", face.ground);
  document.cookie = `vl_mode=${face.mode}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(EVENT));
}

/** Switches, with the new colours opening like a spotlight from the point that was pressed. */
export function switchMode(face: ThemeFace, from?: DOMRect) {
  const html = document.documentElement;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || !document.startViewTransition) {
    apply(face);
    return;
  }
  const x = from ? from.left + from.width / 2 : window.innerWidth / 2;
  const y = from ? from.top + from.height / 2 : 0;
  html.style.setProperty("--vt-x", `${x}px`);
  html.style.setProperty("--vt-y", `${y}px`);
  html.style.setProperty("--vt-r", `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`);
  html.dataset.vt = "mode";
  const vt = document.startViewTransition(() => flushSync(() => apply(face)));
  void vt.finished.finally(() => delete html.dataset.vt);
}
