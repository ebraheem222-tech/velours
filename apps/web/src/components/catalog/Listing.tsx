import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale, ThemeDefinition } from "@velours/shared";
import { fmt } from "@/lib/fmt";
import { listingHref, listingQuery, type ListingState } from "@/lib/listing";
import type { Messages } from "@/lib/messages";
import { apiGet } from "@/lib/server-api";
import type { Paged, ProductCard as Card } from "@/lib/types";
import { ProductCard } from "../store/ProductCard";
import { ListingControls } from "./ListingControls";

/**
 * A filtered, sorted and paged product grid. Everything lives in the address, so the server renders
 * each view and the browser's back button works as expected.
 */
export async function Listing({
  locale,
  m,
  theme,
  state,
  path,
  base,
  flavours = true,
  empty,
}: {
  locale: Locale;
  m: Messages;
  theme: ThemeDefinition;
  state: ListingState;
  /** The page's own address, without the locale (e.g. "/c/cheesecakes"). */
  path: string;
  /** Fixed API filters for this page (category, collection, type). */
  base: Record<string, string>;
  flavours?: boolean;
  empty?: ReactNode;
}) {
  const data = await apiGet<Paged<Card>>("/api/v1/products", { locale, query: listingQuery(state, base), revalidate: 30 });
  const full = `/${locale}${path}`;
  return (
    <div className="wrap">
      <ListingControls state={state} total={data.total} flavours={flavours} />
      {data.items.length ? (
        <ul className="product-grid mt-10" data-cards={theme.cards.grid}>
          {data.items.map((p, i) => (
            <li key={p.id}>
              <ProductCard product={p} locale={locale} m={m} variant={theme.cards.grid} priority={i < 4 && state.page === 1} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-state mt-10">
          <p className="display t-3">{m.shop.none}</p>
          <p className="muted mt-2">{m.shop.noneHint}</p>
          {empty}
        </div>
      )}
      {data.pages > 1 ? (
        <nav className="pager mt-16" aria-label={fmt(m.common.page, { n: state.page })}>
          {state.page > 1 ? (
            <Link className="btn btn-quiet btn-sm" href={listingHref(full, state, { page: state.page - 1 })} rel="prev">
              {m.common.previous}
            </Link>
          ) : (
            <span />
          )}
          <ol className="flex gap-1">
            {Array.from({ length: data.pages }, (_, i) => i + 1).map((n) => (
              <li key={n}>
                <Link className="pager-num" href={listingHref(full, state, { page: n })} aria-current={n === state.page ? "page" : undefined}>
                  {n}
                </Link>
              </li>
            ))}
          </ol>
          {state.page < data.pages ? (
            <Link className="btn btn-quiet btn-sm" href={listingHref(full, state, { page: state.page + 1 })} rel="next">
              {m.common.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
