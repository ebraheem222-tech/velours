import type { FontKey, Locale, ThemeDefinition } from "@velours/shared";
import { fontVar } from "./fonts";

const SANS: FontKey[] = ["familjen", "jost", "outfit", "figtree", "reemKufi", "elMessiri", "readex", "plexArabic", "plexHebrew", "marhey"];

/** The shekel sign is the device's own (globals.css), except in Hebrew, whose typefaces all have it at hand. */
const SIGNS = '"Velours Shekel", ';

function stack(key: FontKey, fallback: FontKey, signs = SIGNS): string {
  const generic = SANS.includes(key) ? "system-ui, sans-serif" : "Georgia, serif";
  return `${signs}${fontVar(key)}, ${fontVar(fallback)}, ${generic}`;
}

/**
 * How large each Arabic typeface really looks, measured at 100px from the width of a sentence and
 * the height of its bowls (Lateef draws about half the size of Readex). The factors bring them all
 * to the same apparent size, so changing the theme, or the typeface in the admin, never makes the
 * Arabic store unreadably small or shouting.
 */
const ARABIC_FIT: Partial<Record<FontKey, { text: number; display: number }>> = {
  readex: { text: 1, display: 0.86 },
  elMessiri: { text: 1.03, display: 0.92 },
  marhey: { text: 1.06, display: 0.95 },
  reemKufi: { text: 1.1, display: 0.96 },
  plexArabic: { text: 1.12, display: 1 },
  arefRuqaa: { text: 1.28, display: 1.16 },
  amiri: { text: 1.28, display: 1.16 },
  lateef: { text: 1.6, display: 1.46 },
};
/** Arabic words run wide at headline sizes; the hero's own clamp was set for Latin. */
const ARABIC_HERO = 0.82;

const SHADOWS: Record<ThemeDefinition["shadow"], string> = {
  none: "none",
  soft: "0 1px 2px rgb(40 20 10 / 0.06), 0 12px 32px -12px rgb(40 20 10 / 0.18)",
  deep: "0 2px 4px rgb(40 10 20 / 0.08), 0 28px 60px -24px rgb(40 10 20 / 0.35)",
  glow: "0 0 0 1px rgb(255 220 170 / 0.06), 0 30px 80px -30px rgb(207 168 98 / 0.35)",
};

/**
 * The theme as CSS custom properties. Everything visual in the storefront reads these variables, so
 * switching theme (or previewing a draft) swaps palette, type, shape and motion without new CSS.
 */
export function themeVariables(theme: ThemeDefinition, locale: Locale): Record<string, string> {
  const c = theme.colors;
  const f = theme.fonts;
  const display =
    locale === "ar" ? stack(f.displayArabic, f.displayLatin) : locale === "he" ? stack(f.displayHebrew, f.displayLatin, "") : stack(f.displayLatin, f.bodyLatin);
  const body = locale === "ar" ? stack(f.bodyArabic, f.bodyLatin) : locale === "he" ? stack(f.bodyHebrew, f.bodyLatin, "") : stack(f.bodyLatin, f.displayLatin);
  // Arabic and Hebrew are never letter-spaced, and Arabic needs taller lines for its ascenders.
  const tracking = locale === "en" ? `${theme.type.displayTracking}em` : "0em";
  const leading = locale === "ar" ? Math.max(theme.type.displayLineHeight + 0.28, 1.3) : locale === "he" ? theme.type.displayLineHeight + 0.08 : theme.type.displayLineHeight;
  const arabic = locale === "ar";
  const fitText = arabic ? (ARABIC_FIT[f.bodyArabic]?.text ?? 1) : 1;
  const fitDisplay = arabic ? (ARABIC_FIT[f.displayArabic]?.display ?? 1) : 1;
  return {
    "--fit-text": String(fitText),
    "--fit-display": String(fitDisplay),
    "--fit-hero": String(arabic ? Math.round(fitDisplay * ARABIC_HERO * 1000) / 1000 : 1),
    "--c-ground": c.ground,
    "--c-surface": c.surface,
    "--c-surface-alt": c.surfaceAlt,
    "--c-ink": c.ink,
    "--c-ink-muted": c.inkMuted,
    "--c-line": c.line,
    "--c-accent": c.accent,
    "--c-accent-ink": c.accentInk,
    "--c-highlight": c.highlight,
    "--ff-display": display,
    "--ff-body": body,
    "--display-weight": String((arabic && theme.type.displayWeightArabic) || theme.type.displayWeight),
    "--display-tracking": tracking,
    "--display-leading": String(leading),
    "--scale": String(theme.type.scale),
    "--r-control": `${theme.shape.control}px`,
    "--r-media": theme.shape.media >= 999 ? "999px" : `${theme.shape.media}px`,
    "--shadow-card": SHADOWS[theme.shadow],
    "--ease": cssEase(theme.motion.ease),
    "--dur": `${theme.motion.duration}s`,
  };
}

/** Closest CSS timing function to the theme's GSAP ease, for hover and focus transitions. */
function cssEase(gsapEase: string): string {
  if (gsapEase.startsWith("back")) return "cubic-bezier(0.34, 1.56, 0.64, 1)";
  if (gsapEase.startsWith("expo")) return "cubic-bezier(0.16, 1, 0.3, 1)";
  if (gsapEase.startsWith("sine")) return "cubic-bezier(0.61, 1, 0.88, 1)";
  if (gsapEase.startsWith("power4")) return "cubic-bezier(0.25, 1, 0.5, 1)";
  if (gsapEase.startsWith("power2")) return "cubic-bezier(0.33, 1, 0.68, 1)";
  return "cubic-bezier(0.22, 1, 0.36, 1)";
}

const block = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

/**
 * The page's theme, plus its light or dark counterpart when it has one. Both travel with the page,
 * so the visitor's switch between them is instant: it only changes the attributes on <html>.
 */
export function themeStyleTag(theme: ThemeDefinition, locale: Locale, other?: ThemeDefinition | null): string {
  const own = themeVariables(theme, locale);
  const css = `:root{${block(own)}}`;
  return other ? `${css}:root[data-theme="${other.key}"]{${block(themeVariables(other, locale))}}` : css;
}
