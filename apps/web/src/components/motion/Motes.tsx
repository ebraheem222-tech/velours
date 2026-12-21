"use client";

import { useEffect, useRef } from "react";
import { useSettled } from "@/lib/motion";

/**
 * Sugar dust drifting through the light: a few soft dots on a small canvas, fewer on a phone's small
 * stage. It is added once the page is quiet, for visitors who have not asked for less motion or less
 * data, and stops while off screen or in a hidden tab.
 */
export function Motes({ className, count = 34 }: { className?: string; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const on = useSettled();
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    let raf = 0;
    let visible = false;
    let last = 0;
    let w = 0;
    let h = 0;
    const size = () => {
      w = canvas.width = canvas.clientWidth;
      h = canvas.height = canvas.clientHeight;
    };
    size();
    // Seeded, so the dust is arranged the same way on every visit.
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const some = Math.round(count * Math.min(1, Math.max(0.5, (w * h) / 1.1e6)));
    const dots = Array.from({ length: some }, () => ({ x: rnd(), y: rnd(), r: 0.8 + rnd() ** 3 * 5, v: 0.004 + rnd() * 0.01, p: rnd() * 6.28, a: 0.25 + rnd() * 0.5 }));
    // The dust takes the theme's colour. Asking the browser for it at every picture made it work out
    // the page's styles thirty times a second; it is asked again only when the theme changes.
    let colour = "";
    const recolour = () => {
      colour = getComputedStyle(canvas).color;
    };
    recolour();
    // Once at the switch, and again when a colour transition of the theme has run its course.
    let later = 0;
    const themes = new MutationObserver(() => {
      recolour();
      clearTimeout(later);
      later = window.setTimeout(recolour, 700);
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode"] });
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 33) return; // 30 frames a second is plenty for dust
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      c.clearRect(0, 0, w, h);
      c.fillStyle = colour;
      for (const d of dots) {
        d.y -= d.v * dt * 3;
        if (d.y < -0.03) d.y = 1.03;
        const x = d.x + Math.sin(now / 4000 + d.p) * 0.018;
        // Larger dots are nearer to the lens: softer and fainter.
        c.globalAlpha = (d.a / Math.max(1, d.r * 0.8)) * (0.6 + 0.4 * Math.sin(now / 1400 + d.p));
        c.beginPath();
        c.arc(x * w, d.y * h, d.r, 0, 6.2832);
        c.fill();
      }
    };
    const update = () => {
      const run = visible && document.visibilityState === "visible";
      if (run && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(draw);
      } else if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const io = new IntersectionObserver((reports) => {
      visible = Boolean(reports.at(-1)?.isIntersecting);
      update();
    });
    io.observe(canvas);
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      themes.disconnect();
      clearTimeout(later);
      document.removeEventListener("visibilitychange", update);
    };
  }, [count, on]);
  if (!on) return null;
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
