"use client";

import { useEffect } from "react";
import { useSettled } from "@/lib/motion";

/** What tells that the visitor is about to do something. */
const SIGNS = ["scroll", "wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * The first time a browser paints a new kind of gradient, rounded edge or shadow it prepares a program
 * for it, and the whole page stands still meanwhile: up to a quarter of a second on some computers,
 * in the middle of scrolling. So once the page is quiet, and while the visitor is still looking at
 * the top, a small copy of each section is painted, a few of its parts at a time, far too faint to be
 * seen. It ends at the first touch. Browsers remember what they prepared, for the next visit too.
 * Only on large screens: that is where it takes long, and a phone needs its time for the visitor.
 */
export function Primer() {
  const settled = useSettled();
  useEffect(() => {
    if (!settled || !matchMedia("(min-width: 1024px)").matches) return;
    let stop = false;
    let copy: HTMLElement | null = null;
    const moved = () => {
      stop = true;
      copy?.remove();
    };
    const beats = (n: number) => new Promise<void>((go) => requestAnimationFrame(() => (n > 1 ? void beats(n - 1).then(go) : go())));
    const timer = setTimeout(async () => {
      // Somebody who is on the way already should not be held up as well.
      if (window.scrollY > 40) return;
      for (const sign of SIGNS) window.addEventListener(sign, moved, { once: true, passive: true });
      const home = document.querySelector(".home");
      for (const section of home?.querySelectorAll<HTMLElement>(":scope > section") ?? []) {
        if (stop) return;
        if (section.matches(".hero, .story")) continue;
        copy = section.cloneNode(true) as HTMLElement;
        // Nothing in it may load, speak, be found or be reached.
        for (const e of copy.querySelectorAll("picture, img, video, canvas, script")) e.remove();
        for (const e of [copy, ...copy.querySelectorAll("[id]")]) e.removeAttribute("id");
        for (const e of copy.querySelectorAll("[data-card]")) e.removeAttribute("data-card");
        copy.inert = true;
        copy.setAttribute("aria-hidden", "true");
        copy.style.cssText = "position:fixed;left:0;top:0;width:100vw;margin:0;transform:scale(0.4);transform-origin:0 0;opacity:0.004;pointer-events:none;content-visibility:visible;animation:none";
        const parts = [copy, ...copy.querySelectorAll<HTMLElement>("*")].filter((e) => e.style);
        for (const e of parts) e.style.visibility = "hidden";
        home!.append(copy);
        for (let i = 0; i < parts.length && !stop; i += 24) {
          for (const e of parts.slice(i, i + 24)) e.style.visibility = "visible";
          await beats(2);
        }
        copy.remove();
      }
    }, 1500);
    return () => {
      moved();
      clearTimeout(timer);
      for (const sign of SIGNS) window.removeEventListener(sign, moved);
    };
  }, [settled]);
  return null;
}
