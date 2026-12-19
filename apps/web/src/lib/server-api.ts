import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isThemeKey, resolveTheme, type Locale } from "@velours/shared";
import type { Bootstrap, HomeSectionData } from "./types";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4050";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

interface GetOptions {
  locale: Locale;
  /** Send the visitor's cookies (bag, account, staff preview). Responses are then never cached. */
  session?: boolean;
  query?: Record<string, string | number | undefined | null>;
  /** Seconds a public response may be reused. */
  revalidate?: number;
}

/** True while a staff member is previewing unpublished content (set by ?preview=1, see proxy.ts). */
export const isPreview = cache(async () => (await cookies()).get("vl_preview")?.value === "1");

export async function apiGet<T>(path: string, opts: GetOptions): Promise<T> {
  const url = new URL(path, API);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  const preview = await isPreview();
  const session = opts.session || preview;
  if (preview) url.searchParams.set("preview", "1");
  const h: Record<string, string> = { accept: "application/json", "x-locale": opts.locale };
  if (session) {
    const jar = await cookies();
    h.cookie = jar.toString();
    const fwd = (await headers()).get("x-forwarded-for");
    if (fwd) h["x-forwarded-for"] = fwd;
  }
  const res = await fetch(url, session ? { headers: h, cache: "no-store" } : { headers: h, next: { revalidate: opts.revalidate ?? 20 } });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(res.status, body?.error?.code ?? "error", body?.error?.message ?? res.statusText);
  }
  return (await res.json()) as T;
}

/** Like apiGet, but a 404 becomes null. */
export async function apiFind<T>(path: string, opts: GetOptions): Promise<T | null> {
  try {
    return await apiGet<T>(path, opts);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export const getBootstrap = cache((locale: Locale) => apiGet<Bootstrap>("/api/v1/bootstrap", { locale }));
export const getHome = cache((locale: Locale) => apiGet<{ sections: HomeSectionData[] }>("/api/v1/home", { locale }));

/**
 * The theme to draw the store in: the published one, or in development a theme chosen with
 * ?theme=<key> (see proxy.ts), so all six can be checked without publishing.
 */
export const getTheme = cache(async (locale: Locale) => {
  const boot = await getBootstrap(locale);
  if (process.env.NODE_ENV !== "production") {
    const dev = (await cookies()).get("vl_dev_theme")?.value;
    if (isThemeKey(dev) && dev !== boot.theme.key) return resolveTheme(dev);
  }
  return resolveTheme(boot.theme.key, boot.theme.overrides);
});

/** A content page written in the admin (about, FAQ, delivery, policies, weddings…). */
export const getPage = cache((slug: string, locale: Locale) => apiFind<import("@/components/content/PageBlocks").PageContent>(`/api/v1/pages/${slug}`, { locale, revalidate: 60 }));
