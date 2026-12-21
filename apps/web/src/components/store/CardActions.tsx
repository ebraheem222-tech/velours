"use client";

import { useStore } from "@/lib/store-context";
import { useToggleWish, useWishlist } from "@/lib/hooks";
import { useUi } from "@/lib/ui-store";
import type { ProductRef } from "@/lib/types";
import { IconHeart, IconPlus } from "../Icons";

export function WishButton({ product, className }: { product: ProductRef; className?: string }) {
  const { m, text } = useStore();
  const { data } = useWishlist();
  const toggle = useToggleWish();
  // Answers at once: while a change is on its way, the button already shows it.
  const saved = toggle.isPending ? !toggle.variables.saved : Boolean(data?.some((p) => p.id === product.id));
  if (product.type === "CUSTOM_CAKE") return null;
  return (
    <button
      type="button"
      className={`icon-btn wish-btn z-[2] ${className ?? ""}`}
      aria-pressed={saved}
      aria-label={`${saved ? m.product.savedForLater : m.product.save}: ${text(product.name)}`}
      onClick={() => toggle.mutate({ product, saved })}
    >
      <IconHeart size={20} filled={saved} />
    </button>
  );
}

export function QuickAddButton({ product, label, compact }: { product: ProductRef; label: string; compact?: boolean }) {
  const set = useUi((s) => s.set);
  const { text } = useStore();
  if (!product.available || product.type === "CUSTOM_CAKE") return null;
  return compact ? (
    <button type="button" className="icon-btn border border-line" aria-label={`${label}: ${text(product.name)}`} onClick={() => set({ quickView: product.slug })}>
      <IconPlus size={18} />
    </button>
  ) : (
    <button type="button" className="btn btn-quiet btn-sm" onClick={() => set({ quickView: product.slug })}>
      {label}
    </button>
  );
}
