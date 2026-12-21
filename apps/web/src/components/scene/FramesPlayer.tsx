"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import type { SceneFrames } from "@/lib/types";

const last = <T,>(list: T[]) => list[list.length - 1];

/**
 * The order frames are fetched in: the first and the last, then every 16th, every 8th, and so on.
 * The film can be scrolled from the start, coarsely at first, finer as more frames arrive.
 */
export function coarseToFine(count: number): number[] {
  if (count <= 0) return [];
  const out: number[] = [0];
  const seen = new Set(out);
  if (count > 1) {
    out.push(count - 1);
    seen.add(count - 1);
  }
  let step = 1;
  while (step * 2 < count) step *= 2;
  for (; step >= 1; step /= 2) {
    for (let i = 0; i < count; i += step) {
      if (!seen.has(i)) {
        seen.add(i);
        out.push(i);
      }
    }
  }
  return out;
}

/**
 * A film made of pictures, moved by scrolling (`progress`, 0 to 1). Drawn on a canvas, cut to fill
 * it. Between two frames the next one is laid over the last, half seen at half way: the film moves
 * smoothly at the screen's full rate even with a few dozen frames. Fetched two screens ahead, the
 * phone size on small screens, and drawn only while on screen and only when something changed.
 */
export function FramesPlayer({ frames, progress, className = "", label, onShown }: { frames: SceneFrames; progress: MutableRefObject<number>; className?: string; label?: string; onShown?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shownRef = useRef(onShown);
  useEffect(() => {
    shownRef.current = onShown;
  });

  useEffect(() => {
    const el = box.current;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d", { alpha: false });
    if (!el || !cv || !ctx) return;
    const count = frames.urls.length;
    const pictures: (HTMLImageElement | null)[] = new Array(count).fill(null);
    let alive = true;
    let started = false;
    let dirty = true;
    let shown = false;
    let at = -1;
    let drawn = -1;
    let frame = 0;
    let then = performance.now();

    const size = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      // A frame is at most 1920 wide: a larger canvas only costs memory.
      const scale = Math.min(dpr, 2560 / Math.max(1, r.width));
      cv.width = Math.max(1, Math.round(r.width * scale));
      cv.height = Math.max(1, Math.round(r.height * scale));
      dirty = true;
    };

    const nearest = (i: number) => {
      if (pictures[i]) return i;
      for (let d = 1; d < count; d++) {
        if (i - d >= 0 && pictures[i - d]) return i - d;
        if (i + d < count && pictures[i + d]) return i + d;
      }
      return -1;
    };

    const paint = (img: HTMLImageElement, alpha: number) => {
      const w = cv.width;
      const h = cv.height;
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * k;
      const dh = img.naturalHeight * k;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    };

    const draw = () => {
      const i0 = Math.floor(at);
      const a = nearest(i0);
      if (a < 0) return;
      const b = nearest(Math.min(count - 1, i0 + 1));
      paint(pictures[a]!, 1);
      // Half way between two frames, both are seen half.
      const mix = at - i0;
      if (b >= 0 && b !== a && mix > 0.01) paint(pictures[b]!, mix);
      ctx.globalAlpha = 1;
      drawn = at;
      dirty = false;
      if (!shown) {
        shown = true;
        el.dataset.shown = "true";
        shownRef.current?.();
      }
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const target = Math.min(1, Math.max(0, progress.current)) * (count - 1);
      const dt = Math.min(0.1, (now - then) / 1000);
      then = now;
      at = at < 0 ? target : at + (target - at) * (1 - Math.exp(-dt * 12));
      if (Math.abs(target - at) < 0.002) at = target;
      if (dirty || Math.abs(at - drawn) > 0.002) draw();
    };

    // Fetches six at a time, coarse to fine.
    const load = () => {
      if (started) return;
      started = true;
      const phone = el.getBoundingClientRect().width * Math.min(2, window.devicePixelRatio || 1) <= 1000;
      const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
      const list = phone || saveData ? frames.small : frames.urls;
      const order = coarseToFine(count);
      let next = 0;
      const worker = async () => {
        while (alive && next < order.length) {
          const i = order[next++]!;
          const img = new Image();
          img.decoding = "async";
          img.src = list[i]!;
          try {
            await img.decode();
          } catch {
            continue;
          }
          if (!alive) return;
          pictures[i] = img;
          dirty = true;
          if (!shown) draw();
        }
      };
      for (let k = 0; k < 6; k++) void worker();
    };

    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const ahead = new IntersectionObserver((seen) => last(seen)?.isIntersecting && load(), { rootMargin: "200% 0px" });
    ahead.observe(el);
    const onScreen = new IntersectionObserver(
      (seen) => {
        cancelAnimationFrame(frame);
        if (last(seen)?.isIntersecting) {
          then = performance.now();
          frame = requestAnimationFrame(tick);
        }
      },
      { threshold: 0 },
    );
    onScreen.observe(el);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
      ahead.disconnect();
      onScreen.disconnect();
    };
  }, [frames, progress]);

  return (
    <div ref={box} className={`frames-player ${className}`} data-shown="false">
      <canvas ref={canvas} className="frames-canvas" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
    </div>
  );
}
