"use client";

import { useMemo, useState } from "react";
import { LOCALES, type Locale, type LocalizedText, type WordsDoc } from "@velours/shared";
import { STORE_TEXT, storeTextAt, storeTextKeys } from "@velours/shared/store-text";
import { Tag } from "@/components/ui";
import { common } from "@/i18n/common";
import { scenesT } from "@/i18n/scenes";
import { fmt, useLocale, useT } from "@/lib/locale";

const DIR: Record<Locale, "rtl" | "ltr"> = { ar: "rtl", he: "rtl", en: "ltr" };
const SHOWN = 150;

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[0]);

/**
 * Every text of the storefront's interface, grouped as the store uses them, with a box for the
 * bakery's own wording in each language. Only what the bakery types is saved; an empty box keeps
 * the built-in text, which stays visible beside it.
 */
export function WordsEditor({ doc, set }: { doc: WordsDoc; set: (d: WordsDoc) => void }) {
  const t = useT(scenesT);
  const c = useT(common);
  const adminLocale = useLocale();
  const [lang, setLang] = useState<Locale>(adminLocale);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  const [open, setOpen] = useState<string>("common");
  const keys = useMemo(() => storeTextKeys(), []);
  const overrides = doc.overrides;
  const own = (key: string) => overrides[key]?.[lang] ?? "";

  const write = (key: string, value: string) => {
    const text: LocalizedText = { ...(overrides[key] ?? {}) };
    if (value.trim()) text[lang] = value;
    else delete text[lang];
    const next = { ...overrides };
    if (Object.values(text).some(Boolean)) next[key] = text;
    else delete next[key];
    set({ overrides: next });
  };

  const q = query.trim().toLowerCase();
  const matches = keys.filter((key) => {
    if (only && !own(key)) return false;
    if (!q) return true;
    const base = storeTextAt(STORE_TEXT[lang], key) ?? "";
    return key.toLowerCase().includes(q) || base.toLowerCase().includes(q) || own(key).toLowerCase().includes(q);
  });
  const groups = new Map<string, string[]>();
  for (const key of matches) {
    const g = key.split(".")[0]!;
    groups.set(g, [...(groups.get(g) ?? []), key]);
  }
  const changed = keys.filter((k) => own(k)).length;
  const langName: Record<Locale, string> = { ar: c.words.arabic, he: c.words.hebrew, en: c.words.english };
  const flat = Boolean(q) || only;

  const row = (key: string) => {
    const base = storeTextAt(STORE_TEXT[lang], key) ?? "";
    const value = own(key);
    const missing = value ? placeholders(base).filter((p) => !value.includes(p)) : [];
    const long = base.length > 70 || value.length > 70;
    return (
      <div key={key} className="word-row" data-changed={value ? true : undefined}>
        <code className="word-key" dir="ltr">
          {key.split(".").slice(1).join(".")}
        </code>
        <div className="word-base" dir={DIR[lang]} lang={lang}>
          <span className="tiny muted">{t.builtIn}: </span>
          {base}
        </div>
        <div className="word-edit">
          {long ? (
            <textarea className="textarea" rows={2} dir={DIR[lang]} lang={lang} value={value} placeholder={base} maxLength={1200} aria-label={`${key} (${langName[lang]})`} onChange={(e) => write(key, e.target.value)} />
          ) : (
            <input className="input" dir={DIR[lang]} lang={lang} value={value} placeholder={base} maxLength={1200} aria-label={`${key} (${langName[lang]})`} onChange={(e) => write(key, e.target.value)} />
          )}
          {value ? (
            <button type="button" className="btn btn-small btn-ghost" title={t.reset} aria-label={`${t.reset}: ${key}`} onClick={() => write(key, "")}>
              ↺
            </button>
          ) : null}
        </div>
        {missing.length ? <p className="err m-0 tiny">{missing.map((p) => fmt(t.missingPlaceholder, { name: p })).join(" ")}</p> : null}
      </div>
    );
  };

  return (
    <section className="sheet sheet-pad grid gap-4">
      <div className="words-tools">
        <input className="input" type="search" placeholder={t.search} aria-label={t.search} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="choice" role="radiogroup" aria-label={t.language}>
          {LOCALES.map((l) => (
            <label key={l} className="choice-item" data-on={l === lang || undefined}>
              <input type="radio" checked={l === lang} onChange={() => setLang(l)} />
              <span>{langName[l]}</span>
            </label>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
          <span>{t.onlyChanged}</span>
        </label>
        <Tag tone={changed ? "warn" : undefined}>{fmt(t.changedCount, { n: changed })}</Tag>
      </div>
      <p className="hint m-0">{t.placeholders}</p>
      {matches.length === 0 ? <p className="muted m-0">{t.noMatches}</p> : null}
      {flat ? (
        <div className="grid gap-2">{matches.slice(0, SHOWN).map(row)}</div>
      ) : (
        <div className="grid gap-2">
          {[...groups.entries()].map(([g, list]) => {
            const mine = list.filter((k) => own(k)).length;
            const isOpen = open === g;
            return (
              <div key={g} className="word-group">
                <button type="button" className="word-group-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : g)}>
                  <span className="font-medium">{t.groups[g] ?? g}</span>
                  <span className="flex items-center gap-2 small muted">
                    {mine ? <Tag tone="warn">{fmt(t.changedCount, { n: mine })}</Tag> : null}
                    <span className="num">{list.length}</span>
                    <span aria-hidden="true">{isOpen ? "−" : "+"}</span>
                  </span>
                </button>
                {isOpen ? <div className="grid gap-2 p-3 pt-0">{list.map(row)}</div> : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
