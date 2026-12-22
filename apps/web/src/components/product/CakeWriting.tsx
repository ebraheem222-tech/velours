"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { WritingSpot } from "@/lib/slice";

/** A long message goes on two lines, broken at the space nearest its middle, as a pastry chef would. */
function lines(text: string): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length < 2 || text.length < 13) return [text.trim()];
  let best = 1;
  for (let i = 1; i < words.length; i++) {
    const at = words.slice(0, i).join(" ").length;
    if (Math.abs(at - text.length / 2) < Math.abs(words.slice(0, best).join(" ").length - text.length / 2)) best = i;
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/**
 * The visitor's message carved into the top of the cake in its picture, while it is typed: in
 * perspective, nothing around the letters, only their grooves with a shadow on the far wall and light
 * on the near one. A long message is written on two lines and smaller, never cut off.
 */
export function CakeWriting({ text, spot }: { text: string; spot: WritingSpot }) {
  const drawn = useRef<SVGGElement>(null);
  const id = `carve-${useId().replace(/:/g, "")}`;
  const [fit, setFit] = useState(1);
  const rows = useMemo(() => lines(text), [text]);
  // Handwriting is wide: a short name fills most of the cake; two lines share its depth.
  const size = spot.height * (rows.length === 1 ? 0.9 : 0.56);
  const measure = () => {
    const g = drawn.current;
    const all = g?.querySelectorAll<SVGTextElement>("text.cake-writing-ink");
    if (!g || !all?.length) return;
    // Always measured at full size, whatever size it is drawn at now: the same words then come out the same,
    // typed letter by letter or put there at once (the cut piece of the cake carries them too, Turn.tsx).
    const now = g.getAttribute("font-size");
    g.setAttribute("font-size", String(size));
    const wide = Math.max(...Array.from(all, (t) => t.getComputedTextLength()));
    if (now !== null) g.setAttribute("font-size", now);
    setFit(wide > 0 ? Math.min(1, 86 / wide) : 1);
  };
  useLayoutEffect(measure, [text, size]);
  // The handwriting arrives a moment after the first letter is typed.
  useEffect(() => {
    document.fonts.addEventListener("loadingdone", measure);
    return () => document.fonts.removeEventListener("loadingdone", measure);
  });
  if (!text.trim()) return null;
  const font = size * fit;
  const direction = /[\u0590-\u08ff]/.test(text) ? "rtl" : "ltr";
  // Lines from the back of the cake to the front, the whole block in the middle of its place.
  const gap = font * 1.14;
  const first = spot.height / 2 + font * 0.34 - (gap * (rows.length - 1)) / 2;
  // The light comes from behind the cake: the far wall of each groove is in shadow, the near one lit.
  const deep = font * 0.08;
  const letters = (layer: string, measured?: boolean) =>
    rows.map((row, i) => (
      <text key={`${layer}${i}`} x={50} y={first + gap * i} fill="#fff" stroke="#fff" strokeWidth={font * 0.03} strokeLinejoin="round" className={measured ? "cake-writing-ink" : undefined}>
        {row}
      </text>
    ));
  const place = { transform: `matrix(${spot.matrix.join(" ")})`, fontSize: font, textAnchor: "middle", direction } as const;
  return (
    <>
      {/* The grooves: they darken what is under them, so the grain of the cake still shows in them. */}
      <svg className="cake-writing" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-layer="groove">
        <defs>
          <filter id={`${id}g`} x="-5%" y="-30%" width="110%" height="160%" colorInterpolationFilters="sRGB">
            <feFlood floodColor={spot.dark ? "#8f8580" : "#a8968f"} />
            <feComposite in2="SourceAlpha" operator="in" result="floor" />
            {/* The far wall: where the letter's edge faces away from the light. */}
            <feOffset in="SourceAlpha" dy={deep} result="lower" />
            <feComposite in="SourceAlpha" in2="lower" operator="out" />
            <feGaussianBlur stdDeviation={deep * 0.4} />
            <feComposite in2="SourceAlpha" operator="in" result="wall" />
            <feFlood floodColor="#2a140c" floodOpacity={0.85} />
            <feComposite in2="wall" operator="in" result="shadow" />
            <feMerge>
              <feMergeNode in="floor" />
              <feMergeNode in="shadow" />
            </feMerge>
          </filter>
        </defs>
        <g {...place} filter={`url(#${id}g)`} ref={drawn}>
          {letters("g", true)}
        </g>
      </svg>
      {/* The near wall catches the light: a thin bright line along it. */}
      <svg className="cake-writing" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-layer="glint">
        <defs>
          <filter id={`${id}l`} x="-5%" y="-30%" width="110%" height="160%" colorInterpolationFilters="sRGB">
            <feOffset in="SourceAlpha" dy={-deep * (spot.dark ? 0.4 : 0.6)} result="higher" />
            <feComposite in="SourceAlpha" in2="higher" operator="out" />
            <feGaussianBlur stdDeviation={deep * (spot.dark ? 0.14 : 0.22)} />
            <feComposite in2="SourceAlpha" operator="in" result="edge" />
            <feFlood floodColor="#fff8f0" floodOpacity={spot.dark ? 0.75 : 0.9} />
            <feComposite in2="edge" operator="in" />
          </filter>
        </defs>
        <g {...place} filter={`url(#${id}l)`}>
          {letters("l")}
        </g>
      </svg>
    </>
  );
}
