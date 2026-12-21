"use client";

import { contrastRatio, FONT_KEYS, FONT_SCRIPTS, THEME_KEYS, THEMES, type FontKey, type ThemeColors, type ThemeDoc, type ThemeFonts } from "@velours/shared";
import { Check, SelectField } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { fmt, useT, useText } from "@/lib/locale";
import { Panel } from "./parts";

const FONT_LABELS: Record<FontKey, string> = {
  bodoni: "Bodoni Moda",
  bellefair: "Bellefair",
  youngSerif: "Young Serif",
  gilda: "Gilda Display",
  marcellus: "Marcellus",
  familjen: "Familjen Grotesk",
  yeseva: "Yeseva One",
  jost: "Jost",
  outfit: "Outfit",
  figtree: "Figtree",
  ebGaramond: "EB Garamond",
  newsreader: "Newsreader",
  reemKufi: "Reem Kufi",
  elMessiri: "El Messiri",
  amiri: "Amiri",
  marhey: "Marhey",
  lateef: "Lateef",
  arefRuqaa: "Aref Ruqaa",
  readex: "Readex Pro",
  plexArabic: "IBM Plex Sans Arabic",
  frankRuhl: "Frank Ruhl Libre",
  suezOne: "Suez One",
  plexHebrew: "IBM Plex Sans Hebrew",
};
const COLOUR_KEYS = ["ground", "surface", "surfaceAlt", "ink", "inkMuted", "line", "accent", "accentInk", "highlight"] as const satisfies readonly (keyof ThemeColors)[];
const FONT_SLOTS = ["displayLatin", "bodyLatin", "displayArabic", "bodyArabic", "displayHebrew", "bodyHebrew"] as const satisfies readonly (keyof ThemeFonts)[];
const scriptOf = (slot: keyof ThemeFonts) => (slot.endsWith("Arabic") ? "arabic" : slot.endsWith("Hebrew") ? "hebrew" : "latin");

export function ThemeEditor({ doc, set }: { doc: ThemeDoc; set: (d: ThemeDoc) => void }) {
  const t = useT(contentT);
  const text = useText();
  const theme = THEMES[doc.key];
  const colours = doc.overrides?.colors ?? {};
  const fonts = doc.overrides?.fonts ?? {};
  const final = { ...theme.colors, ...colours } as ThemeColors;
  const setColour = (k: keyof ThemeColors, v: string | undefined) => {
    const next = { ...colours, [k]: v };
    if (v === undefined) delete next[k];
    set({ ...doc, overrides: { ...doc.overrides, colors: next } });
  };
  const setFont = (k: keyof ThemeFonts, v: string) => {
    const next = { ...fonts, [k]: v || undefined };
    if (!v) delete next[k];
    set({ ...doc, overrides: { ...doc.overrides, fonts: next } });
  };
  const textContrast = contrastRatio(final.ink, final.ground);
  const buttonContrast = contrastRatio(final.accentInk, final.accent);
  return (
    <div className="grid gap-5">
      <Panel title={t.chooseTheme}>
        <p className="small muted m-0">{t.themeIntro}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label={t.chooseTheme}>
          {THEME_KEYS.map((k) => {
            const th = THEMES[k];
            const on = doc.key === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                className="grid gap-2 rounded p-3 text-start"
                style={{ border: `${on ? 2 : 1}px solid ${on ? "var(--a-ink)" : "var(--a-line)"}`, background: "var(--a-sheet)", cursor: "pointer" }}
                onClick={() => set({ key: k, overrides: {} })}
              >
                <span className="flex overflow-hidden rounded" style={{ height: 44, border: "1px solid var(--a-line)" }} aria-hidden="true">
                  {(["ground", "surface", "ink", "accent", "highlight"] as const).map((c) => (
                    <span key={c} style={{ flex: c === "ground" ? 2 : 1, background: th.colors[c] }} />
                  ))}
                </span>
                <span className="flex items-baseline justify-between gap-2">
                  <strong>{text(th.name)}</strong>
                  <span className="tiny muted">{on ? t.chosen : th.mode === "dark" ? t.dark : t.light}</span>
                </span>
                <span className="small muted">{text(th.summary)}</span>
              </button>
            );
          })}
        </div>
      </Panel>
      <Panel title={t.colours}>
        <p className="hint m-0">{t.coloursHint}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {COLOUR_KEYS.map((k) => {
            const own = colours[k];
            return (
              <div key={k} className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label={t.colourNames[k]}
                  className="input"
                  style={{ width: 52, height: 36, padding: 2 }}
                  value={(own ?? theme.colors[k]).toLowerCase()}
                  onChange={(e) => setColour(k, e.target.value.toUpperCase())}
                />
                <Check label={t.colourNames[k]!} checked={Boolean(own)} onChange={(on) => setColour(k, on ? theme.colors[k] : undefined)} />
              </div>
            );
          })}
        </div>
        {textContrast < 4.5 ? <div className="notice notice-bad">{fmt(t.contrastLow, { ratio: textContrast.toFixed(1) })}</div> : null}
        {buttonContrast < 4.5 ? <div className="notice notice-bad">{fmt(t.buttonContrastLow, { ratio: buttonContrast.toFixed(1) })}</div> : null}
        <div className="flex flex-wrap items-center gap-4 rounded p-4" style={{ background: final.ground, color: final.ink, border: `1px solid ${final.line}` }} aria-hidden="true">
          <span style={{ fontSize: "1.25rem" }}>Velours</span>
          <span style={{ color: final.inkMuted }}>Aa أب אב</span>
          <span className="rounded px-3 py-1.5" style={{ background: final.accent, color: final.accentInk }}>
            Aa أب אב
          </span>
          <span style={{ color: final.highlight }}>●</span>
          <span className="rounded px-3 py-1.5" style={{ background: final.surface, border: `1px solid ${final.line}` }}>
            Aa
          </span>
        </div>
      </Panel>
      <Panel title={t.fonts}>
        <div className="grid gap-4 sm:grid-cols-2">
          {FONT_SLOTS.map((slot) => (
            <SelectField
              key={slot}
              label={t.fontNames[slot]!}
              value={fonts[slot] ?? ""}
              onChange={(v) => setFont(slot, v)}
              options={[
                { value: "", label: fmt(t.themeDefault, { name: FONT_LABELS[theme.fonts[slot]] }) },
                ...FONT_KEYS.filter((f) => FONT_SCRIPTS[f].includes(scriptOf(slot))).map((f) => ({ value: f, label: FONT_LABELS[f] })),
              ]}
            />
          ))}
        </div>
      </Panel>
    </div>
  );
}
