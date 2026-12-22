"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { EARLIEST, firstOpenDay } from "@/lib/availability";
import { api, ApiError } from "@/lib/client-api";
import { errorText, fmt } from "@/lib/fmt";
import { formatDay } from "@/lib/format";
import { useCart, useCartMutation } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import type { Availability, Cart } from "@/lib/types";
import { IconClose } from "../Icons";
import { CartLines, CartTotals } from "./CartLines";
import { MiniBasket } from "./MiniBasket";

/** The bag page: lines on one side; codes, totals and the way to checkout on the other. */
export function CartView({ initial, initialDay }: { initial?: Cart; /** The earliest day for the bag as it arrived. */ initialDay?: string | null }) {
  const { m, href, locale } = useStore();
  const { data: cart, isLoading, isError, refetch } = useCart(initial);
  const hasLines = Boolean(cart && cart.lines.length > 0);
  // The first day the kitchen can make everything in the bag, so nobody is surprised at checkout.
  const earliest = useQuery({
    queryKey: ["earliest", cart?.capacityUnits, cart?.leadTimeHours],
    queryFn: async () => firstOpenDay(await api<Availability>(EARLIEST)),
    enabled: hasLines,
    initialData: cart?.capacityUnits === initial?.capacityUnits && cart?.leadTimeHours === initial?.leadTimeHours ? initialDay : undefined,
  });

  if (isLoading) {
    return (
      <div className="wrap grid gap-4 py-16" aria-busy="true">
        <div className="skeleton h-28" />
        <div className="skeleton h-28" />
      </div>
    );
  }
  if (isError || !cart) {
    return (
      <div className="wrap py-16">
        <p>{m.common.error}</p>
        <button type="button" className="btn btn-quiet mt-4" onClick={() => refetch()}>
          {m.common.retry}
        </button>
      </div>
    );
  }
  if (!hasLines) {
    return (
      <div className="wrap empty-state">
        <MiniBasket cart={cart} className="basket-empty !ms-0 mb-6" />
        <p className="display t-2">{m.cart.empty}</p>
        <p className="muted mt-3 max-w-[48ch]">{m.cart.emptyHint}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={href("/shop")} className="btn btn-primary">
            {m.common.shopNow}
          </Link>
          <Link href={href("/build")} className="btn btn-quiet">
            {m.common.designCake}
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="wrap cart-layout">
      <section aria-label={m.cart.title}>
        <CartLines cart={cart} eager={2} />
        <Link href={href("/shop")} className="link small mt-6 inline-block">
          {m.cart.keepShopping}
        </Link>
      </section>
      <aside className="cart-summary" aria-label={m.cart.total}>
        <Codes cart={cart} />
        <CartTotals cart={cart} />
        {earliest.data ? <p className="small muted" suppressHydrationWarning>{fmt(m.cart.leadNote, { date: formatDay(earliest.data, locale) })}</p> : null}
        {cart.hasProblems ? <p className="field-error">{m.cart.problems}</p> : null}
        {cart.hasProblems ? (
          <span className="btn btn-primary btn-block" aria-disabled="true">
            {m.cart.checkout}
          </span>
        ) : (
          <Link href={href("/checkout")} className="btn btn-primary btn-block">
            {m.cart.checkout}
          </Link>
        )}
      </aside>
    </div>
  );
}

/** Discount code and gift cards. The API checks every code; nothing is calculated here. */
function Codes({ cart }: { cart: Cart }) {
  const { m, money } = useStore();
  const removeCoupon = useCartMutation(() => api<Cart>("/cart/coupon", { method: "DELETE" }));
  const removeGift = useCartMutation((last4: string) => api<Cart>(`/cart/gift-cards/${last4}`, { method: "DELETE" }));
  return (
    <div className="grid gap-5 border-b border-line pb-6">
      {cart.coupon ? (
        <p className="flex items-center justify-between gap-3 text-md">
          <span>
            {m.cart.coupon}: <span className="num font-medium">{cart.coupon.code}</span>
          </span>
          <button type="button" className="icon-btn" aria-label={`${m.common.remove} ${cart.coupon.code}`} onClick={() => removeCoupon.mutate(undefined)}>
            <IconClose size={16} />
          </button>
        </p>
      ) : (
        <CodeForm label={m.cart.coupon} path="/cart/coupon" />
      )}
      {cart.couponError ? <p className="field-error">{errorText(m, cart.couponError)}</p> : null}
      {cart.giftCards.map((g) => (
        <p key={g.last4} className="flex items-center justify-between gap-3 text-md">
          <span>
            {m.cart.giftCard} ···· <span className="num">{g.last4}</span>
            <span className="small muted ms-2 num">{money(g.balanceMinor)}</span>
          </span>
          <button type="button" className="icon-btn" aria-label={`${m.common.remove} ${g.last4}`} onClick={() => removeGift.mutate(g.last4)}>
            <IconClose size={16} />
          </button>
        </p>
      ))}
      <CodeForm label={m.cart.giftCode} path="/cart/gift-cards" />
      {cart.giftCardErrors.map((e) => (
        <p key={e} className="field-error">
          {errorText(m, e)}
        </p>
      ))}
    </div>
  );
}

function CodeForm({ label, path }: { label: string; path: string }) {
  const { m } = useStore();
  const id = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const apply = useCartMutation((c: string) => api<Cart>(path, { method: "POST", body: { code: c } }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const c = code.trim().toUpperCase();
    if (c.length < 3) return;
    apply.mutate(c, {
      onSuccess: () => setCode(""),
      onError: (err) => setError(errorText(m, err instanceof ApiError ? err.code : undefined)),
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-1.5" noValidate>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          className="input uppercase"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          dir="ltr"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-e` : undefined}
        />
        <button type="submit" className="btn btn-quiet shrink-0" disabled={apply.isPending || code.trim().length < 3}>
          {apply.isPending ? <span className="spinner" /> : null}
          {m.cart.apply}
        </button>
      </div>
      {error ? (
        <p id={`${id}-e`} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
