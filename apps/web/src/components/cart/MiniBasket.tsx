"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { carryTo, landIn } from "@/lib/basket";
import { useStore } from "@/lib/store-context";
import type { Cart, CartLine } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { Picture } from "../Picture";

/** Where one, two or three cakes stand: the newest in front, the others looking over its shoulders. */
const PLACES = [
  [{ x: 0, y: 0, turn: -2, size: 1 }],
  [
    { x: 0.42, y: 0.1, turn: 3, size: 0.96 },
    { x: -0.72, y: -0.4, turn: -8, size: 0.86 },
  ],
  [
    { x: 0, y: 0, turn: -2, size: 1 },
    { x: -1, y: -0.55, turn: -9, size: 0.82 },
    { x: 1, y: -0.45, turn: 9, size: 0.82 },
  ],
] as const;
const MOST = PLACES.length;

/** Sugar that jumps out when a cake lands: direction in degrees from straight up, and how far. */
const SUGAR = [-74, -52, -33, -15, 4, 22, 41, 58, 77].map((angle, i) => ({ angle, far: 3.1 + ((i * 7) % 5) * 0.42, tone: i % 3 }));

/**
 * The visitor's own cakes in a small wicker basket. When something has just been put in the bag, its
 * cake comes flying from its picture and drops in here (lib/basket.ts). Decoration: the list beside it
 * says the same in words.
 */
export function MiniBasket({ cart, className }: { cart: Cart | undefined; className?: string }) {
  const { locale } = useStore();
  const root = useRef<HTMLDivElement>(null);
  /** The cake that is still in the air. */
  const arrival = useUi((s) => s.arrival);
  /** What came last stands in front. */
  const newest = useUi((s) => s.lastAdded);
  const set = useUi((s) => s.set);

  useEffect(() => {
    if (!arrival) return;
    const el = root.current;
    const stop = new AbortController();
    // One that nobody was there to see arrive is simply in the basket.
    const late = performance.now() - arrival.at > 2000;
    void (late ? Promise.resolve(0) : carryTo(el, arrival, stop.signal)).then((fall) => {
      if (stop.signal.aborted) return;
      set({ arrival: null });
      if (el && !late) requestAnimationFrame(() => landIn(el, fall));
    });
    return () => stop.abort();
  }, [arrival, set]);

  const shown = useMemo(() => {
    const lines = [...(cart?.lines ?? [])].reverse();
    const first = lines.find((l) => l.id === newest);
    return (first ? [first, ...lines.filter((l) => l !== first)] : lines).slice(0, MOST);
  }, [cart, newest]);

  return (
    <div ref={root} className={`basket ${className ?? ""}`} aria-hidden="true" data-empty={shown.length === 0 ? "true" : undefined}>
      <div className="basket-body">
        <BasketBack />
        <div className="basket-cakes">
          {shown.map((line, i) => {
            const p = PLACES[shown.length - 1]![i]!;
            const fresh = line.id === newest;
            return (
              <span key={line.id} className="basket-cake" data-fresh={fresh ? "true" : undefined} data-waiting={fresh && arrival ? "true" : undefined} style={{ "--x": p.x, "--y": p.y, "--turn": `${p.turn}deg`, "--size": p.size, zIndex: 3 - i } as CSSProperties}>
                <span className="basket-cake-art">
                  <CakeOf line={line} locale={locale} />
                </span>
              </span>
            );
          })}
        </div>
        <BasketFront />
      </div>
      <span className="basket-sugar">
        {SUGAR.map((s, i) => (
          <i key={i} data-tone={s.tone} style={{ "--a": `${s.angle}deg`, "--far": `${s.far}em` } as CSSProperties} />
        ))}
      </span>
    </div>
  );
}

function CakeOf({ line, locale }: { line: CartLine; locale: Parameters<typeof Picture>[0]["locale"] }) {
  if (line.image) return <Picture media={line.image} locale={locale} sizes="96px" alt="" className={line.image.transparent ? undefined : "basket-photo"} />;
  return <SmallCake />;
}

/** For things without a picture. */
function SmallCake() {
  return (
    <svg viewBox="0 0 48 48" width="100%" height="100%">
      <path d="M7 24h34v15a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4Z" fill="var(--c-surface)" />
      <path d="M7 33h34v3H7z" fill="var(--c-highlight)" />
      <path d="M5 24c0-5 8.5-8 19-8s19 3 19 8c0 4-3 6-5 3.5-2 4.5-6 4-7.5.5-2 3.5-7 3.5-9 0-2 4-6.5 3-8-.5C11 30.5 5 29 5 24Z" fill="var(--c-accent)" />
      <circle cx="24" cy="13" r="4" fill="var(--c-accent)" stroke="var(--c-accent-ink)" strokeOpacity=".35" />
    </svg>
  );
}

function BasketBack() {
  return (
    <svg className="basket-back" viewBox="0 0 120 96">
      <path d="M17 46C17 14 38 5 60 5s43 9 43 41" fill="none" stroke="var(--wk-deep)" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M17 46C17 14 38 5 60 5s43 9 43 41" fill="none" stroke="var(--wk-light)" strokeWidth="4" strokeLinecap="round" strokeDasharray="5.5 3.2" />
      <ellipse cx="60" cy="47" rx="50" ry="11.5" fill="var(--wk-dark)" />
      <path d="M10 47a50 11.5 0 0 1 100 0" fill="none" stroke="var(--wk-mid)" strokeWidth="5" />
      <path d="M10 47a50 11.5 0 0 1 100 0" fill="none" stroke="var(--wk-light)" strokeWidth="3" strokeDasharray="6 3.5" />
    </svg>
  );
}

const RIM = "M10 47a50 11.5 0 0 0 100 0";

function BasketFront() {
  return (
    <svg className="basket-front" viewBox="0 0 120 96">
      <defs>
        <pattern id="bk-weave" width="18" height="12" patternUnits="userSpaceOnUse">
          <rect width="18" height="12" fill="var(--wk-deep)" />
          <rect x=".7" y=".6" width="16.6" height="4.8" rx="2.4" fill="var(--wk-mid)" />
          <rect x="2" y="1.2" width="14" height="1.6" rx=".8" fill="var(--wk-light)" />
          <rect x="-8.3" y="6.6" width="16.6" height="4.8" rx="2.4" fill="var(--wk-mid)" />
          <rect x="9.7" y="6.6" width="16.6" height="4.8" rx="2.4" fill="var(--wk-mid)" />
          <rect x="-7" y="7.2" width="14" height="1.6" rx=".8" fill="var(--wk-light)" />
          <rect x="11" y="7.2" width="14" height="1.6" rx=".8" fill="var(--wk-light)" />
        </pattern>
        <linearGradient id="bk-round" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".42" />
          <stop offset=".26" stopColor="#000" stopOpacity="0" />
          <stop offset=".4" stopColor="#fff" stopOpacity=".2" />
          <stop offset=".62" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id="bk-cloth" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--bk-cloth)" />
          <stop offset="1" stopColor="var(--bk-cloth-low)" />
        </linearGradient>
        <pattern id="bk-dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <circle cx="4.5" cy="4.5" r="1.35" fill="var(--c-accent)" opacity=".75" />
        </pattern>
      </defs>
      <path d="M10 47a50 11.5 0 0 0 100 0L99.5 82c-.7 5-3.5 9-8.5 10-19 3.2-43 3.2-62 0-5-1-7.8-5-8.5-10Z" fill="url(#bk-weave)" />
      <path d="M10 47a50 11.5 0 0 0 100 0L99.5 82c-.7 5-3.5 9-8.5 10-19 3.2-43 3.2-62 0-5-1-7.8-5-8.5-10Z" fill="url(#bk-round)" />
      <path d={RIM} fill="none" stroke="var(--wk-deep)" strokeWidth="8" strokeLinecap="round" />
      <path d={RIM} fill="none" stroke="var(--wk-mid)" strokeWidth="6" strokeLinecap="round" />
      <path d={RIM} fill="none" stroke="var(--wk-light)" strokeWidth="3.6" strokeLinecap="round" strokeDasharray="6.5 3.5" />
      <g className="basket-cloth">
        <path d="M23 53.5C34 59 47 60 60 60s26-1 37-6.5c-.8 5-2.7 9.5-6.5 13.5-4 3.5-8.5 1.5-10.5-2-1 5.5-4 9.5-8 10.5-4.5 1-8-3-9-7.5-1.5 5-5.5 9-10.5 8.5-4.5-.7-7-5-7.5-10-2.5 4-7 5.5-11 2.5-5-3.5-9-9-11-15.5Z" fill="#000" opacity=".22" transform="translate(0 1.8)" />
        <path d="M23 53.5C34 59 47 60 60 60s26-1 37-6.5c-.8 5-2.7 9.5-6.5 13.5-4 3.5-8.5 1.5-10.5-2-1 5.5-4 9.5-8 10.5-4.5 1-8-3-9-7.5-1.5 5-5.5 9-10.5 8.5-4.5-.7-7-5-7.5-10-2.5 4-7 5.5-11 2.5-5-3.5-9-9-11-15.5Z" fill="url(#bk-cloth)" />
        <path d="M23 53.5C34 59 47 60 60 60s26-1 37-6.5c-.8 5-2.7 9.5-6.5 13.5-4 3.5-8.5 1.5-10.5-2-1 5.5-4 9.5-8 10.5-4.5 1-8-3-9-7.5-1.5 5-5.5 9-10.5 8.5-4.5-.7-7-5-7.5-10-2.5 4-7 5.5-11 2.5-5-3.5-9-9-11-15.5Z" fill="url(#bk-dots)" />
      </g>
    </svg>
  );
}
