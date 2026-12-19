import {
  Amiri,
  Aref_Ruqaa,
  Bellefair,
  Bodoni_Moda,
  EB_Garamond,
  Familjen_Grotesk,
  Figtree,
  Frank_Ruhl_Libre,
  Gilda_Display,
  IBM_Plex_Sans_Arabic,
  IBM_Plex_Sans_Hebrew,
  Jost,
  Lateef,
  Marcellus,
  Marhey,
  Newsreader,
  Outfit,
  Readex_Pro,
  Reem_Kufi,
  Suez_One,
  Young_Serif,
} from "next/font/google";
import type { FontKey } from "@velours/shared";

/*
 * Every typeface a theme can use. Fonts are self-hosted by Next.js at build time (no request to a
 * font service from the visitor's browser). They are declared but not preloaded: a browser only
 * downloads the files for the faces the current theme and language actually use.
 */

const bodoni = Bodoni_Moda({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-bodoni", style: ["normal", "italic"] });
const bellefair = Bellefair({ display: "swap", preload: false, weight: "400", subsets: ["latin", "hebrew"], variable: "--f-bellefair" });
const youngSerif = Young_Serif({ display: "swap", preload: false, weight: "400", subsets: ["latin"], variable: "--f-young-serif" });
const gilda = Gilda_Display({ display: "swap", preload: false, weight: "400", subsets: ["latin"], variable: "--f-gilda" });
const marcellus = Marcellus({ display: "swap", preload: false, weight: "400", subsets: ["latin"], variable: "--f-marcellus" });
const familjen = Familjen_Grotesk({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-familjen" });
const jost = Jost({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-jost" });
const outfit = Outfit({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-outfit" });
const figtree = Figtree({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-figtree" });
const ebGaramond = EB_Garamond({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-eb-garamond", style: ["normal", "italic"] });
const newsreader = Newsreader({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-newsreader", style: ["normal", "italic"] });
const reemKufi = Reem_Kufi({ display: "swap", preload: false, subsets: ["arabic"], variable: "--f-reem-kufi" });
const amiri = Amiri({ display: "swap", preload: false, weight: ["400", "700"], subsets: ["arabic"], variable: "--f-amiri" });
const marhey = Marhey({ display: "swap", preload: false, subsets: ["arabic"], variable: "--f-marhey" });
const lateef = Lateef({ display: "swap", preload: false, weight: ["400", "600"], subsets: ["arabic"], variable: "--f-lateef" });
const arefRuqaa = Aref_Ruqaa({ display: "swap", preload: false, weight: ["400", "700"], subsets: ["arabic"], variable: "--f-aref-ruqaa" });
const readex = Readex_Pro({ display: "swap", preload: false, subsets: ["arabic", "latin"], variable: "--f-readex" });
const plexArabic = IBM_Plex_Sans_Arabic({ display: "swap", preload: false, weight: ["400", "500", "600"], subsets: ["arabic"], variable: "--f-plex-arabic" });
const frankRuhl = Frank_Ruhl_Libre({ display: "swap", preload: false, subsets: ["hebrew", "latin"], variable: "--f-frank-ruhl" });
const suezOne = Suez_One({ display: "swap", preload: false, weight: "400", subsets: ["hebrew"], variable: "--f-suez-one" });
const plexHebrew = IBM_Plex_Sans_Hebrew({ display: "swap", preload: false, weight: ["400", "500", "600"], subsets: ["hebrew", "latin"], variable: "--f-plex-hebrew" });

const FONTS: Record<FontKey, { variable: string; cssVar: string }> = {
  bodoni: { variable: bodoni.variable, cssVar: "--f-bodoni" },
  bellefair: { variable: bellefair.variable, cssVar: "--f-bellefair" },
  youngSerif: { variable: youngSerif.variable, cssVar: "--f-young-serif" },
  gilda: { variable: gilda.variable, cssVar: "--f-gilda" },
  marcellus: { variable: marcellus.variable, cssVar: "--f-marcellus" },
  familjen: { variable: familjen.variable, cssVar: "--f-familjen" },
  jost: { variable: jost.variable, cssVar: "--f-jost" },
  outfit: { variable: outfit.variable, cssVar: "--f-outfit" },
  figtree: { variable: figtree.variable, cssVar: "--f-figtree" },
  ebGaramond: { variable: ebGaramond.variable, cssVar: "--f-eb-garamond" },
  newsreader: { variable: newsreader.variable, cssVar: "--f-newsreader" },
  reemKufi: { variable: reemKufi.variable, cssVar: "--f-reem-kufi" },
  amiri: { variable: amiri.variable, cssVar: "--f-amiri" },
  marhey: { variable: marhey.variable, cssVar: "--f-marhey" },
  lateef: { variable: lateef.variable, cssVar: "--f-lateef" },
  arefRuqaa: { variable: arefRuqaa.variable, cssVar: "--f-aref-ruqaa" },
  readex: { variable: readex.variable, cssVar: "--f-readex" },
  plexArabic: { variable: plexArabic.variable, cssVar: "--f-plex-arabic" },
  frankRuhl: { variable: frankRuhl.variable, cssVar: "--f-frank-ruhl" },
  suezOne: { variable: suezOne.variable, cssVar: "--f-suez-one" },
  plexHebrew: { variable: plexHebrew.variable, cssVar: "--f-plex-hebrew" },
};

/** Class names that declare every font variable; set once on <html>. */
export const fontVariables = Object.values(FONTS)
  .map((f) => f.variable)
  .join(" ");

export function fontVar(key: FontKey): string {
  return `var(${FONTS[key].cssVar})`;
}
