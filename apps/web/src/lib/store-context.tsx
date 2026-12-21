"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { formatMoney, pickText, type Locale, type LocalizedText, type ThemeKey } from "@velours/shared";
import type { Messages } from "./messages";
import type { Mode, ThemeFaces } from "./theme-mode";

export interface StoreInfo {
  locale: Locale;
  m: Messages;
  currency: "ILS";
  demoMode: boolean;
  storeName: string;
  themeKey: ThemeKey;
  /** Light or dark, as the server drew the page. */
  mode: Mode;
  /** The theme's light and dark versions, when it has both. */
  faces: ThemeFaces | null;
  timezone: string;
  /** "VAT" in the visitor's language, when prices include or add tax. */
  taxLabel: string;
}

const Ctx = createContext<StoreInfo | null>(null);

export function useStore(): StoreInfo & {
  money: (minor: number) => string;
  text: (t: LocalizedText | null | undefined) => string;
  href: (path: string) => string;
} {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return useMemo(
    () => ({
      ...s,
      money: (minor: number) => formatMoney(minor, s.currency, s.locale),
      text: (t: LocalizedText | null | undefined) => pickText(t, s.locale),
      href: (path: string) => `/${s.locale}${path === "/" ? "" : path}`,
    }),
    [s],
  );
}

let browserClient: QueryClient | null = null;
function queryClient() {
  if (typeof window === "undefined") return new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  browserClient ??= new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } });
  return browserClient;
}

export function StoreProvider({ value, children }: { value: StoreInfo; children: ReactNode }) {
  return (
    <Ctx.Provider value={value}>
      <QueryClientProvider client={queryClient()}>{children}</QueryClientProvider>
    </Ctx.Provider>
  );
}
