"use client";

import Link from "next/link";
import { useCart } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import { Sheet } from "../store/Sheet";
import { CartLines, CartTotals } from "./CartLines";
import { MiniBasket } from "./MiniBasket";

export function CartDrawer() {
  const { m, href } = useStore();
  const ui = useUi();
  const { data: cart, isLoading } = useCart();
  const close = () => ui.set({ cartOpen: false });
  return (
    <Sheet open={ui.cartOpen} onClose={close} side="end" label={m.cart.title} closeLabel={m.common.close}>
      <div className="flex h-full flex-col">
        <div className="cart-head">
          {cart && cart.lines.length > 0 ? <MiniBasket cart={cart} /> : null}
          <h2 className="display t-3">{m.cart.title}</h2>
        </div>
        {isLoading ? (
          <p className="muted px-6 py-10">{m.common.loading}</p>
        ) : !cart || cart.lines.length === 0 ? (
          <div className="grid flex-1 content-center gap-4 px-6 pb-16 text-center">
            <MiniBasket cart={cart} className="basket-empty" />
            <p className="display t-3">{m.cart.empty}</p>
            <p className="muted">{m.cart.emptyHint}</p>
            <Link href={href("/shop")} className="btn btn-primary mx-auto mt-2" onClick={close}>
              {m.common.shopNow}
            </Link>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6">
              <CartLines cart={cart} compact />
            </div>
            <div className="grid gap-4 border-t border-line px-6 py-5">
              <CartTotals cart={cart} />
              {cart.hasProblems ? <p className="field-error">{m.cart.problems}</p> : null}
              <div className="grid gap-2">
                <Link href={href("/checkout")} className="btn btn-primary btn-block" aria-disabled={cart.hasProblems} onClick={close}>
                  {m.cart.checkout}
                </Link>
                <Link href={href("/cart")} className="btn btn-quiet btn-block" onClick={close}>
                  {m.cart.viewBag}
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
