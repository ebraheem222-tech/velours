"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { Thumb, type Media } from "@/components/Media";
import { Empty, ErrorBox, Loading, PageHead, Pager, Tag, useCan } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { useLocale, useT, useText } from "@/lib/locale";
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

const KEYS = ["q", "status", "type", "categoryId", "allergens", "page"] as const;

export default function ProductsPage() {
  const t = useT(catalog);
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
  for (const k of ["q", "status", "type", "categoryId", "allergens"] as const) if (f[k]) query.set(k, f[k]);
  const list = useQuery({ queryKey: ["products", query.toString()], queryFn: () => api<{ items: Row[]; page: number; pages: number; total: number }>(`/admin/products?${query}`), placeholderData: keepPreviousData });

  return (
    <>
      <PageHead
        title={t.products}
        intro={t.productsIntro}
        actions={
          can("products.edit") ? (
            <Link href="/products/new" className="btn btn-primary">
              {t.newProduct}
            </Link>
          ) : null
        }
      />
      <div className="sheet sheet-pad mb-4 grid gap-3 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <div className="field">
          <label htmlFor="p-q">{t.search}</label>
          <input id="p-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="p-status">{t.anyStatus}</label>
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
          <select id="p-type" className="select" value={f.type} onChange={(e) => set({ type: e.target.value })}>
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
            {(cats.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {text(c.name)}
              </option>
            ))}
          </select>
        </div>
        <div className="field self-end pb-2">
          <label className="check" style={{ minHeight: "2.35rem", alignItems: "center" }}>
            <input type="checkbox" checked={f.allergens === "unconfirmed"} onChange={(e) => set({ allergens: e.target.checked ? "unconfirmed" : "" })} />
            <span className="small">{t.allergensUnconfirmed}</span>
          </label>
        </div>
      </div>
      {list.isLoading ? (
        <Loading h={420} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : list.data?.items.length ? (
        <>
          <div className="sheet table-wrap" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>{t.product}</th>
                  <th>{t.category}</th>
                  <th className="end">{t.from}</th>
                  <th>{t.stock}</th>
                  <th className="end">{t.sold}</th>
                  <th>{c.words.status}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((p) => (
                  <tr key={p.id} className="row-link" onClick={() => router.push(`/products/${p.id}`)}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Thumb media={p.image} size={44} />
                        <div className="min-w-0">
                          <Link href={`/products/${p.id}`} className="font-medium" onClick={(e) => e.stopPropagation()}>
                            {text(p.name)}
                          </Link>
                          <div className="tiny muted flex flex-wrap gap-1.5">
                            <span>{t.type[p.type]}</span>
                            {p.isDemo ? <Tag>{t.example}</Tag> : null}
                            {!p.allergensConfirmed ? <Tag tone="warn">{t.allergensUnconfirmed}</Tag> : null}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="small">{p.category ? text(p.category) : "—"}</td>
                    <td className="end num">{money(p.basePriceMinor, locale)}</td>
                    <td className="small num">{p.stockMode === "STOCKED" ? (p.stockQty ?? 0) : <span className="muted">{t.madeToOrder}</span>}</td>
                    <td className="end num">{p.salesCount}</td>
                    <td>
                      <Tag tone={p.status === "ACTIVE" ? "ok" : p.status === "ARCHIVED" ? undefined : "warn"}>{t.status[p.status]}</Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={list.data.page} pages={list.data.pages} onPage={(p) => set({ page: String(p) })} />
        </>
      ) : (
        <div className="sheet">
          <Empty>{t.noProducts}</Empty>
        </div>
      )}
    </>
  );
}
