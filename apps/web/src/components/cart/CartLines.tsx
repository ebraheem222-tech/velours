"use client";

import Link from "next/link";
import { api } from "@/lib/client-api";
import { errorText, fmt } from "@/lib/fmt";
import { useCartMutation } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import type { Cart, CartLine } from "@/lib/types";
import { Picture } from "../Picture";
import { IconMinus, IconPlus } from "../Icons";

function LineArt({ line, priority }: { line: CartLine; priority?: boolean }) {
  const { locale, text } = useStore();
  if (line.image) return <Picture media={line.image} locale={locale} sizes="96px" alt="" priority={priority} />;
  return (
    <span className="grid h-full w-full place-items-center bg-surface-alt" aria-hidden="true">
      <span className="display text-2xl">{text(line.name).slice(0, 1)}</span>
    </span>
  );
}

/** `eager`: how many of the first photos to fetch straight away (those that are on screen at once). */
export function CartLines({ cart, compact, eager = 0 }: { cart: Cart; compact?: boolean; eager?: number }) {
  const { m, text, money, href } = useStore();
  const lastAdded = useUi((s) => s.lastAdded);
  const update = useCartMutation(({ id, quantity }: { id: string; quantity: number }) => api<Cart>(`/cart/items/${id}`, { method: "PATCH", body: { quantity } }));
  const remove = useCartMutation((id: string) => api<Cart>(`/cart/items/${id}`, { method: "DELETE" }));
  const busy = update.isPending || remove.isPending;
  return (
    <ul className="divide-y divide-line">
      {cart.lines.map((line, index) => {
        const productHref = line.type === "CUSTOM_CAKE" ? href("/build") : href(`/p/${line.slug}`);
        return (
          <li key={line.id} className="flex gap-4 py-5" data-newest={line.id === lastAdded ? "true" : undefined}>
            <Link href={productHref} className={`media shrink-0 ${compact ? "h-20 w-20" : "h-24 w-24 sm:h-28 sm:w-28"}`} tabIndex={-1} aria-hidden="true">
              <LineArt line={line} priority={index < eager} />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-medium leading-snug">
                    <Link href={productHref}>{line.type === "CUSTOM_CAKE" ? m.cart.customCake : text(line.name)}</Link>
                  </h3>
                  {line.variantName ? <p className="small muted">{text(line.variantName)}</p> : null}
                  {line.options.map((o, i) => (
                    <p key={i} className="small muted">
                      {text(o.group)}: {text(o.name)}
                    </p>
                  ))}
                  {line.cake ? (
                    <p className="small muted line-clamp-2">
                      {line.cake.lines.map((l) => text(l.name)).join(", ")}
                    </p>
                  ) : null}
                  {line.inscription ? <p className="small muted">{fmt(m.cart.inscription, { text: line.inscription })}</p> : null}
                </div>
                <p className="num shrink-0 text-md">{money(line.lineTotalMinor)}</p>
              </div>
              {line.problem ? <p className="field-error mt-1">{errorText(m, line.problem)}</p> : null}
              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="qty" role="group" aria-label={m.product.quantity}>
                  <button
                    type="button"
                    className="qty-btn"
                    aria-label="−"
                    disabled={busy || line.quantity <= 1}
                    onClick={() => update.mutate({ id: line.id, quantity: line.quantity - 1 })}
                  >
                    <IconMinus size={16} />
                  </button>
                  <span className="num min-w-6 text-center" aria-live="polite">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    className="qty-btn"
                    aria-label="+"
                    disabled={busy || line.type === "CUSTOM_CAKE" || line.quantity >= 20}
                    onClick={() => update.mutate({ id: line.id, quantity: line.quantity + 1 })}
                  >
                    <IconPlus size={16} />
                  </button>
                </div>
                <button type="button" className="small link muted" disabled={busy} onClick={() => remove.mutate(line.id)}>
                  {m.common.remove}
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CartTotals({ cart, showDelivery = true }: { cart: Cart; showDelivery?: boolean }) {
  const { m, money, taxLabel } = useStore();
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-4 ${strong ? "text-lg font-medium" : "text-md"}`}>
      <dt>{label}</dt>
      <dd className="num">{value}</dd>
    </div>
  );
  return (
    <dl className="grid gap-2">
      {row(m.cart.subtotal, money(cart.subtotalMinor))}
      {cart.promotionMinor > 0 ? row(m.cart.discount, `−${money(cart.promotionMinor)}`) : null}
      {cart.coupon && cart.coupon.discountMinor > 0 ? row(`${m.cart.discount} (${cart.coupon.code})`, `−${money(cart.coupon.discountMinor)}`) : null}
      {cart.giftCardMinor > 0 ? row(m.cart.giftCard, `−${money(cart.giftCardMinor)}`) : null}
      {showDelivery ? row(m.cart.delivery, cart.deliveryFeeMinor > 0 ? money(cart.deliveryFeeMinor) : m.cart.deliveryLater) : null}
      {cart.taxMinor > 0 && !cart.taxIncluded ? row(taxLabel, money(cart.taxMinor)) : null}
      <div className="my-1 border-t border-line" />
      {row(m.cart.total, money(cart.totalMinor), true)}
      {cart.taxMinor > 0 && cart.taxIncluded ? (
        <p className="small muted text-end">
          {fmt(m.cart.tax, { label: taxLabel })}: <span className="num">{money(cart.taxMinor)}</span>
        </p>
      ) : null}
    </dl>
  );
}
