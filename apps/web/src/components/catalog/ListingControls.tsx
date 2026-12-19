"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ALLERGENS, ALLERGEN_NAMES, FLAVOURS, formatMoney, pickText, type AllergenKey } from "@velours/shared";
import { fmt } from "@/lib/fmt";
import { activeFilterCount, listingHref, PRICE_STEPS, SORTS, type ListingState } from "@/lib/listing";
import { useStore } from "@/lib/store-context";
import { IconClose } from "../Icons";
import { Sheet } from "../store/Sheet";

/** Sort menu, the filter panel and the list of active filters above a product grid. */
export function ListingControls({ state, total, flavours = true }: { state: ListingState; total: number; flavours?: boolean }) {
  const { m, locale } = useStore();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const go = (change: Partial<ListingState>) => start(() => router.replace(listingHref(path, state, change), { scroll: false }));
  const count = activeFilterCount(state);
  const sortLabel: Record<(typeof SORTS)[number], string> = {
    featured: m.shop.sortFeatured,
    newest: m.shop.sortNewest,
    price_asc: m.shop.sortPriceAsc,
    price_desc: m.shop.sortPriceDesc,
    rating: m.shop.sortRating,
  };
  const results = total === 1 ? m.shop.oneResult : fmt(m.shop.results, { n: total });
  const toggleAllergen = (a: AllergenKey) =>
    go({ without: state.without.includes(a) ? state.without.filter((x) => x !== a) : [...state.without, a] });
  const priceText = (n: number) => fmt(m.shop.priceUnder, { price: formatMoney(n * 100, "ILS", locale) });

  const chips: { key: string; label: string; clear: Partial<ListingState> }[] = [
    ...(state.flavour ? [{ key: "f", label: pickText(FLAVOURS.find((f) => f.key === state.flavour)!.name, locale), clear: { flavour: null } }] : []),
    ...state.without.map((a) => ({ key: a, label: `${m.shop.allergenFree}: ${pickText(ALLERGEN_NAMES[a], locale)}`, clear: { without: state.without.filter((x) => x !== a) } })),
    ...(state.max ? [{ key: "max", label: priceText(state.max), clear: { max: null } }] : []),
  ];

  return (
    <div className="listing-controls" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
          {m.shop.filters}
          {count ? <span className="badge static">{count}</span> : null}
        </button>
        <p className="small muted" aria-live="polite">
          {results}
        </p>
        <label className="ms-auto flex items-center gap-2 small">
          <span className="muted">{m.shop.sort}</span>
          <select className="select !w-auto !py-1.5 !text-sm" value={state.sort} onChange={(e) => go({ sort: e.target.value as ListingState["sort"] })}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {sortLabel[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {chips.length ? (
        <ul className="mt-4 flex flex-wrap items-center gap-2" aria-label={m.shop.filters}>
          {chips.map((c) => (
            <li key={c.key}>
              <button type="button" className="tag gap-1.5" onClick={() => go(c.clear)}>
                {c.label}
                <IconClose size={12} />
                <span className="sr-only">{m.common.remove}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="link small" onClick={() => go({ flavour: null, without: [], max: null })}>
              {m.shop.clear}
            </button>
          </li>
        </ul>
      ) : null}

      <Sheet open={open} onClose={() => setOpen(false)} side="end" label={m.shop.filters} closeLabel={m.common.close}>
        <div className="sheet-panel">
        <div className="sheet-scroll grid content-start gap-9">
          <h2 className="display t-3">{m.shop.filters}</h2>
          {flavours ? (
            <fieldset>
              <legend className="label mb-3">{m.shop.flavour}</legend>
              <div className="flex flex-wrap gap-2">
                {FLAVOURS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className="choice !py-1.5 !text-sm"
                    aria-pressed={state.flavour === f.key}
                    onClick={() => go({ flavour: state.flavour === f.key ? null : f.key })}
                  >
                    <span className="swatch" style={{ background: f.palette.base }} aria-hidden="true" />
                    {pickText(f.name, locale)}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <fieldset>
            <legend className="label mb-1">{m.shop.allergenFree}</legend>
            <p className="small muted mb-3">{m.shop.allergenNote}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {ALLERGENS.slice(0, 7).map((a) => (
                <label key={a} className="check">
                  <input type="checkbox" checked={state.without.includes(a)} onChange={() => toggleAllergen(a)} />
                  <span>{pickText(ALLERGEN_NAMES[a], locale)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label mb-3">{m.shop.price}</legend>
            <div className="grid gap-2">
              {[null, ...PRICE_STEPS].map((p) => (
                <label key={p ?? "any"} className="check">
                  <input type="radio" name="max" checked={state.max === p} onChange={() => go({ max: p })} />
                  <span>{p ? priceText(p) : m.shop.anyPrice}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="sheet-footer">
          <button type="button" className="btn btn-quiet" onClick={() => go({ flavour: null, without: [], max: null })} disabled={!count}>
            {m.shop.clear}
          </button>
          <button type="button" className="btn btn-primary flex-1" onClick={() => setOpen(false)}>
            {pending ? <span className="spinner" aria-hidden="true" /> : null}
            {fmt(m.shop.showResults, { n: total })}
          </button>
        </div>
        </div>
      </Sheet>
    </div>
  );
}
