"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { api } from "@/lib/client-api";
import { fmt } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";
import { clearRecentSearches, recentSearches, rememberSearch, useUi } from "@/lib/ui-store";
import type { ProductCard } from "@/lib/types";
import { IconSearch } from "../Icons";
import { ProductArt, PriceTag } from "./ProductCard";
import { Sheet } from "./Sheet";

interface Suggest {
  products: ProductCard[];
  categories: { slug: string; name: LocalizedText }[];
  flavours: { key: string; name: LocalizedText }[];
  corrected: boolean;
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SearchOverlay({ popular }: { popular: { slug: string; name: LocalizedText }[] }) {
  const { m, text, href, locale } = useStore();
  const ui = useUi();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const term = useDebounced(q.trim(), 180);
  const listId = useId();
  const open = ui.searchOpen;
  useEffect(() => {
    if (open) setRecent(recentSearches());
    else setQ("");
  }, [open]);
  const { data, isFetching } = useQuery({
    queryKey: ["suggest", term],
    queryFn: () => api<Suggest>(`/search/suggest?q=${encodeURIComponent(term)}`),
    enabled: open && term.length >= 2,
    staleTime: 60_000,
  });
  const close = () => ui.set({ searchOpen: false });
  const go = (path: string, remember?: string) => {
    if (remember) rememberSearch(remember);
    close();
    router.push(href(path));
  };
  const nothing = term.length >= 2 && data && !isFetching && data.products.length + data.categories.length + data.flavours.length === 0;

  return (
    <Sheet open={open} onClose={close} side="top" label={m.search.title} closeLabel={m.common.close}>
      <div className="wrap max-w-4xl py-8">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length >= 2) go(`/search?q=${encodeURIComponent(q.trim())}`, q);
          }}
          className="flex items-center gap-3 border-b border-ink pb-3"
        >
          <IconSearch className="shrink-0 opacity-60" />
          <label htmlFor={`${listId}-q`} className="sr-only">
            {m.search.title}
          </label>
          <input
            id={`${listId}-q`}
            autoFocus
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={m.search.placeholder}
            className="display w-full bg-transparent text-2xl outline-none placeholder:text-muted sm:text-3xl"
            aria-describedby={`${listId}-status`}
          />
          {isFetching ? <span className="spinner opacity-60" /> : null}
        </form>
        <p id={`${listId}-status`} className="sr-only" aria-live="polite">
          {data && term.length >= 2 ? `${data.products.length} ${m.search.products}` : ""}
        </p>

        {term.length < 2 ? (
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            {recent.length > 0 ? (
              <section>
                <div className="flex items-baseline justify-between">
                  <h2 className="small muted">{m.search.recent}</h2>
                  <button
                    type="button"
                    className="small link muted"
                    onClick={() => {
                      clearRecentSearches();
                      setRecent([]);
                    }}
                  >
                    {m.search.clearRecent}
                  </button>
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {recent.map((r) => (
                    <li key={r}>
                      <button type="button" className="tag !text-sm !py-1" onClick={() => setQ(r)}>
                        {r}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section>
              <h2 className="small muted">{m.search.popular}</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {popular.map((c) => (
                  <li key={c.slug}>
                    <Link href={href(`/c/${c.slug}`)} className="tag !text-sm !py-1" onClick={close}>
                      {text(c.name)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : nothing ? (
          <p className="muted mt-8">{fmt(m.search.none, { q: term })}</p>
        ) : data ? (
          <div className="mt-8 grid gap-10 md:grid-cols-[1fr_2fr]">
            <div className="grid content-start gap-6">
              {data.categories.length > 0 ? (
                <section>
                  <h2 className="small muted">{m.search.categories}</h2>
                  <ul className="mt-2 grid gap-1">
                    {data.categories.map((c) => (
                      <li key={c.slug}>
                        <button type="button" className="text-start text-lg hover:underline" onClick={() => go(`/c/${c.slug}`, q)}>
                          {text(c.name)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {data.flavours.length > 0 ? (
                <section>
                  <h2 className="small muted">{m.nav.flavours}</h2>
                  <ul className="mt-2 grid gap-1">
                    {data.flavours.map((f) => (
                      <li key={f.key}>
                        <button type="button" className="text-start text-lg hover:underline" onClick={() => go(`/flavours?f=${f.key}`, q)}>
                          {text(f.name)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
            <section>
              <h2 className="small muted">{m.search.products}</h2>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {data.products.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="flex w-full items-center gap-3 rounded-[var(--r-control)] p-2 text-start hover:bg-surface" onClick={() => go(`/p/${p.slug}`, q)}>
                      <span className="media h-14 w-14 shrink-0">
                        <ProductArt product={p} locale={locale} sizes="56px" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{text(p.name)}</span>
                        <PriceTag product={p} locale={locale} m={m} className="small muted" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-quiet btn-sm mt-5" onClick={() => go(`/search?q=${encodeURIComponent(term)}`, q)}>
                {m.search.seeAll}
              </button>
            </section>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
