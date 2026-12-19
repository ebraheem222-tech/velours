import { allTexts, FLAVOURS, type LocalizedText } from "@velours/shared";
import type { Db, Tx } from "../../lib/db";

/** Text the search box matches against: names, subtitles and flavours in every language. */
export function productSearchText(p: {
  slug: string;
  name: unknown;
  subtitle?: unknown;
  flavours?: string[];
  categoryName?: unknown;
}): string {
  const flavourNames = (p.flavours ?? []).map((k) => FLAVOURS.find((f) => f.key === k)?.name).filter(Boolean) as LocalizedText[];
  return [
    p.slug.replace(/-/g, " "),
    allTexts(p.name as LocalizedText, p.subtitle as LocalizedText | null, p.categoryName as LocalizedText | null, ...flavourNames),
  ]
    .join(" \n ")
    .toLowerCase()
    .slice(0, 4000);
}

export async function refreshSearchText(db: Db | Tx, productId: string) {
  const p = await db.product.findUnique({ where: { id: productId }, include: { category: { select: { name: true } } } });
  if (!p) return;
  await db.product.update({
    where: { id: productId },
    data: { searchText: productSearchText({ ...p, categoryName: p.category?.name }) },
  });
}
