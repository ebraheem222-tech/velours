import {
  Amiri,
  Aref_Ruqaa,
  Bellefair,
  Bodoni_Moda,
  Dancing_Script,
  EB_Garamond,
  El_Messiri,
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
  Yeseva_One,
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
const yeseva = Yeseva_One({ display: "swap", preload: false, weight: "400", subsets: ["latin"], variable: "--f-yeseva" });
const jost = Jost({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-jost" });
const outfit = Outfit({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-outfit" });
const figtree = Figtree({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-figtree" });
const ebGaramond = EB_Garamond({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-eb-garamond", style: ["normal", "italic"] });
const newsreader = Newsreader({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-newsreader", style: ["normal", "italic"] });
const reemKufi = Reem_Kufi({ display: "swap", preload: false, subsets: ["arabic"], variable: "--f-reem-kufi" });
const elMessiri = El_Messiri({ display: "swap", preload: false, subsets: ["arabic"], variable: "--f-el-messiri" });
const amiri = Amiri({ display: "swap", preload: false, weight: ["400", "700"], subsets: ["arabic"], variable: "--f-amiri" });
const marhey = Marhey({ display: "swap", preload: false, subsets: ["arabic"], variable: "--f-marhey" });
const lateef = Lateef({ display: "swap", preload: false, weight: ["400", "600"], subsets: ["arabic"], variable: "--f-lateef" });
const arefRuqaa = Aref_Ruqaa({ display: "swap", preload: false, weight: ["400", "700"], subsets: ["arabic"], variable: "--f-aref-ruqaa" });
const readex = Readex_Pro({ display: "swap", preload: false, subsets: ["arabic", "latin"], variable: "--f-readex" });
const plexArabic = IBM_Plex_Sans_Arabic({ display: "swap", preload: false, weight: ["400", "500", "600"], subsets: ["arabic"], variable: "--f-plex-arabic" });
const frankRuhl = Frank_Ruhl_Libre({ display: "swap", preload: false, subsets: ["hebrew", "latin"], variable: "--f-frank-ruhl" });
const suezOne = Suez_One({ display: "swap", preload: false, weight: "400", subsets: ["hebrew"], variable: "--f-suez-one" });
const plexHebrew = IBM_Plex_Sans_Hebrew({ display: "swap", preload: false, weight: ["400", "500", "600"], subsets: ["hebrew", "latin"], variable: "--f-plex-hebrew" });

const FONTS: Record<FontKey, { variable: string; cssVar: string; family: string }> = {
  bodoni: { variable: bodoni.variable, cssVar: "--f-bodoni", family: bodoni.style.fontFamily },
  bellefair: { variable: bellefair.variable, cssVar: "--f-bellefair", family: bellefair.style.fontFamily },
  youngSerif: { variable: youngSerif.variable, cssVar: "--f-young-serif", family: youngSerif.style.fontFamily },
  gilda: { variable: gilda.variable, cssVar: "--f-gilda", family: gilda.style.fontFamily },
  marcellus: { variable: marcellus.variable, cssVar: "--f-marcellus", family: marcellus.style.fontFamily },
  familjen: { variable: familjen.variable, cssVar: "--f-familjen", family: familjen.style.fontFamily },
  yeseva: { variable: yeseva.variable, cssVar: "--f-yeseva", family: yeseva.style.fontFamily },
  jost: { variable: jost.variable, cssVar: "--f-jost", family: jost.style.fontFamily },
  outfit: { variable: outfit.variable, cssVar: "--f-outfit", family: outfit.style.fontFamily },
  figtree: { variable: figtree.variable, cssVar: "--f-figtree", family: figtree.style.fontFamily },
  ebGaramond: { variable: ebGaramond.variable, cssVar: "--f-eb-garamond", family: ebGaramond.style.fontFamily },
  newsreader: { variable: newsreader.variable, cssVar: "--f-newsreader", family: newsreader.style.fontFamily },
  reemKufi: { variable: reemKufi.variable, cssVar: "--f-reem-kufi", family: reemKufi.style.fontFamily },
  elMessiri: { variable: elMessiri.variable, cssVar: "--f-el-messiri", family: elMessiri.style.fontFamily },
  amiri: { variable: amiri.variable, cssVar: "--f-amiri", family: amiri.style.fontFamily },
  marhey: { variable: marhey.variable, cssVar: "--f-marhey", family: marhey.style.fontFamily },
  lateef: { variable: lateef.variable, cssVar: "--f-lateef", family: lateef.style.fontFamily },
  arefRuqaa: { variable: arefRuqaa.variable, cssVar: "--f-aref-ruqaa", family: arefRuqaa.style.fontFamily },
  readex: { variable: readex.variable, cssVar: "--f-readex", family: readex.style.fontFamily },
  plexArabic: { variable: plexArabic.variable, cssVar: "--f-plex-arabic", family: plexArabic.style.fontFamily },
  frankRuhl: { variable: frankRuhl.variable, cssVar: "--f-frank-ruhl", family: frankRuhl.style.fontFamily },
  suezOne: { variable: suezOne.variable, cssVar: "--f-suez-one", family: suezOne.style.fontFamily },
  plexHebrew: { variable: plexHebrew.variable, cssVar: "--f-plex-hebrew", family: plexHebrew.style.fontFamily },
};

/*
 * Two Arabic typefaces also come as small files of the store's own (fonts/arabic, made by
 * scripts/arabic-fonts.py): the letters, spaces, digits and punctuation of an Arabic line, a third of
 * what Google's files weigh together. They stand first in the list. The full typeface follows for
 * everything else, such as an English word in the line, and is fetched only by a page that has it.
 */
const SMALL: Partial<Record<FontKey, string>> = { elMessiri: "Velours Messiri", readex: "Velours Readex" };

/** Handwriting for a message piped on a cake in Latin letters (CakeWriting.tsx); not a theme font. */
const piping = Dancing_Script({ display: "swap", preload: false, subsets: ["latin"], variable: "--f-piping" });

/** Class names that declare every font variable; set once on <html>. */
export const fontVariables = [...Object.values(FONTS).map((f) => f.variable), piping.variable].join(" ");

export function fontVar(key: FontKey): string {
  const small = SMALL[key];
  return `${small ? `"${small}", ` : ""}var(${FONTS[key].cssVar})`;
}

/** The name of the typeface's first file in the built stylesheet. */
export function fontFamily(key: FontKey): string {
  return SMALL[key] ?? FONTS[key].family.split(",")[0]!.replace(/["']/g, "").trim();
}
