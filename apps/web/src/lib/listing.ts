import { ALLERGENS, isFlavour, type AllergenKey, type FlavourKey } from "@velours/shared";

/** The catalogue filters, read from a page's address so every filtered view can be shared and bookmarked. */
export interface ListingState {
  sort: "featured" | "newest" | "price_asc" | "price_desc" | "rating";
  flavour: FlavourKey | null;
  without: AllergenKey[];
  /** Highest price, in whole shekels. */
  max: number | null;
  page: number;
  q: string;
}

export const SORTS = ["featured", "newest", "price_asc", "price_desc", "rating"] as const;
export const PRICE_STEPS = [100, 200, 300, 500] as const;

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function readListing(sp: Params): ListingState {
  const sort = one(sp.sort);
  const flavour = one(sp.flavour);
  const max = Number.parseInt(one(sp.max), 10);
  const page = Number.parseInt(one(sp.page), 10);
  return {
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as ListingState["sort"]) : "featured",
    flavour: isFlavour(flavour) ? flavour : null,
    without: one(sp.without)
      .split(",")
      .filter((a): a is AllergenKey => (ALLERGENS as readonly string[]).includes(a)),
    max: Number.isFinite(max) && max > 0 ? max : null,
    page: Number.isFinite(page) && page > 1 ? Math.min(page, 500) : 1,
    q: one(sp.q).trim().slice(0, 80),
  };
}

/** The API query for a listing (prices go to the API in agorot). */
export function listingQuery(s: ListingState, base: Record<string, string>) {
  return {
    ...base,
    sort: s.sort,
    flavour: s.flavour ?? undefined,
    without: s.without.length ? s.without.join(",") : undefined,
    max: s.max ? s.max * 100 : undefined,
    page: s.page,
    pageSize: 24,
    q: s.q || undefined,
  };
}

/** The address of a listing with some filters changed. A changed filter starts again at page 1. */
export function listingHref(path: string, s: ListingState, change: Partial<ListingState>): string {
  const next = { ...s, ...change };
  if (!("page" in change)) next.page = 1;
  const p = new URLSearchParams();
  if (next.q) p.set("q", next.q);
  if (next.flavour) p.set("flavour", next.flavour);
  if (next.without.length) p.set("without", next.without.join(","));
  if (next.max) p.set("max", String(next.max));
  if (next.sort !== "featured") p.set("sort", next.sort);
  if (next.page > 1) p.set("page", String(next.page));
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export function activeFilterCount(s: ListingState): number {
  return (s.flavour ? 1 : 0) + s.without.length + (s.max ? 1 : 0);
}
