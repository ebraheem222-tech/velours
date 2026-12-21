import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { preload } from "react-dom";
import type { FontKey, Locale, ThemeDefinition } from "@velours/shared";
import { fontFamily } from "./fonts";

/*
 * Without help, a browser finds a page's typefaces only after it has read the stylesheet, so text
 * first shows in a system font and then jumps. This finds the file of the headline's typeface in the
 * built stylesheet and asks for it in the page's first bytes. On a slow phone every file asked for
 * this early holds back the stylesheet, so it is only that one, except in Arabic: system Arabic is
 * so much narrower or wider than the store's that lines wrap differently, and the page would move
 * when the text typeface arrives. There both are asked for.
 *
 * The page paints once these files are in, so their size counts: the Arabic ones are cut to what an
 * Arabic line needs (scripts/arabic-fonts.py). Asking for them at low priority was tried (21 December
 * 2026) and measured no faster in any language; not asking for them paints Arabic sooner on a slow
 * phone, but its lines move when they arrive (CLS 0.07).
 */

type Script = "arabic" | "hebrew" | "latin";
interface Face {
  family: string;
  script: Script | null;
  weight: string;
  url: string;
}

let faces: Face[] | null = null;

function scriptOf(range: string): Script | null {
  if (/U\+(6\?\?|600|0600)/i.test(range)) return "arabic";
  if (/U\+(5\?\?|59[01]|0590)/i.test(range)) return "hebrew";
  if (/U\+(\?\?|0-FF|0000-00FF)/i.test(range)) return "latin";
  return null;
}

function readFaces(): Face[] {
  const out: Face[] = [];
  const dir = path.join(/* turbopackIgnore: true */ process.cwd(), ".next", "static", "chunks");
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".css")) continue;
    const css = readFileSync(path.join(dir, file), "utf8");
    for (const [, body] of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
      const url = /url\((?:"|')?\.\.\/(media\/[^"')]+\.woff2)/.exec(body!)?.[1];
      const family = /font-family:\s*["']?([^;"']+)/.exec(body!)?.[1]?.trim();
      if (!url || !family) continue;
      out.push({ family, url: `/_next/static/${url}`, weight: /font-weight:\s*([^;]+)/.exec(body!)?.[1] ?? "400", script: scriptOf(/unicode-range:\s*([^;]+)/.exec(body!)?.[1] ?? "") });
    }
  }
  return out;
}

function find(key: FontKey, script: Script, weight: number): string | undefined {
  const family = fontFamily(key);
  const all = faces!.filter((f) => f.family === family && f.script === script);
  // A variable face lists a range ("400 700"); fixed faces have one file per weight.
  return (all.find((f) => f.weight.includes(" ")) ?? all.find((f) => Number(f.weight) === weight) ?? all[0])?.url;
}

export function preloadThemeFonts(theme: ThemeDefinition, locale: Locale) {
  if (process.env.NODE_ENV !== "production") return;
  try {
    faces ??= readFaces();
  } catch {
    faces = []; // the stylesheet is elsewhere: text still loads, only a little later
  }
  const f = theme.fonts;
  const [script, display]: [Script, FontKey] = locale === "ar" ? ["arabic", f.displayArabic] : locale === "he" ? ["hebrew", f.displayHebrew] : ["latin", f.displayLatin];
  const weight = (locale === "ar" && theme.type.displayWeightArabic) || theme.type.displayWeight;
  const urls = [find(display, script, weight), locale === "ar" ? find(f.bodyArabic, "arabic", 400) : undefined];
  for (const url of new Set(urls)) if (url) preload(url, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
}
