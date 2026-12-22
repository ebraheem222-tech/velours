"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pictureSpot, smallPicture } from "./basket";
import { api, ApiError } from "./client-api";
import { errorText } from "./fmt";
import { useStore } from "./store-context";
import { useUi } from "./ui-store";
import type { Cart, CartLine, Me, ProductCard, ProductRef } from "./types";

/** The bag. `initial` is the bag the server already read for this page, so it shows at once. */
export function useCart(initial?: Cart) {
  return useQuery({ queryKey: ["cart"], queryFn: () => api<Cart>("/cart"), initialData: initial, staleTime: initial ? 15_000 : 0 });
}

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/auth/me"), staleTime: 60_000 });
}

export interface AddLine {
  productId: string;
  variantId?: string | null;
  quantity: number;
  options?: Record<string, string[]>;
  inscription?: string;
  cake?: unknown;
  /** On to the checkout: the bag is not shown first. */
  buyNow?: boolean;
}

let arrivals = 0;

/** The line something was just put in: a new one, or one there are more of now. */
function changedLine(now: Cart, before: Cart | undefined, productId: string): CartLine | undefined {
  const lines = now.lines.filter((l) => l.productId === productId).reverse();
  return lines.find((l) => l.quantity > (before?.lines.find((b) => b.id === l.id)?.quantity ?? 0)) ?? lines[0];
}

/** Puts something in the bag; its cake then flies into the small basket (components/cart/MiniBasket.tsx). */
export function useAddToCart(opts: { openDrawer?: boolean } = { openDrawer: true }) {
  const qc = useQueryClient();
  const { m } = useStore();
  const ui = useUi();
  return useMutation({
    mutationFn: ({ buyNow: _, ...line }: AddLine) => api<Cart>("/cart/items", { method: "POST", body: { options: {}, ...line } }),
    onSuccess: (cart, { productId, buyNow }) => {
      const line = changedLine(cart, qc.getQueryData<Cart>(["cart"]), productId);
      qc.setQueryData(["cart"], cart);
      ui.set({ lastAdded: line?.id ?? null });
      if (buyNow) return;
      // Where its picture is has to be known before the bag's panel covers the page.
      const { from, picture } = pictureSpot(productId);
      const image = line?.image;
      ui.set({ arrival: { id: ++arrivals, at: performance.now(), productId, from, picture: picture ?? (image ? smallPicture(image.sources, image.url) : null) } });
      if (opts.openDrawer) ui.set({ cartOpen: true, quickView: null });
    },
    onError: (e) => ui.toast({ text: errorText(m, e instanceof ApiError ? e.code : undefined), tone: "error" }),
  });
}

export function useCartMutation<V>(fn: (v: V) => Promise<Cart>) {
  const qc = useQueryClient();
  const { m } = useStore();
  const ui = useUi();
  return useMutation({
    mutationFn: fn,
    onSuccess: (cart) => qc.setQueryData(["cart"], cart),
    onError: (e) => ui.toast({ text: errorText(m, e instanceof ApiError ? e.code : undefined), tone: "error" }),
  });
}

export function useWishlist() {
  return useQuery({ queryKey: ["wishlist"], queryFn: () => api<ProductCard[]>("/wishlist") });
}

export function useToggleWish() {
  const qc = useQueryClient();
  const { m } = useStore();
  const ui = useUi();
  return useMutation({
    mutationFn: async ({ product, saved }: { product: ProductRef; saved: boolean }) => {
      if (saved) await api(`/wishlist/${product.id}`, { method: "DELETE" });
      else await api("/wishlist", { method: "POST", body: { productId: product.id } });
      return { product, saved };
    },
    onMutate: async ({ product, saved }) => {
      await qc.cancelQueries({ queryKey: ["wishlist"] });
      const prev = qc.getQueryData<ProductCard[]>(["wishlist"]);
      if (saved) qc.setQueryData<ProductCard[]>(["wishlist"], (list = []) => list.filter((p) => p.id !== product.id));
      return { prev };
    },
    // Waited for, so the button stays pressed until the list itself includes the product.
    onSuccess: (_d, { saved }) => (saved ? undefined : qc.invalidateQueries({ queryKey: ["wishlist"] })),
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["wishlist"], ctx.prev);
      ui.toast({ text: errorText(m, e instanceof ApiError ? e.code : undefined), tone: "error" });
    },
  });
}
