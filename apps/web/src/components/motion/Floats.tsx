import type { CSSProperties } from "react";
import { Art } from "../Art";
import blossomWebp from "@/art/piece-blossom.webp";
import blossomAvif from "@/art/piece-blossom.avif";
import curlWebp from "@/art/piece-curl.webp";
import curlAvif from "@/art/piece-curl.avif";
import kernelWebp from "@/art/piece-kernel.webp";
import kernelAvif from "@/art/piece-kernel.avif";
import leafWebp from "@/art/piece-leaf.webp";
import leafAvif from "@/art/piece-leaf.avif";
import macaronWebp from "@/art/piece-macaron.webp";
import macaronAvif from "@/art/piece-macaron.avif";
import petalWebp from "@/art/piece-petal.webp";
import petalAvif from "@/art/piece-petal.avif";
import raspberryWebp from "@/art/piece-raspberry.webp";
import raspberryAvif from "@/art/piece-raspberry.avif";
import strawberryWebp from "@/art/piece-strawberry.webp";
import strawberryAvif from "@/art/piece-strawberry.avif";

const ART = {
  blossom: { avif: blossomAvif, webp: blossomWebp },
  curl: { avif: curlAvif, webp: curlWebp },
  kernel: { avif: kernelAvif, webp: kernelWebp },
  leaf: { avif: leafAvif, webp: leafWebp },
  macaron: { avif: macaronAvif, webp: macaronWebp },
  petal: { avif: petalAvif, webp: petalWebp },
  raspberry: { avif: raspberryAvif, webp: raspberryWebp },
  strawberry: { avif: strawberryAvif, webp: strawberryWebp },
};

export interface FloatItem {
  art: keyof typeof ART;
  /** Place of its middle in the section, in per cent. */
  x: number;
  y: number;
  /** Width in rem. */
  size: number;
  /** Turn in degrees. */
  turn?: number;
  /** Nearer pieces (above 1) are out of focus and move further than the page; far ones lag behind it. */
  near?: number;
  /** Shown only on large screens, or only on phones and tablets, where the words leave other places free. */
  only?: "wide" | "phone";
}

/**
 * Fruit, petals and macarons drifting in front of and behind a section, as if the camera moved past
 * them. Decoration only: never over text, hidden from screen readers, still for visitors who ask
 * for less motion.
 */
export function Floats({ items, className, only }: { items: FloatItem[]; className?: string; only?: FloatItem["only"] }) {
  return (
    <div className={`floats ${className ?? ""}`} aria-hidden="true">
      {items.map((it, i) => {
        const near = it.near ?? 1;
        const where = it.only ?? only;
        const style = {
          "--x": `${it.x}%`,
          "--y": `${it.y}%`,
          "--s": `${it.size}rem`,
          "--turn": `${it.turn ?? 0}deg`,
          "--near": near,
          "--blur": `${near > 1.2 ? (near - 1) * 5 : near < 0.7 ? 1.5 : 0}px`,
          "--t": `${7 + ((i * 13) % 5)}s`,
          "--late": `${-((i * 37) % 70) / 10}s`,
        } as CSSProperties;
        return (
          <span key={i} className={where ? `float float-${where}` : "float"} style={style}>
            <Art art={ART[it.art]} />
          </span>
        );
      })}
    </div>
  );
}
