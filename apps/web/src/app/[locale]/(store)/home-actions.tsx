"use server";

import type { ReactNode } from "react";
import { isLocale } from "@velours/shared";
import { HomeSection } from "@/components/home/HomeSection";
import { homeContext } from "@/lib/home";

/**
 * Homepage sections the visitor is coming near, drawn on the server and sent as they are needed:
 * the page arrives with what is on the first screen only. Ids that are not sections of the
 * homepage give nothing.
 */
export async function loadHomeSections(locale: string, ids: string[]): Promise<Record<string, ReactNode>> {
  if (!isLocale(locale) || !Array.isArray(ids)) return {};
  const wanted = new Set(ids.filter((id) => typeof id === "string" && id.length <= 40).slice(0, 12));
  const { ctx, sections } = await homeContext(locale);
  const out: Record<string, ReactNode> = {};
  for (const s of sections) if (wanted.has(s.id)) out[s.id] = <HomeSection s={s} ctx={ctx} />;
  return out;
}
