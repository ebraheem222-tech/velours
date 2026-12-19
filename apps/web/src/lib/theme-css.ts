import type { FontKey, Locale, ThemeDefinition } from "@velours/shared";
import { fontVar } from "./fonts";

const SANS: FontKey[] = ["familjen", "jost", "outfit", "figtree", "reemKufi", "readex", "plexArabic", "plexHebrew", "marhey"];

function stack(key: FontKey, fallback: FontKey): string {
  const generic = SANS.includes(key) ? "system-ui, sans-serif" : "Georgia, serif";
  return `${fontVar(key)}, ${fontVar(fallback)}, ${generic}`;
}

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
    locale === "ar" ? stack(f.displayArabic, f.displayLatin) : locale === "he" ? stack(f.displayHebrew, f.displayLatin) : stack(f.displayLatin, f.bodyLatin);
  const body = locale === "ar" ? stack(f.bodyArabic, f.bodyLatin) : locale === "he" ? stack(f.bodyHebrew, f.bodyLatin) : stack(f.bodyLatin, f.displayLatin);
  // Arabic and Hebrew are never letter-spaced, and Arabic needs taller lines for its ascenders.
  const tracking = locale === "en" ? `${theme.type.displayTracking}em` : "0em";
  const leading = locale === "ar" ? Math.max(theme.type.displayLineHeight + 0.28, 1.3) : locale === "he" ? theme.type.displayLineHeight + 0.08 : theme.type.displayLineHeight;
  return {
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
    "--display-weight": String(theme.type.displayWeight),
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

export function themeStyleTag(theme: ThemeDefinition, locale: Locale): string {
  const vars = themeVariables(theme, locale);
  return `:root{${Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")}}`;
}
