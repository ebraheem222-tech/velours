"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { fmt } from "@/lib/fmt";
import { leadText } from "@/lib/format";
import { useAddToCart, useCart } from "@/lib/hooks";
import { setInscription as showOnCake } from "@/lib/inscription";
import { useStore } from "@/lib/store-context";
import type { ProductDetail } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { MiniBasket } from "../cart/MiniBasket";
import { IconMinus, IconPlus } from "../Icons";

/**
 * Choosing a size, options, a message and a quantity. The price shown here is only a preview:
 * the API prices every line again when it is added to the bag.
 */
export function BuyBox({ product, compact }: { product: ProductDetail; compact?: boolean }) {
  const { m, text, money, locale, href } = useStore();
  const router = useRouter();
  const id = useId();
  const add = useAddToCart({ openDrawer: !compact });
  const defaultVariant = product.variants.find((v) => v.isDefault && v.inStock) ?? product.variants.find((v) => v.inStock) ?? product.variants[0];
  const [variantId, setVariantId] = useState<string | undefined>(defaultVariant?.id);
  const [options, setOptions] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(product.optionGroups.filter((g) => g.required && g.kind === "SINGLE" && g.options[0]).map((g) => [g.key, [g.options[0]!.id]])),
  );
  const [inscription, setInscription] = useState("");
  // The picture of the cake shows the message as it is typed (Gallery); the quick view has no picture for it.
  useEffect(() => {
    if (compact) return;
    showOnCake(product.id, inscription.trim());
  }, [compact, product.id, inscription]);
  useEffect(() => () => showOnCake(product.id, ""), [product.id]);
  const [quantity, setQuantity] = useState(1);
  const [buyNow, setBuyNow] = useState(false);
  /** In the quick view: something of this has been put in the bag. */
  const [added, setAdded] = useState(false);
  // Until the checkout is there this page stays live, and a second press would buy a second cake.
  const [leaving, leave] = useTransition();
  const busy = add.isPending || leaving;
  // On phones a bar with the price and the button stays at the bottom once the main button scrolls away.
  const actions = useRef<HTMLDivElement>(null);
  const [showBar, setShowBar] = useState(false);
  useEffect(() => {
    if (compact) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const el = actions.current;
      if (el) setShowBar(el.getBoundingClientRect().bottom < 0);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [compact]);

  const variant = product.variants.find((v) => v.id === variantId);
  const unit = useMemo(() => {
    const base = variant?.priceMinor ?? product.priceFromMinor;
    const extra = product.optionGroups.reduce(
      (s, g) => s + (options[g.key] ?? []).reduce((t, oid) => t + (g.options.find((o) => o.id === oid)?.priceMinor ?? 0), 0),
      0,
    );
    const sale = product.discountPercent > 0 ? Math.round(base * (1 - product.discountPercent / 100)) : base;
    return sale + extra;
  }, [variant, options, product]);
  const missing = product.optionGroups.some((g) => g.required && (options[g.key] ?? []).length === 0);
  const canBuy = product.available && (!variant || variant.inStock) && !missing;

  const submit = (now: boolean) => {
    setBuyNow(now);
    add.mutate(
      { productId: product.id, variantId: variant?.id ?? null, quantity, options, inscription: inscription.trim() || undefined, buyNow: now },
      { onSuccess: () => (now ? leave(() => router.push(href("/checkout"))) : setAdded(true)) },
    );
  };

  return (
    <form
      className="grid gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      {product.variants.length > 1 ? (
        <fieldset>
          <legend className="label mb-2">{m.product.size}</legend>
          <div className={`grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
            {product.variants.map((v) => (
              <label key={v.id} className="choice justify-between">
                <input type="radio" name={`${id}-size`} value={v.id} checked={variantId === v.id} disabled={!v.inStock} onChange={() => setVariantId(v.id)} />
                <span className="text-md">{text(v.name)}</span>
                <span className="num small muted">{money(v.priceMinor)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : product.variants[0] ? (
        // One size is nothing to choose, but it says how much there is.
        <p className="m-0">
          <span className="label">{m.product.size}</span> <span className="text-md">{text(product.variants[0].name)}</span>
        </p>
      ) : null}

      {product.optionGroups.map((g) => (
        <fieldset key={g.id}>
          <legend className="label mb-2">
            {text(g.name)}
            {!g.required ? <span className="muted font-normal"> ({m.common.optional})</span> : null}
          </legend>
          <div className="flex flex-wrap gap-2">
            {g.options.map((o) => {
              const chosen = (options[g.key] ?? []).includes(o.id);
              return (
                <label key={o.id} className="choice !py-2">
                  <input
                    type={g.kind === "MULTI" ? "checkbox" : "radio"}
                    name={`${id}-${g.key}`}
                    checked={chosen}
                    onChange={() =>
                      setOptions((cur) => {
                        const list = cur[g.key] ?? [];
                        if (g.kind === "MULTI") return { ...cur, [g.key]: chosen ? list.filter((x) => x !== o.id) : [...list, o.id] };
                        return { ...cur, [g.key]: [o.id] };
                      })
                    }
                  />
                  {o.color ? <span className="swatch" style={{ background: o.color }} /> : null}
                  <span className="text-md">{text(o.name)}</span>
                  {o.priceMinor > 0 ? <span className="num small muted">+{money(o.priceMinor)}</span> : null}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}

      {product.allowInscription ? (
        <div className="field">
          <label htmlFor={`${id}-ins`}>
            {m.product.inscription} <span className="muted font-normal">({m.common.optional})</span>
          </label>
          <input
            id={`${id}-ins`}
            className="input"
            maxLength={product.inscriptionMaxLength}
            value={inscription}
            onChange={(e) => setInscription(e.target.value)}
            aria-describedby={`${id}-ins-hint`}
            dir="auto"
          />
          <p id={`${id}-ins-hint`} className="small muted">
            {fmt(m.product.inscriptionHint, { n: product.inscriptionMaxLength })}
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <span className="label mb-2 block" id={`${id}-qty`}>
            {m.product.quantity}
          </span>
          <div className="qty" role="group" aria-labelledby={`${id}-qty`}>
            <button type="button" className="qty-btn" aria-label="−" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
              <IconMinus size={16} />
            </button>
            <span className="num min-w-8 text-center" aria-live="polite">
              {quantity}
            </span>
            <button type="button" className="qty-btn" aria-label="+" disabled={quantity >= 20} onClick={() => setQuantity((q) => Math.min(20, q + 1))}>
              <IconPlus size={16} />
            </button>
          </div>
        </div>
        <div className="ms-auto text-end">
          <span className="small muted block">{m.product.total}</span>
          <span className="num display t-3">{money(unit * quantity)}</span>
        </div>
      </div>

      <p className="small muted -mt-2">{fmt(m.product.lead, { n: leadText(product.leadTimeHours, m.product, locale) })}</p>

      <div ref={actions} className={`grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
        <button type="submit" className="btn btn-primary" disabled={!canBuy || busy}>
          {busy && !buyNow ? <span className="spinner" /> : null}
          {product.available ? m.common.addToBag : m.product.soldOut}
        </button>
        {!compact ? (
          <button type="button" className="btn btn-quiet" disabled={!canBuy || busy} onClick={() => submit(true)}>
            {busy && buyNow ? <span className="spinner" /> : null}
            {m.product.buyNow}
          </button>
        ) : null}
      </div>
      {compact ? (
        <p className="sr-only" role="status">
          {added && add.isSuccess ? m.common.added : ""}
        </p>
      ) : null}
      {compact && added && !add.isError ? <Added /> : null}
      {!compact ? (
        <div className="buy-bar" data-show={showBar} aria-hidden={!showBar}>
          <div className="min-w-0">
            <p className="truncate text-sm">{text(product.name)}</p>
            <p className="num font-medium">{money(unit * quantity)}</p>
          </div>
          <button type="submit" className="btn btn-primary" disabled={!canBuy || busy} tabIndex={showBar ? 0 : -1}>
            {busy ? <span className="spinner" /> : null}
            {product.available ? m.common.addToBag : m.product.soldOut}
          </button>
        </div>
      ) : null}
    </form>
  );
}

/** In the quick view, which stays open: the small basket under the button takes the cake. */
function Added() {
  const { m } = useStore();
  const { data: cart } = useCart();
  const set = useUi((s) => s.set);
  const coming = useUi((s) => s.arrival?.id);
  const row = useRef<HTMLDivElement>(null);
  // In sight before the cake sets out: where it is going is measured right after this.
  useLayoutEffect(() => {
    if (coming) row.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [coming]);
  return (
    <div ref={row} className="added-row">
      <MiniBasket cart={cart} />
      <div>
        <p className="font-medium">{m.common.added}</p>
        <button type="button" className="link small mt-1" onClick={() => set({ cartOpen: true, quickView: null })}>
          {m.cart.viewBag}
        </button>
      </div>
    </div>
  );
}
