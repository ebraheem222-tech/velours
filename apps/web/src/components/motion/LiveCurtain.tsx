"use client";

import { useEffect, useRef } from "react";
import { startCurtain, type CurtainCanvas } from "./cloth";

/**
 * Looks after the live curtain once the page's scripts run: adopts the one the page started by
 * itself (Curtain.tsx), starts it after moving here from another page, and stops it on leaving.
 */
export function LiveCurtain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current as CurtainCanvas | null;
    if (!canvas) return;
    startCurtain(canvas);
    // Nothing on the stage moves while nobody sees it (theatre.css).
    const hero = canvas.closest<HTMLElement>(".hero");
    const io = new IntersectionObserver((reports) => hero?.toggleAttribute("data-rest", !reports.at(-1)?.isIntersecting));
    io.observe(canvas);
    return () => {
      io.disconnect();
      canvas.stopCurtain?.();
    };
  }, []);
  // The script in the page sizes it before React arrives.
  return <canvas ref={ref} className="th-live" suppressHydrationWarning />;
}
