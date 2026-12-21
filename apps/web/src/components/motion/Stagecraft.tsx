"use client";

import { useEffect } from "react";
import { watchArrivals } from "./arrivals";

/*
 * One small script for all cards and pictures on the page, instead of one per card:
 *  - on a computer, whatever carries [data-tilt] leans towards the pointer, with the light following;
 *  - on touch screens, the one card, collection or flavour in the middle of the screen plays what the
 *    pointer would set off on a computer;
 *  - on phones, parts of the page arrive as the visitor comes to them (arrivals.ts);
 *  - the cards' second pictures are fetched only once the page itself has loaded ([data-warm]);
 *  - when a card is pressed, its cake travels to its place on the product page.
 * Visitors who ask for less motion get none of it. Cards are complete and usable without it.
 */

/** What comes alive in the middle of a touch screen, one at a time. */
const LIVELY = "[data-card], [data-layout='loges'] .collection-link, [data-layout='drops'] .flavour-link";

interface Lean {
  rect: DOMRect;
  tx: number;
  ty: number;
  x: number;
  y: number;
  over: boolean;
}

export function Stagecraft() {
  useEffect(() => {
    const warm = () => {
      const go = () => (document.documentElement.dataset.warm = "");
      if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 2000 });
      else setTimeout(go, 300);
    };
    if (document.readyState === "complete") warm();
    else window.addEventListener("load", warm, { once: true });
    return () => window.removeEventListener("load", warm);
  }, []);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stop = new AbortController();
    const { signal } = stop;
    watchArrivals(signal);
    let frame = 0;
    let io: IntersectionObserver | null = null;
    let mo: MutationObserver | null = null;

    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      const leans = new Map<HTMLElement, Lean>();
      let current: HTMLElement | null = null;
      const draw = () => {
        frame = 0;
        for (const [el, s] of leans) {
          s.x += (s.tx - s.x) * 0.14;
          s.y += (s.ty - s.y) * 0.14;
          const done = !s.over && Math.abs(s.x) < 0.002 && Math.abs(s.y) < 0.002;
          if (done) {
            leans.delete(el);
            for (const p of ["--lx", "--ly"]) el.style.removeProperty(p);
            continue;
          }
          el.style.setProperty("--lx", s.x.toFixed(3));
          el.style.setProperty("--ly", s.y.toFixed(3));
        }
        // Keep drawing only while something is still moving.
        for (const s of leans.values()) {
          if (Math.abs(s.tx - s.x) > 0.002 || Math.abs(s.ty - s.y) > 0.002) {
            frame = requestAnimationFrame(draw);
            break;
          }
        }
      };
      const wake = () => {
        if (!frame) frame = requestAnimationFrame(draw);
      };
      const release = () => {
        const s = current && leans.get(current);
        if (s) {
          s.tx = 0;
          s.ty = 0;
          s.over = false;
        }
        current = null;
        wake();
      };
      document.addEventListener(
        "pointermove",
        (e) => {
          const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tilt]") ?? null;
          if (el !== current) {
            if (current) release();
            current = el;
            // Measured once per visit to a card, not on every move.
            if (el) leans.set(el, { ...(leans.get(el) ?? { x: 0, y: 0, tx: 0, ty: 0 }), rect: el.getBoundingClientRect(), over: true });
          }
          if (!el) return;
          const s = leans.get(el)!;
          s.tx = Math.max(-1, Math.min(1, ((e.clientX - s.rect.left) / s.rect.width) * 2 - 1));
          s.ty = Math.max(-1, Math.min(1, ((e.clientY - s.rect.top) / s.rect.height) * 2 - 1));
          wake();
        },
        { passive: true, signal },
      );
      document.documentElement.addEventListener("pointerleave", release, { signal });
      window.addEventListener("scroll", () => current && release(), { passive: true, signal });
    } else {
      // One card at a time: the one the visitor is looking at. Nothing plays before they scroll.
      const near = new Set<HTMLElement>();
      let playing: HTMLElement | null = null;
      let next: HTMLElement | null = null;
      let timer = 0;
      let settled = 0;
      const play = (el: HTMLElement | null) => {
        if (el === playing) return;
        if (playing) playing.dataset.on = "false";
        if (el) el.dataset.on = "true";
        playing = el;
      };
      const look = () => {
        frame = 0;
        const h = window.innerHeight;
        const w = window.innerWidth;
        const rtl = document.documentElement.dir === "rtl";
        const seen = [...near].map((el) => {
          const r = el.getBoundingClientRect();
          return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        let best: HTMLElement | null = null;
        let least = 0.3 * h;
        for (const c of seen) {
          let off: number;
          if (c.el.closest(".rail")) off = Math.abs(c.y - h / 2) * 0.5 + Math.abs(c.x - w / 2);
          else {
            // Those side by side take turns as the row goes up the screen, in reading order.
            const row = seen.filter((o) => Math.abs(o.y - c.y) < 60 && !o.el.closest(".rail"));
            const turn = row.filter((o) => (rtl ? o.x > c.x : o.x < c.x)).length;
            off = Math.abs(c.y - h * (row.length > 1 ? 0.6 - (0.18 * turn) / (row.length - 1) : 0.52));
          }
          if (off < least) {
            least = off;
            best = c.el;
          }
        }
        if (best === next) return;
        next = best;
        // A card that is only being scrolled past does not start.
        window.clearTimeout(timer);
        timer = window.setTimeout(() => play(next), 130);
      };
      const begin = () => {
        if (!io) {
          io = new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                const el = e.target as HTMLElement;
                if (e.isIntersecting) near.add(el);
                else {
                  near.delete(el);
                  if (el === playing) play(null);
                  if (el === next) next = null;
                }
              }
              if (!frame) frame = requestAnimationFrame(look);
            },
            { rootMargin: "-10% 0px" },
          );
          const scan = () => {
            for (const el of document.querySelectorAll<HTMLElement>(LIVELY)) {
              if (el.dataset.on) continue;
              el.dataset.on = "false";
              io!.observe(el);
            }
          };
          scan();
          const main = document.getElementById("main");
          let queued = false;
          mo = new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
              queued = false;
              scan();
            });
          });
          if (main) mo.observe(main, { childList: true, subtree: true });
        }
        if (!frame) frame = requestAnimationFrame(look);
        // And once more when all is still: parts of the page that were asleep may have changed size.
        window.clearTimeout(settled);
        settled = window.setTimeout(look, 320);
      };
      // Captured, so that a row scrolled sideways counts as well.
      document.addEventListener("scroll", begin, { capture: true, passive: true, signal });
      // Somebody quicker than the page's scripts has scrolled already, and may be looking at a card now.
      if (window.scrollY > 40) begin();
      signal.addEventListener("abort", () => {
        window.clearTimeout(timer);
        window.clearTimeout(settled);
      });
    }

    // The pressed card lends its cake the name the product page's picture has ("cake"), and the
    // browser moves one into the other. A name may be used once, so a picture already holding it
    // (on a product page) gives it up.
    document.addEventListener(
      "click",
      (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const art = (e.target as Element | null)?.closest?.("a[href]")?.closest("[data-card]")?.querySelector<HTMLElement>("[data-morph]");
        if (!art) return;
        for (const el of document.querySelectorAll<HTMLElement>("[data-morph], [data-morph-target]")) el.style.viewTransitionName = el === art ? "cake" : "none";
      },
      { capture: true, signal },
    );

    return () => {
      stop.abort();
      cancelAnimationFrame(frame);
      io?.disconnect();
      mo?.disconnect();
      // Cards watched by this observer are free to be watched by the next one.
      for (const el of document.querySelectorAll<HTMLElement>(LIVELY)) delete el.dataset.on;
    };
  }, []);
  return null;
}
