"use client";

import { createContext, useContext } from "react";
import { pickText, type Locale, type LocalizedText } from "@velours/shared";

const Ctx = createContext<Locale>("en");
export const LocaleProvider = Ctx.Provider;
export const useLocale = () => useContext(Ctx);

/** A section of translations: the same keys in each language. */
export function tri<T>(x: { en: T; ar: NoInfer<T>; he: NoInfer<T> }) {
  return x;
}

export function useT<T>(section: { en: T; ar: T; he: T }): T {
  return section[useContext(Ctx)];
}

export function useText() {
  const l = useContext(Ctx);
  return (t: LocalizedText | null | undefined) => pickText(t, l) || pickText(t, "en") || pickText(t, "ar") || pickText(t, "he");
}

/** Fills {name} placeholders. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Joins short labels with the comma each language uses ("،" in Arabic). */
export function useJoin() {
  const locale = useContext(Ctx);
  return (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(locale === "ar" ? "، " : ", ");
}
