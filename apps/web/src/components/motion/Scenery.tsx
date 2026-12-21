/*
 * The stage set of the Rose themes. Colours come from the theme's variables; everything here is
 * decoration and hidden from screen readers. Shapes used more than once are masks in the
 * stylesheets (rose.css, theatre.css), so a page with many cards does not repeat them.
 */

import type { CSSProperties } from "react";
import { avifUrl } from "../Art";
import podiumDarkAvif from "@/styles/theatre/podium-dark.avif";
import podiumDarkSmallAvif from "@/styles/theatre/podium-dark-s.avif";
import podiumDarkSmall from "@/styles/theatre/podium-dark-s.webp";
import podiumDark from "@/styles/theatre/podium-dark.webp";
import podiumLightAvif from "@/styles/theatre/podium-light.avif";
import podiumLightSmallAvif from "@/styles/theatre/podium-light-s.avif";
import podiumLightSmall from "@/styles/theatre/podium-light-s.webp";
import podiumLight from "@/styles/theatre/podium-light.webp";

const PODIUMS = {
  light: { small: { avif: podiumLightSmallAvif, webp: podiumLightSmall }, large: { avif: podiumLightAvif, webp: podiumLight } },
  dark: { small: { avif: podiumDarkSmallAvif, webp: podiumDarkSmall }, large: { avif: podiumDarkAvif, webp: podiumDark } },
};

/** Pink glaze running over an edge and down: where one section of a page hands over to the next. */
export function DripEdge({ className, flip }: { className?: string; flip?: boolean }) {
  return <div className={`drip-edge ${className ?? ""}`} data-flip={flip ? "true" : undefined} aria-hidden="true" />;
}

/**
 * The glazed podium under the hero's cake, drawn by the same renderer and camera as the cake
 * (scripts/render-assets.mjs), so the cake stands on it at every size. It is often the largest thing
 * on a phone's first screen, so it comes as AVIF (a third of the WebP) where the browser reads it, in
 * a phone and a computer size. The stylesheet shows the light or the dark one with the theme; the
 * other is fetched only if the visitor switches.
 */
export function Podium({ className, style, dark }: { className?: string; style?: CSSProperties; dark: boolean }) {
  return (
    <div className={className} style={style} aria-hidden="true">
      {(["light", "dark"] as const).map((look) => {
        const shown = (look === "dark") === dark;
        const { small, large } = PODIUMS[look];
        return (
          <picture key={look} className={`podium-${look}`}>
            <source type="image/avif" media="(max-width: 767px)" srcSet={avifUrl(small.avif)} />
            <source type="image/avif" srcSet={avifUrl(large.avif)} />
            <source type="image/webp" media="(max-width: 767px)" srcSet={small.webp.src} />
            <img src={large.webp.src} width={large.webp.width} height={large.webp.height} alt="" loading={shown ? "eager" : "lazy"} fetchPriority={shown ? "high" : "low"} decoding="async" />
          </picture>
        );
      })}
    </div>
  );
}

/** Glaze that pours down behind a cake when its card is active (two coats, the deeper one first). */
export function Pour({ mirrored, wide }: { mirrored?: boolean; wide?: boolean }) {
  return (
    <span className={`pour ${wide ? "pour-wide" : ""}`} aria-hidden="true" data-mirrored={mirrored ? "true" : undefined}>
      <span className="pour-back" />
      <span className="pour-front" />
    </span>
  );
}
