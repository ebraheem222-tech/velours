"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./client-api";
import { errorText } from "./fmt";
import { useStore } from "./store-context";
import { useUi } from "./ui-store";
import type { Cart, Me, ProductCard, ProductRef } from "./types";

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
}

export function useAddToCart(opts: { openDrawer?: boolean } = { openDrawer: true }) {
  const qc = useQueryClient();
  const { m } = useStore();
  const ui = useUi();
  return useMutation({
    mutationFn: (line: AddLine) => api<Cart>("/cart/items", { method: "POST", body: { options: {}, ...line } }),
    onSuccess: (cart) => {
      qc.setQueryData(["cart"], cart);
      if (opts.openDrawer) ui.set({ cartOpen: true, quickView: null });
      else ui.toast({ text: m.common.added, tone: "ok" });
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
