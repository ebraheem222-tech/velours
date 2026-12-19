"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch, type FieldError, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { checkoutSchema, type CheckoutInput } from "@velours/shared";
import { api, ApiError, newIdempotencyKey } from "@/lib/client-api";
import { dayReason, errorText, fmt } from "@/lib/fmt";
import { formatDay } from "@/lib/format";
import { useCart, useMe } from "@/lib/hooks";
import type { Messages } from "@/lib/messages";
import { useStore } from "@/lib/store-context";
import type { Availability, Cart, CheckoutOptions } from "@/lib/types";
import { CartLines, CartTotals } from "../cart/CartLines";

type Values = Omit<CheckoutInput, "acceptTerms" | "address"> & {
  acceptTerms: boolean;
  address: NonNullable<CheckoutInput["address"]>;
};
type SavedAddress = Values["address"] & { id: string; isDefault: boolean };
type Placed = { number: string; trackingToken: string; redirectUrl: string | null; paymentError: string | null };

const emptyAddress: Values["address"] = { label: "", recipient: "", phone: "", city: "", street: "", building: "", floor: "", apartment: "", notes: "" };

/** Pickup leaves the address out, so the address fields are only checked for delivery. */
const resolver: Resolver<Values> = (values, ctx, opts) =>
  zodResolver(checkoutSchema)({ ...values, address: values.fulfillment === "DELIVERY" ? values.address : undefined } as never, ctx, opts as never) as never;

/** The words shown under a field. The schema's own messages are English; these follow the visitor's language. */
function fieldText(m: Messages, path: string, err: FieldError | undefined, value: unknown): string | null {
  if (!err) return null;
  if (path === "acceptTerms") return m.checkout.termsRequired;
  if (path === "date") return m.errors.date_invalid!;
  if (path === "slot") return m.errors.slot_invalid!;
  if (path === "email") return m.forms.invalidEmail;
  if (path.endsWith("phone")) return value ? m.forms.invalidPhone : m.forms.required;
  return value ? m.forms.tooShort : m.forms.required;
}

/** Why a day can't be chosen, in a word or two. */
export function CheckoutView({ options }: { options: CheckoutOptions }) {
  const { m, locale, money, text, href } = useStore();
  const qc = useQueryClient();
  const me = useMe();
  const customer = me.data?.customer ?? null;
  const baseCart = useCart();
  const firstFulfillment = options.deliveryEnabled ? "DELIVERY" : "PICKUP";

  const form = useForm<Values>({
    resolver,
    mode: "onTouched",
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      fulfillment: firstFulfillment,
      date: "",
      slot: "",
      address: emptyAddress,
      giftMessage: "",
      notes: "",
      marketingOptIn: false,
      paymentProvider: options.payments[0]?.key ?? "",
      acceptTerms: false,
      locale,
    },
  });
  const { register, handleSubmit, setValue, formState, control, getValues } = form;
  const [fulfillment, city, date, slot, provider] = useWatch({ control, name: ["fulfillment", "address.city", "date", "slot", "paymentProvider"] });

  // Signed-in customers start with their own details.
  useEffect(() => {
    if (!customer) return;
    if (!getValues("name")) setValue("name", customer.name);
    if (!getValues("email")) setValue("email", customer.email);
  }, [customer, getValues, setValue]);

  const saved = useQuery({ queryKey: ["addresses"], queryFn: () => api<SavedAddress[]>("/account/addresses"), enabled: Boolean(customer) });
  const fillAddress = (a: SavedAddress) => {
    for (const k of Object.keys(emptyAddress) as (keyof Values["address"])[]) setValue(`address.${k}`, a[k] ?? "", { shouldValidate: true });
  };

  // The delivery area comes from the city, exactly as the API decides it.
  const zone = useMemo(() => {
    const c = (city ?? "").trim().toLowerCase();
    return c ? (options.zones.find((z) => z.cities.some((x) => x.trim().toLowerCase() === c)) ?? null) : null;
  }, [city, options.zones]);
  const zoneId = fulfillment === "DELIVERY" ? zone?.id : undefined;
  const needsCity = fulfillment === "DELIVERY" && !zone;

  const priced = useQuery({
    queryKey: ["cart", "checkout", fulfillment, zoneId ?? ""],
    queryFn: () => api<Cart>(`/cart?fulfillment=${fulfillment}${zoneId ? `&zoneId=${zoneId}` : ""}`),
    placeholderData: (prev) => prev ?? baseCart.data,
  });
  const cart = priced.data ?? baseCart.data;

  const avail = useQuery({
    queryKey: ["availability", fulfillment, zoneId ?? "", cart?.capacityUnits, cart?.leadTimeHours],
    queryFn: () => api<Availability>(`/checkout/availability?fulfillment=${fulfillment}&days=35${zoneId ? `&zoneId=${zoneId}` : ""}`),
    enabled: Boolean(cart && cart.lines.length) && !needsCity,
  });
  const days = avail.data?.days ?? [];
  const day = days.find((d) => d.day === date);
  // A date or time that stops being possible (another area, a fuller kitchen) is cleared.
  // The day chosen in the cake builder is offered first, while it is still free.
  const usedPreferred = useRef(false);
  useEffect(() => {
    if (!avail.data) return;
    const want = cart?.preferredDay;
    if (!date && want && !usedPreferred.current) {
      usedPreferred.current = true;
      if (days.some((d) => d.day === want && d.open && d.slots.some((s) => s.available))) setValue("date", want);
      return;
    }
    if (date && !day?.open) setValue("date", "");
    else if (slot && day && !day.slots.some((s) => s.key === slot && s.available)) setValue("slot", "");
  }, [avail.data, date, slot, day, days, cart?.preferredDay, setValue]);

  const key = useRef(newIdempotencyKey());
  const [serverError, setServerError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    setPlacing(true);
    try {
      const body = { ...v, address: v.fulfillment === "DELIVERY" ? v.address : undefined };
      const placed = await api<Placed>("/checkout", { method: "POST", body, idempotencyKey: key.current, locale });
      qc.removeQueries({ queryKey: ["cart"] });
      window.location.assign(placed.redirectUrl ?? `/${locale}/order/${placed.number}?t=${placed.trackingToken}`);
    } catch (e) {
      // A new attempt gets a new key, so a corrected form is not answered with the old error.
      key.current = newIdempotencyKey();
      const code = e instanceof ApiError ? e.code : undefined;
      setServerError(errorText(m, code));
      if (code === "capacity_full" || code === "slot_full" || code === "lead_time") {
        setValue("slot", "");
        void avail.refetch();
      }
      if (code === "cart_has_problems" || code === "coupon_invalid" || code === "gift_card_invalid") void priced.refetch();
      setPlacing(false);
    }
  });

  if (baseCart.isLoading) {
    return (
      <div className="wrap py-16" aria-busy="true">
        <div className="skeleton h-96" />
      </div>
    );
  }
  if (!cart || cart.lines.length === 0) {
    return (
      <div className="wrap empty-state">
        <p className="display t-2">{m.cart.empty}</p>
        <Link href={href("/shop")} className="btn btn-primary mt-8">
          {m.common.shopNow}
        </Link>
      </div>
    );
  }

  const e = formState.errors;
  const err = (path: string, fe: FieldError | undefined) => {
    const t = fieldText(m, path, fe, path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], getValues()));
    return t ? (
      <p className="field-error" id={`err-${path}`}>
        {t}
      </p>
    ) : null;
  };
  const aria = (path: string, fe: FieldError | undefined) => (fe ? { "aria-invalid": true as const, "aria-describedby": `err-${path}` } : {});
  const signInBlocked = !options.guestCheckout && !customer;
  const allCities = [...new Set(options.zones.flatMap((z) => z.cities))];

  return (
    <form className="wrap checkout-layout" onSubmit={onSubmit} noValidate>
      <div className="checkout-steps">
        {/* Your details */}
        <fieldset className="checkout-step">
          <legend className="display t-3">{m.checkout.details}</legend>
          {customer ? (
            <p className="small muted">{fmt(m.checkout.signedInAs, { email: customer.email })}</p>
          ) : (
            <p className="small muted">
              {options.guestCheckout ? `${m.checkout.guest} ` : null}
              <Link href={`${href("/account/login")}?next=${encodeURIComponent(href("/checkout"))}`} className="link">
                {m.checkout.haveAccount}
              </Link>
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="field sm:col-span-2">
              <label htmlFor="co-name">{m.checkout.name}</label>
              <input id="co-name" className="input" autoComplete="name" {...register("name")} {...aria("name", e.name)} />
              {err("name", e.name)}
            </div>
            <div className="field">
              <label htmlFor="co-email">{m.checkout.email}</label>
              <input id="co-email" className="input" type="email" autoComplete="email" dir="ltr" {...register("email")} {...aria("email", e.email)} />
              {err("email", e.email)}
            </div>
            <div className="field">
              <label htmlFor="co-phone">{m.checkout.phone}</label>
              <input id="co-phone" className="input" type="tel" autoComplete="tel" dir="ltr" {...register("phone")} {...aria("phone", e.phone)} />
              {err("phone", e.phone)}
            </div>
          </div>
        </fieldset>

        {/* Delivery or pickup */}
        <fieldset className="checkout-step">
          <legend className="display t-3">{m.checkout.fulfilment}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.deliveryEnabled ? (
              <label className="choice">
                <input type="radio" value="DELIVERY" {...register("fulfillment")} />
                <span>{m.checkout.delivery}</span>
              </label>
            ) : null}
            {options.pickupEnabled ? (
              <label className="choice">
                <input type="radio" value="PICKUP" {...register("fulfillment")} />
                <span>{m.checkout.pickup}</span>
              </label>
            ) : null}
          </div>
          {fulfillment === "PICKUP" ? (
            <p className="notice">{fmt(m.checkout.pickupFrom, { address: text(options.pickupAddress) })}</p>
          ) : (
            <div className="grid gap-4">
              <p className="small muted">{fmt(m.checkout.areas, { zones: options.zones.map((z) => text(z.name)).join(", ") })}</p>
              {saved.data?.length ? (
                <div>
                  <p className="label mb-2">{m.checkout.savedAddresses}</p>
                  <div className="flex flex-wrap gap-2">
                    {saved.data.map((a) => (
                      <button key={a.id} type="button" className="choice !py-1.5 !text-sm" onClick={() => fillAddress(a)}>
                        {a.label || `${a.street}, ${a.city}`}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="field">
                  <label htmlFor="co-city">{m.checkout.city}</label>
                  <input id="co-city" className="input" list="co-cities" autoComplete="address-level2" {...register("address.city")} {...aria("address.city", e.address?.city)} />
                  <datalist id="co-cities">
                    {allCities.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  {err("address.city", e.address?.city)}
                  {zone ? (
                    <p className="small muted">
                      {fmt(m.checkout.zoneFound, { zone: text(zone.name), fee: zone.feeMinor ? money(zone.feeMinor) : m.checkout.free })}
                      {zone.freeOverMinor ? (
                        <>
                          <br />
                          {fmt(m.checkout.freeOver, { amount: money(zone.freeOverMinor) })}
                        </>
                      ) : null}
                    </p>
                  ) : city && city.trim().length > 2 ? (
                    <p className="small field-error">{m.checkout.noZone}</p>
                  ) : null}
                </div>
                <div className="field">
                  <label htmlFor="co-street">{m.checkout.street}</label>
                  <input id="co-street" className="input" autoComplete="address-line1" {...register("address.street")} {...aria("address.street", e.address?.street)} />
                  {err("address.street", e.address?.street)}
                </div>
                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                  <div className="field">
                    <label htmlFor="co-building">{m.checkout.building}</label>
                    <input id="co-building" className="input" {...register("address.building")} />
                  </div>
                  <div className="field">
                    <label htmlFor="co-floor">{m.checkout.floor}</label>
                    <input id="co-floor" className="input" {...register("address.floor")} />
                  </div>
                  <div className="field">
                    <label htmlFor="co-apt">{m.checkout.apartment}</label>
                    <input id="co-apt" className="input" {...register("address.apartment")} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="co-recipient">{m.checkout.recipient}</label>
                  <input id="co-recipient" className="input" autoComplete="shipping name" {...register("address.recipient")} {...aria("address.recipient", e.address?.recipient)} />
                  {err("address.recipient", e.address?.recipient)}
                </div>
                <div className="field">
                  <label htmlFor="co-rphone">{m.checkout.recipientPhone}</label>
                  <input id="co-rphone" className="input" type="tel" dir="ltr" {...register("address.phone")} {...aria("address.phone", e.address?.phone)} />
                  {err("address.phone", e.address?.phone)}
                </div>
                <div className="field sm:col-span-2">
                  <label htmlFor="co-anotes">
                    {m.checkout.addressNotes} <span className="muted font-normal">({m.common.optional})</span>
                  </label>
                  <input id="co-anotes" className="input" {...register("address.notes")} />
                </div>
              </div>
            </div>
          )}
        </fieldset>

        {/* Date and time */}
        <fieldset className="checkout-step">
          <legend className="display t-3">{m.checkout.when}</legend>
          {needsCity ? (
            <p className="muted">{m.checkout.cityFirst}</p>
          ) : avail.isLoading ? (
            <div className="skeleton h-24" />
          ) : days.every((d) => !d.open || !d.slots.some((s) => s.available)) ? (
            <p className="notice">{m.checkout.noDates}</p>
          ) : (
            <>
              <div className="day-picker scrollbar-none" role="radiogroup" aria-label={m.checkout.date} {...aria("date", e.date)}>
                {days.map((d) => {
                  const ok = d.open && d.slots.some((s) => s.available);
                  return (
                    <button
                      key={d.day}
                      type="button"
                      role="radio"
                      aria-checked={date === d.day}
                      disabled={!ok}
                      className="day"
                      onClick={() => {
                        setValue("date", d.day, { shouldValidate: true });
                        setValue("slot", "");
                      }}
                    >
                      <span className="small">{formatDay(d.day, locale, { weekday: "short" })}</span>
                      <span className="num text-xl">{formatDay(d.day, locale, { day: "numeric" })}</span>
                      <span className="small">{ok ? formatDay(d.day, locale, { month: "short" }) : dayReason(d.reason, m)}</span>
                    </button>
                  );
                })}
              </div>
              {err("date", e.date)}
              {day ? (
                <div className="mt-2">
                  <p className="label mb-2">
                    {m.checkout.slot}, {formatDay(day.day, locale)}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {day.slots.map((s) => (
                      <label key={s.key} className="choice" aria-disabled={!s.available}>
                        <input type="radio" value={s.key} disabled={!s.available} {...register("slot")} />
                        <span className="text-[0.95rem]">{text(s.label)}</span>
                        {!s.available ? <span className="small muted">{m.checkout.full}</span> : null}
                      </label>
                    ))}
                  </div>
                  {err("slot", e.slot)}
                </div>
              ) : null}
            </>
          )}
        </fieldset>

        {/* Extras */}
        <fieldset className="checkout-step">
          <legend className="sr-only">{m.checkout.notes}</legend>
          {options.giftMessages ? (
            <div className="field">
              <label htmlFor="co-gift">
                {m.checkout.giftMessage} <span className="muted font-normal">({m.common.optional})</span>
              </label>
              <textarea id="co-gift" className="textarea" rows={3} maxLength={300} {...register("giftMessage")} dir="auto" />
              <p className="small muted">{m.checkout.giftHint}</p>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="co-notes">
              {m.checkout.notes} <span className="muted font-normal">({m.common.optional})</span>
            </label>
            <textarea id="co-notes" className="textarea" rows={2} maxLength={600} {...register("notes")} dir="auto" />
          </div>
          <label className="check">
            <input type="checkbox" {...register("marketingOptIn")} />
            <span>{m.checkout.marketing}</span>
          </label>
        </fieldset>

        {/* Payment */}
        <fieldset className="checkout-step">
          <legend className="display t-3">{m.checkout.payment}</legend>
          {options.payments.length === 0 ? <p className="notice">{m.errors.payment_unavailable}</p> : null}
          <div className="grid gap-2">
            {options.payments.map((p) => (
              <label key={p.key} className="choice">
                <input type="radio" value={p.key} {...register("paymentProvider")} />
                <span>{text(p.label)}</span>
              </label>
            ))}
          </div>
          {options.payments.find((p) => p.key === provider)?.test ? <p className="small muted">{m.checkout.testMode}</p> : <p className="small muted">{m.checkout.secure}</p>}
        </fieldset>
      </div>

      <aside className="checkout-summary" aria-label={m.checkout.review}>
        <h2 className="display t-3">{m.checkout.review}</h2>
        <div className="max-h-[22rem] overflow-y-auto">
          <CartLines cart={cart} compact />
        </div>
        <CartTotals cart={cart} />
        <label className="check">
          <input type="checkbox" {...register("acceptTerms")} {...aria("acceptTerms", e.acceptTerms)} />
          <span>
            {m.checkout.terms}{" "}
            (
            <Link href={href("/terms")} className="link" target="_blank">
              {m.nav.terms}
            </Link>
            )
          </span>
        </label>
        {err("acceptTerms", e.acceptTerms)}
        {signInBlocked ? <p className="field-error">{m.errors.sign_in_required}</p> : null}
        {serverError ? (
          <p className="field-error" role="alert">
            {serverError}
          </p>
        ) : null}
        {Object.keys(e).length > 0 && formState.isSubmitted ? (
          <p className="field-error" role="alert">
            {m.errors.invalid_input}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary btn-block" disabled={placing || cart.hasProblems || signInBlocked || options.payments.length === 0}>
          {placing ? <span className="spinner" /> : null}
          {placing ? m.checkout.placing : fmt(m.checkout.pay, { total: money(cart.totalMinor) })}
        </button>
      </aside>
    </form>
  );
}
