import { describe, expect, it } from "vitest";
import { THEMES, THEME_KEYS } from "./themes";

// WCAG 2.2 contrast: 4.5:1 for normal text. Every theme's text colours must pass on the surfaces
// they are used on; the accent doubles as link and hover text, so it must pass on the page too.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe.each(THEME_KEYS)("theme %s", (key) => {
  const c = THEMES[key].colors;
  it.each([
    ["text on the page", c.ink, c.ground],
    ["text on panels", c.ink, c.surface],
    ["text on raised panels", c.ink, c.surfaceAlt],
    ["secondary text on the page", c.inkMuted, c.ground],
    ["secondary text on panels", c.inkMuted, c.surface],
    ["button text on the button", c.accentInk, c.accent],
    ["links on the page", c.accent, c.ground],
    ["links on panels", c.accent, c.surface],
  ])("%s reads at 4.5:1 or more", (_label, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
