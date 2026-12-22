"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client-api";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import type { ProductCard, ProductDetail } from "@/lib/types";
import { ProductArt } from "../store/ProductCard";
import { Sheet } from "../store/Sheet";
import { BuyBox } from "./BuyBox";

export function QuickView() {
  const { m, text, href, locale } = useStore();
  const ui = useUi();
  const slug = ui.quickView;
  const { data, isLoading } = useQuery({
    queryKey: ["product", slug],
    queryFn: () => api<{ product: ProductDetail; related: ProductCard[] }>(`/products/${slug}`),
    enabled: Boolean(slug),
  });
  const p = data?.product;
  return (
    <Sheet open={Boolean(slug)} onClose={() => ui.set({ quickView: null })} side="center" label={p ? text(p.name) : m.common.quickView} closeLabel={m.common.close}>
      {isLoading || !p ? (
        <div className="grid min-h-80 place-items-center">
          <span className="spinner" />
        </div>
      ) : (
        <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-2">
          <div className="media aspect-square" data-fly={p.id}>
            <ProductArt product={p} locale={locale} sizes="(min-width: 768px) 30vw, 80vw" />
          </div>
          <div>
            <h2 className="display t-2">{text(p.name)}</h2>
            <p className="muted mt-2">{text(p.subtitle)}</p>
            <div className="mt-6">
              <BuyBox product={p} compact />
            </div>
            <Link href={href(`/p/${p.slug}`)} className="link small mt-5 inline-block" onClick={() => ui.set({ quickView: null })}>
              {m.product.description}
            </Link>
          </div>
        </div>
      )}
    </Sheet>
  );
}
