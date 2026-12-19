import type { Db } from "../../lib/db";

export type ActivePromotion = { kind: string; value: number; targetIds: string[]; banner: unknown; name: unknown; endsAt: Date | null };

export async function activePromotions(db: Db, now: Date): Promise<ActivePromotion[]> {
  return db.promotion.findMany({
    where: {
      isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    select: { kind: true, value: true, targetIds: true, banner: true, name: true, endsAt: true },
  });
}

export function discountFor(
  product: { id: string; categoryId: string | null; collections?: { collectionId: string }[] },
  promos: ActivePromotion[],
): number {
  let best = 0;
  for (const p of promos) {
    const hit =
      (p.kind === "PERCENT_PRODUCTS" && p.targetIds.includes(product.id)) ||
      (p.kind === "PERCENT_CATEGORY" && product.categoryId !== null && p.targetIds.includes(product.categoryId)) ||
      (p.kind === "PERCENT_COLLECTION" && (product.collections ?? []).some((c) => p.targetIds.includes(c.collectionId)));
    if (hit) best = Math.max(best, Math.min(90, p.value));
  }
  return best;
}
