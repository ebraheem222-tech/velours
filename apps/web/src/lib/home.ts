import { cache } from "react";
import type { Locale } from "@velours/shared";
import type { HomeCtx } from "@/components/home/Sections";
import { getBootstrap, getHome, getThemes } from "./server-api";
import { getMessages } from "./server-messages";
import type { HomeSectionData } from "./types";

/** The homepage's sections that are switched on, and what every section needs to be drawn. */
export const homeContext = cache(async (locale: Locale): Promise<{ ctx: HomeCtx; sections: HomeSectionData[] }> => {
  const [boot, home, m, { theme, other }] = await Promise.all([getBootstrap(locale), getHome(locale), getMessages(locale), getThemes(locale)]);
  const sections = home.sections.filter((s) => s.enabled);
  const hero = sections.find((s): s is Extract<HomeSectionData, { type: "hero" }> => s.type === "hero");
  const signature = sections.find((s): s is Extract<HomeSectionData, { type: "signature" }> => s.type === "signature");
  const ctx: HomeCtx = {
    locale,
    m,
    theme,
    other,
    boot,
    // The story shows how the bakery's signature cake is made, or the hero's when there is none.
    featured: signature?.product ?? hero?.featured ?? null,
    shown: [hero?.featured?.id, signature?.product?.id].filter((id) => id !== undefined),
  };
  return { ctx, sections };
});

/**
 * Sections drawn with the page itself: the opening scene, the one after it, and the film of a cake
 * being made (it is several screens tall, and the page's length depends on it). The others are
 * fetched when the visitor comes near them.
 */
export function drawnWithPage(s: HomeSectionData, index: number) {
  return index < 2 || s.type === "hero" || s.type === "story";
}
