import { avifUrl } from "../Art";
import { LiveCurtain } from "./LiveCurtain";
import { Primer } from "./Primer";
import drapeNoir from "@/styles/theatre/drape-noir.webp";
import drapeNoirSmall from "@/styles/theatre/drape-noir-s.webp";
import drapeRose from "@/styles/theatre/drape-rose.webp";
import drapeRoseSmall from "@/styles/theatre/drape-rose-s.webp";
import podiumDark from "@/styles/theatre/podium-dark.avif";
import podiumDarkSmall from "@/styles/theatre/podium-dark-s.avif";
import podiumLight from "@/styles/theatre/podium-light.avif";
import podiumLightSmall from "@/styles/theatre/podium-light-s.avif";

/**
 * The stage: beams of light, the curtain that parts when the page opens, the drapes tied back at the
 * sides and the swags above. The curtain is live cloth where the browser can draw it (cloth.ts);
 * otherwise still satin, drawn by scripts/draw-drapes.mjs.
 */
export function TheatreSet({ dark }: { dark?: boolean }) {
  return (
    <div className="th-set" aria-hidden="true">
      {/* The first screen's largest picture, the podium, at once: the AVIF its picture offers first
          (components/motion/Scenery.tsx). A browser without AVIF skips these two and takes the WebP the
          picture offers next. The drapes are named in the stylesheet, which the browser reads late. */}
      <link rel="preload" as="image" type="image/avif" href={avifUrl(dark ? podiumDarkSmall : podiumLightSmall)} media="(max-width: 767px)" fetchPriority="high" />
      <link rel="preload" as="image" type="image/avif" href={avifUrl(dark ? podiumDark : podiumLight)} media="(min-width: 768px)" fetchPriority="high" />
      <link rel="preload" as="image" type="image/webp" href={(dark ? drapeNoirSmall : drapeRoseSmall).src} media="(max-width: 767px)" />
      <link rel="preload" as="image" type="image/webp" href={(dark ? drapeNoir : drapeRose).src} media="(min-width: 768px)" />
      <span className="th-beam th-beam-a" />
      <span className="th-beam th-beam-b" />
      <span className="th-curtain th-curtain-start" />
      <span className="th-curtain th-curtain-end" />
      <span className="th-drape th-drape-start" />
      <span className="th-drape th-drape-end" />
      <LiveCurtain />
      <Primer />
      <span className="th-swag" />
    </div>
  );
}
