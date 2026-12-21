"use client";

import { useState } from "react";
import type { Locale } from "@velours/shared";
import { Art } from "../Art";
import cocoaWebp from "@/art/design-cocoa.webp";
import cocoaAvif from "@/art/design-cocoa.avif";
import ivoryWebp from "@/art/design-ivory.webp";
import ivoryAvif from "@/art/design-ivory.avif";
import lilacWebp from "@/art/design-lilac.webp";
import lilacAvif from "@/art/design-lilac.avif";
import pistachioWebp from "@/art/design-pistachio.webp";
import pistachioAvif from "@/art/design-pistachio.avif";
import roseWebp from "@/art/design-rose.webp";
import roseAvif from "@/art/design-rose.avif";

const DESIGNS = [
  { key: "rose", art: { avif: roseAvif, webp: roseWebp }, color: "#F2AFC0", name: { en: "Rose pink", ar: "وردي", he: "ורוד" } },
  { key: "ivory", art: { avif: ivoryAvif, webp: ivoryWebp }, color: "#F7EEDF", name: { en: "Ivory", ar: "عاجي", he: "שנהב" } },
  { key: "pistachio", art: { avif: pistachioAvif, webp: pistachioWebp }, color: "#C7D09B", name: { en: "Pistachio green", ar: "أخضر فستقي", he: "ירוק פיסטוק" } },
  { key: "cocoa", art: { avif: cocoaAvif, webp: cocoaWebp }, color: "#4A2716", name: { en: "Chocolate", ar: "شوكولاتة", he: "שוקולד" } },
  { key: "lilac", art: { avif: lilacAvif, webp: lilacWebp }, color: "#D3BFE4", name: { en: "Lilac", ar: "ليلكي", he: "לילך" } },
] as const;

/**
 * A taste of the cake designer: five finished designs to switch between by colour. The other four
 * pictures are fetched when the visitor first touches the colours.
 */
export function DesignPeek({ locale, label }: { locale: Locale; label: string }) {
  const [now, setNow] = useState(0);
  const [curious, setCurious] = useState(false);
  const wake = () => setCurious(true);
  return (
    <div className="peek" onPointerEnter={wake} onFocus={wake}>
      <div className="peek-cakes" aria-hidden="true">
        {DESIGNS.map((d, i) => (i === now || curious ? <Art key={d.key} art={d.art} data={{ on: i === now }} /> : null))}
      </div>
      <div className="peek-colours" role="group" aria-label={label}>
        {DESIGNS.map((d, i) => (
          <button key={d.key} type="button" aria-pressed={i === now} aria-label={d.name[locale]} onClick={() => (wake(), setNow(i))} style={{ ["--c" as string]: d.color }} />
        ))}
      </div>
    </div>
  );
}
