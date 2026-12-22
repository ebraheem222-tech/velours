"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { Thumb, type Media } from "@/components/Media";
import { AddButtons } from "@/components/products/KindPicker";
import { Empty, ErrorBox, Loading, PageHead, Pager, Tag, toast, useCan, useErrorText } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { productsT } from "@/i18n/products";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";
import { KINDS, type Kind } from "@/lib/product-kinds";
import { common } from "@/i18n/common";

interface Row {
  id: string;
  slug: string;
  type: string;
  status: string;
  name: LocalizedText;
  category: LocalizedText | null;
  basePriceMinor: number;
  stockMode: string;
  stockQty: number | null;
  variants: number;
  allergensConfirmed: boolean;
  isFeatured: boolean;
  isDemo: boolean;
  salesCount: number;
  image: Media | null;
}
export interface Category {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText | null;
  imageId: string | null;
  image: Media | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  products: number;
  seo: { title?: LocalizedText; description?: LocalizedText } | null;
}

const KEYS = ["kind", "q", "status", "type", "categoryId", "allergens", "page"] as const;

export default function ProductsPage() {
  const t = useT(catalog);
  const p = useT(productsT);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const can = useCan();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, sp.get(k) ?? ""])) as Record<(typeof KEYS)[number], string>;
  const [q, setQ] = useState(f.q);
  const set = (patch: Partial<typeof f>) => {
    const next = new URLSearchParams();
    for (const k of KEYS) {
      const v = k in patch ? patch[k] : k === "page" ? "" : f[k];
      if (v) next.set(k, v);
    }
    router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  useEffect(() => {
    if (q === f.q) return;
    const id = setTimeout(() => set({ q }), 350);
    return () => clearTimeout(id);
    // Only typing restarts the wait; the other filters are read when it ends.
  }, [q]);
  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/admin/categories"), staleTime: 60_000 });
  const query = new URLSearchParams({ pageSize: "40", page: f.page || "1" });
  for (const k of ["kind", "q", "status", "type", "categoryId", "allergens"] as const) if (f[k]) query.set(k, f[k]);
  const list = useQuery({ queryKey: ["products", query.toString()], queryFn: () => api<{ items: Row[]; page: number; pages: number; total: number }>(`/admin/products?${query}`), placeholderData: keepPreviousData });

  const more = [f.status, f.type, f.categoryId, f.allergens].filter(Boolean).length;
  const [moreOpen, setMoreOpen] = useState(more > 0);

  return (
    <>
      <PageHead title={t.products} intro={t.productsIntro} />
      {can("products.edit") ? <AddButtons /> : null}
      <nav className="tabs" aria-label={t.anyType}>
        {(["", ...KINDS] as const).map((k) => (
          <button key={k} type="button" aria-current={f.kind === k ? "page" : undefined} onClick={() => set({ kind: k, type: "" })}>
            {p.tabs[k || "all"]}
          </button>
        ))}
      </nav>
      <div className="pl-filters">
        <input id="p-q" className="input" type="search" value={q} placeholder={t.search} aria-label={t.search} onChange={(e) => setQ(e.target.value)} />
        <details open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
          <summary className="btn">
            {p.moreFilters}
            {more ? <span className="tab-count num">{more}</span> : null}
          </summary>
          <div className="sheet sheet-pad">
            <div className="field">
              <label htmlFor="p-status">{c.words.status}</label>
              <select id="p-status" className="select" value={f.status} onChange={(e) => set({ status: e.target.value })}>
                <option value="">{t.anyStatus}</option>
                {Object.entries(t.status).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p-type">{t.anyType}</label>
              <select id="p-type" className="select" value={f.type} onChange={(e) => set({ type: e.target.value, kind: "" })}>
                <option value="">{t.anyType}</option>
                {Object.entries(t.type).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p-cat">{t.category}</label>
              <select id="p-cat" className="select" value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
                <option value="">{t.anyCategory}</option>
                {(cats.data ?? []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {text(x.name)}
                  </option>
                ))}
              </select>
            </div>
            <label className="check">
              <input type="checkbox" checked={f.allergens === "unconfirmed"} onChange={(e) => set({ allergens: e.target.checked ? "unconfirmed" : "" })} />
              <span className="small">{t.allergensUnconfirmed}</span>
            </label>
          </div>
        </details>
      </div>
      {list.isLoading ? (
        <Loading h={420} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : list.data?.items.length ? (
        <>
          <ul className="sheet pl-list" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            {list.data.items.map((x) => (
              <li key={x.id}>
                <Link href={`/products/${x.id}`} className="pl-main">
                  <Thumb media={x.image} size={56} />
                  <span className="pl-name">
                    <b>{text(x.name)}</b>
                    <span className="tiny muted">
                      <span>{x.category ? text(x.category) : t.type[x.type]}</span>
                      {x.isDemo ? <Tag>{t.example}</Tag> : null}
                      {!x.allergensConfirmed ? <Tag tone="warn">{t.allergensUnconfirmed}</Tag> : null}
                    </span>
                  </span>
                </Link>
                <span className="pl-stock small num">{x.stockMode === "STOCKED" ? `${t.stock}: ${x.stockQty ?? 0}` : <span className="muted">{t.madeToOrder}</span>}</span>
                <span className="pl-sold small num muted">
                  {t.sold}: {x.salesCount}
                </span>
                <span className="pl-price num">{x.variants > 1 ? fmt(p.from, { price: money(x.basePriceMinor, locale) }) : money(x.basePriceMinor, locale)}</span>
                <InStore row={x} editable={can("products.edit")} />
              </li>
            ))}
          </ul>
          <Pager page={list.data.page} pages={list.data.pages} onPage={(n) => set({ page: String(n) })} />
        </>
      ) : (
        <div className="sheet">
          <Empty>{f.kind && !f.q && !more ? p.emptyKind[f.kind as Kind] : t.noProducts}</Empty>
        </div>
      )}
    </>
  );
}

/** In the store or not, with one tap. */
function InStore({ row, editable }: { row: Row; editable: boolean }) {
  const t = useT(catalog);
  const p = useT(productsT);
  const text = useText();
  const qc = useQueryClient();
  const err = useErrorText();
  const change = useMutation({
    mutationFn: (on: boolean) => api(`/admin/products/${row.id}`, { method: "PATCH", body: { status: on ? "ACTIVE" : "DRAFT" } }),
    onSuccess: (_, on) => {
      toast(on ? p.shownNow : p.hiddenNow);
      // Opened again, it starts from what is stored now, not from what was read before.
      qc.removeQueries({ queryKey: ["product", row.id] });
      return qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e) => toast(err(e), true),
  });
  if (row.status === "ARCHIVED") return <Tag>{t.status.ARCHIVED}</Tag>;
  const on = change.isPending ? change.variables : row.status === "ACTIVE";
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={fmt(p.showOne, { name: text(row.name) })} className="pl-switch" disabled={!editable || change.isPending} onClick={() => change.mutate(!on)}>
      <i aria-hidden="true" />
      <span>{on ? p.shown : t.status.DRAFT}</span>
    </button>
  );
}
