"use client";

import Link from "next/link";
import type { CardStyle } from "@velours/shared";
import { useWishlist } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import { ProductCard } from "../store/ProductCard";

/** Saved cakes. Guests keep them in this browser; signed-in customers keep them in their account. */
export function WishlistView({ variant }: { variant: CardStyle }) {
  const { m, locale, href } = useStore();
  const { data, isLoading } = useWishlist();
  if (isLoading) return <div className="wrap skeleton h-64" />;
  if (!data?.length) {
    return (
      <div className="wrap empty-state">
        <p className="lede">{m.account.wishlistEmpty}</p>
        <Link href={href("/shop")} className="btn btn-primary mt-8">
          {m.common.shopNow}
        </Link>
      </div>
    );
  }
  return (
    <div className="wrap pb-16">
      <ul className="product-grid grid-4">
        {data.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} locale={locale} m={m} variant={variant} />
          </li>
        ))}
      </ul>
    </div>
  );
}
