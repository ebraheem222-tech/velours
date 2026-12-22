"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Thumb } from "@/components/Media";
import { ErrorBox, Spinner } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";
import type { Inside } from "@/lib/product-form";
import { Card, Stepper } from "./parts";
import type { ProductForm } from "./useProductForm";

/** What a gift holds, picked from the store's own products. */
export function GiftContents({ form }: { form: ProductForm }) {
  const t = useT(productsT);
  const text = useText();
  const locale = useLocale();
  const { f, set, edit, insideById, know, bring, loaded } = form;
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(id);
  }, [typed]);
  const found = useQuery({
    queryKey: ["products", "inside", q],
    queryFn: () => api<{ items: Inside[] }>("/admin/products", { query: { q, pageSize: 60 } }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  // A gift inside a gift, a cake somebody still has to design or a card with money on it cannot be packed.
  const choices = (found.data?.items ?? []).filter((p) => p.id !== loaded?.id && p.status !== "ARCHIVED" && (p.type === "STANDARD" || p.type === "APPETIZER") && !f.bundleItems.some((b) => b.productId === p.id));
  const setQty = (id: string, n: number) => edit((p) => ({ ...p, bundleItems: n < 1 ? p.bundleItems.filter((b) => b.productId !== id) : p.bundleItems.map((b) => (b.productId === id ? { ...b, quantity: n } : b)) }));
  const worth = f.bundleItems.reduce((s, b) => s + (insideById[b.productId]?.basePriceMinor ?? 0) * b.quantity, 0);

  return (
    <Card title={t.contents} hint={t.contentsHint}>
      {f.bundleItems.length ? (
        <div>
          <ul className="pf-inbox" aria-label={t.inGift}>
            {f.bundleItems.map((b) => {
              const p = insideById[b.productId];
              const name = p ? text(p.name) : "…";
              return (
                <li key={b.productId}>
                  <Thumb media={p?.image} size={44} />
                  <span className="pf-grow">{name}</span>
                  <Stepper value={b.quantity} onChange={(n) => setQty(b.productId, n)} less={fmt(t.less, { name })} more={fmt(t.more, { name })} />
                </li>
              );
            })}
          </ul>
          <p className="small muted m-0 mt-2 num">{fmt(t.worth, { price: money(worth, locale) })}</p>
        </div>
      ) : null}
      <input className="input" type="search" value={typed} placeholder={t.searchProducts} aria-label={t.searchProducts} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
      {found.error ? (
        <ErrorBox error={found.error} retry={() => void found.refetch()} />
      ) : found.isLoading ? (
        <Spinner />
      ) : choices.length ? (
        <ul className="pf-finds">
          {choices.slice(0, 30).map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={f.bundleItems.length >= 20}
                onClick={() => {
                  know(p);
                  set("bundleItems", [...f.bundleItems, { productId: p.id, quantity: 1 }]);
                  bring(p.allergens, p.mayContain ?? []);
                }}
              >
                <Thumb media={p.image} size={44} />
                <span className="pf-grow">
                  {text(p.name)}
                  <span className="tiny muted num block">{money(p.basePriceMinor, locale)}</span>
                </span>
                <span className="pf-plus" aria-hidden="true">
                  +
                </span>
                <span className="sr-only">{t.addToGift}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted m-0">{t.nothingFound}</p>
      )}
      <p className="hint m-0">{t.card}</p>
    </Card>
  );
}
