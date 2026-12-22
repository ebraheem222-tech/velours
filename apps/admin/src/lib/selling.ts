import type { Form, Variant } from "./product-form";
import type { Way } from "./product-kinds";

/*
 * Going from one way of selling to another (one price, by size, by the box) and back. Nothing that is
 * hidden is ever saved, and nothing that was written is lost: what a way had is put on a shelf when it
 * is left, empty fields included, and is taken from there when it is chosen again.
 */

type Held = Pick<Form, "variants" | "basePriceMinor" | "compareAtMinor" | "stockQty">;
export type Shelf = Partial<Record<Way, Held>> & {
  /** The way that was left last with something chosen in it. */
  last?: Way;
  /** The one price worked out from the sizes: nobody has written it yet. */
  given?: number;
};
export type Sold = { form: Form; shelf: Shelf };

const NOTHING: Held = { variants: [], basePriceMinor: 0, compareAtMinor: null, stockQty: null };
const hold = (p: Form): Held => ({ variants: p.variants, basePriceMinor: p.basePriceMinor, compareAtMinor: p.compareAtMinor, stockQty: p.stockQty });
const worth = (h: Held | undefined) => Boolean(h && (h.basePriceMinor || h.compareAtMinor || h.stockQty !== null));

export function changeWay(p: Form, from: Way, to: Way, before: Shelf): Sold {
  if (from === to) return { form: p, shelf: before };
  const shelf = { ...before };
  // A way whose sizes were all taken away keeps what it had before that.
  if (from === "one" || p.variants.length || !shelf[from]) shelf[from] = hold(p);
  if (from === "one" ? worth(hold(p)) && !(shelf.last && p.basePriceMinor === shelf.given) : p.variants.length) shelf.last = from;
  const mine = shelf[to];
  if (to !== "one") return { form: { ...p, ...(mine?.variants.length ? mine : NOTHING) }, shelf };
  const left = shelf[from]!;
  const first = p.variants.find((v) => v.isActive && v.priceMinor > 0);
  const price = mine?.basePriceMinor || first?.priceMinor || left.basePriceMinor;
  if (!mine?.basePriceMinor) shelf.given = price;
  return {
    form: {
      ...p,
      variants: [],
      basePriceMinor: price,
      compareAtMinor: mine ? mine.compareAtMinor : left.compareAtMinor,
      // The count of several sizes together is not known to be the count of the one there is now.
      stockQty: mine ? mine.stockQty : p.variants.length === 1 ? p.variants[0]!.stockQty : p.variants.length ? null : left.stockQty,
    },
    shelf,
  };
}

/** New sizes for this way. The first one takes the price and the count written before there were any. */
export function changeSizes(p: Form, way: Way, list: Variant[], shelf: Shelf): Sold {
  if (!list.length) {
    const last = p.variants.find((v) => v.priceMinor > 0);
    const held: Held = { ...hold(p), variants: [], basePriceMinor: last?.priceMinor || p.basePriceMinor, stockQty: p.variants.length === 1 ? p.variants[0]!.stockQty : null };
    return { form: { ...p, ...NOTHING }, shelf: p.variants.length ? { ...shelf, [way]: held } : shelf };
  }
  if (p.variants.length) return { form: { ...p, variants: list }, shelf };
  const had = shelf[way];
  const [one] = list;
  const first = { ...one!, priceMinor: one!.priceMinor || p.basePriceMinor || had?.basePriceMinor || shelf.one?.basePriceMinor || 0, stockQty: one!.stockQty ?? p.stockQty ?? had?.stockQty ?? shelf.one?.stockQty ?? null };
  return { form: { ...p, variants: list.length === 1 ? [first] : list, compareAtMinor: p.compareAtMinor ?? had?.compareAtMinor ?? null, stockQty: null }, shelf };
}

const nothingIn = (p: Form, way: Way) => way !== "one" && !p.variants.length;

/** Another way was looked at and nothing chosen in it: kept out of the store, the product keeps what it had. */
export const asBefore = (p: Form, way: Way, shelf: Shelf): Form => (nothingIn(p, way) && shelf.last && shelf.last !== way ? { ...p, ...shelf[shelf.last] } : p);

/** The way a form without ways of selling should show, when this one has nothing in it but there is something on the shelf. */
export function wayToShow(p: Form, way: Way, shelf: Shelf): Way | null {
  if (!nothingIn(p, way)) return null;
  if (shelf.last && shelf.last !== way) return shelf.last;
  return worth(shelf[way]) ? "one" : null;
}
