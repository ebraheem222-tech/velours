import Link from "next/link";
import { formatMoney, ORDER_STATUS_NAMES, pickText, TRACKING_STEPS, type Locale, type OrderStatus } from "@velours/shared";
import { fmt } from "@/lib/fmt";
import { formatDate, formatDay } from "@/lib/format";
import type { Messages } from "@/lib/messages";
import type { PublicOrder } from "@/lib/types";
import { PayAgain } from "./PayAgain";

/** An order as its customer sees it: what, when, where, how far along, and what it cost. */
export function OrderView({
  order: o,
  locale,
  m,
  pickupAddress,
  intro,
  showTrackLink,
}: {
  order: PublicOrder;
  locale: Locale;
  m: Messages;
  pickupAddress: string;
  intro?: React.ReactNode;
  showTrackLink?: boolean;
}) {
  const money = (n: number) => formatMoney(n, "ILS", locale);
  const t = (x: Parameters<typeof pickText>[0]) => pickText(x, locale);
  const hasDesign = o.items.some((i) => i.type === "CUSTOM_CAKE");
  const a = o.address;
  const where =
    o.fulfillment === "PICKUP"
      ? fmt(m.checkout.pickupFrom, { address: pickupAddress })
      : [a?.street, a?.building, a?.city].filter(Boolean).join(", ") || a?.city || "";
  const step = progressIndex(o.status);

  return (
    <div className="wrap order-view">
      <header className="order-head">
        {intro}
        <p className="small muted mt-2 num">{fmt(m.order.number, { number: o.number })}</p>
        <p className="mt-1">
          <span className="tag">{t(ORDER_STATUS_NAMES[o.status])}</span>
        </p>
        {o.status === "PENDING_PAYMENT" && o.canPay ? (
          <div className="mt-6 grid gap-3">
            <p>{m.order.unpaid}</p>
            <PayAgain number={o.number} token={o.trackingToken} label={m.order.payNow} />
          </div>
        ) : null}
        {o.status === "EXPIRED" ? <p className="notice mt-6">{m.order.expired}</p> : null}
        {hasDesign && ["PAID", "AWAITING_APPROVAL"].includes(o.status) ? <p className="notice mt-6">{m.order.designReview}</p> : null}
      </header>

      {step >= 0 ? (
        <ol className="order-progress" aria-label={m.order.timeline}>
          {progressSteps(o).map((s, i) => (
            <li key={s} data-done={i <= step} aria-current={i === step ? "step" : undefined}>
              <span className="small">{t(ORDER_STATUS_NAMES[s])}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="order-grid">
        <section aria-labelledby="h-when">
          <h2 id="h-when" className="label">
            {m.order.when}
          </h2>
          <p className="mt-1">
            {formatDay(o.day, locale)}
            {o.slotLabel ? <span className="muted">, {t(o.slotLabel)}</span> : null}
          </p>
          <h2 className="label mt-6">{m.order.where}</h2>
          <p className="mt-1">{o.fulfillment === "DELIVERY" ? `${m.checkout.delivery}: ${where}` : where}</p>
          {o.giftMessage ? (
            <>
              <h2 className="label mt-6">{m.checkout.giftMessage}</h2>
              <p className="mt-1 italic">“{o.giftMessage}”</p>
            </>
          ) : null}
          {o.events.length ? (
            <>
              <h2 className="label mt-8">{m.order.timeline}</h2>
              <ol className="order-events mt-3">
                {o.events.map((e, i) => (
                  <li key={i}>
                    <time className="small muted" dateTime={e.at}>
                      {formatDate(e.at, locale)}
                    </time>
                    <span>{eventText(e, m, locale)}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </section>

        <section aria-labelledby="h-items" className="order-items">
          <h2 id="h-items" className="label">
            {m.order.items}
          </h2>
          <ul className="mt-3 divide-y divide-line">
            {o.items.map((i) => (
              <li key={i.id} className="flex gap-4 py-4">
                <span className="media h-16 w-16 shrink-0" aria-hidden="true">
                  {i.imageUrl ? <img src={i.imageUrl} alt="" className="h-full w-full object-contain" loading="lazy" /> : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {i.quantity > 1 ? <span className="num">{i.quantity} × </span> : null}
                    {i.type === "CUSTOM_CAKE" ? m.cart.customCake : t(i.name)}
                  </p>
                  {i.variantName ? <p className="small muted">{t(i.variantName)}</p> : null}
                  {(i.options ?? []).map((op, k) => (
                    <p key={k} className="small muted">
                      {t(op.group)}: {t(op.name)}
                    </p>
                  ))}
                  {i.inscription ? <p className="small muted">{fmt(m.cart.inscription, { text: i.inscription })}</p> : null}
                </div>
                <p className="num shrink-0">{money(i.lineTotalMinor)}</p>
              </li>
            ))}
          </ul>
          <dl className="order-totals mt-4 grid gap-1.5">
            <Row label={m.cart.subtotal} value={money(o.subtotalMinor)} />
            {o.discountMinor > 0 ? <Row label={m.cart.discount} value={`−${money(o.discountMinor)}`} /> : null}
            {o.fulfillment === "DELIVERY" ? <Row label={m.checkout.deliveryFee} value={o.deliveryFeeMinor ? money(o.deliveryFeeMinor) : m.checkout.free} /> : null}
            {o.giftCardMinor > 0 ? <Row label={m.cart.giftCard} value={`−${money(o.giftCardMinor)}`} /> : null}
            <Row label={m.cart.total} value={money(o.totalMinor)} strong />
            {o.refundedMinor > 0 ? <Row label={fmt(m.order.refunded, { amount: "" }).trim()} value={money(o.refundedMinor)} /> : null}
          </dl>
        </section>
      </div>

      <p className="small muted mt-12 max-w-[60ch]">{m.order.contactUs}</p>
      {showTrackLink && o.trackingToken ? (
        <Link href={`/${locale}/track/${o.number}?t=${o.trackingToken}`} className="link small mt-3 inline-block">
          {m.order.track}
        </Link>
      ) : null}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-line pt-2 text-lg font-medium" : ""}`}>
      <dt>{label}</dt>
      <dd className="num">{value}</dd>
    </div>
  );
}

function progressSteps(o: PublicOrder): OrderStatus[] {
  const last: OrderStatus = o.fulfillment === "PICKUP" ? "PICKED_UP" : "DELIVERED";
  const steps = TRACKING_STEPS.filter((s) => s !== "DELIVERED" && (o.fulfillment === "DELIVERY" || s !== "OUT_FOR_DELIVERY"));
  return [...steps, last];
}

/** How far along the order is, or -1 when it is not on the way (unpaid, cancelled, expired). */
function progressIndex(status: OrderStatus): number {
  const order: OrderStatus[] = ["PAID", "CONFIRMED", "IN_PRODUCTION", "READY", "OUT_FOR_DELIVERY", "DELIVERED"];
  if (status === "AWAITING_APPROVAL") return 0;
  if (status === "PICKED_UP") return 5;
  const i = order.indexOf(status);
  if (i < 0) return -1;
  return status === "DELIVERED" ? 5 : i;
}

function eventText(e: { type: string; message: string }, m: Messages, locale: Locale): string {
  switch (e.type) {
    case "created":
      return m.order.evCreated;
    case "paid":
      return m.order.evPaid;
    case "payment_failed":
      return m.order.evPaymentFailed;
    case "late_payment":
      return m.order.evLatePayment;
    case "expired":
      return pickText(ORDER_STATUS_NAMES.EXPIRED, locale);
    case "refund":
      return m.order.evRefund;
    case "design": {
      const [decision, ...note] = e.message.split(": ");
      const head = decision === "APPROVED" ? m.order.evDesignApproved : m.order.evDesignRejected;
      return note.length ? `${head}: ${note.join(": ")}` : head;
    }
    case "status": {
      const [status, ...note] = e.message.split(": ");
      const name = ORDER_STATUS_NAMES[status as OrderStatus];
      const head = name ? pickText(name, locale) : status!;
      return note.length ? `${head}: ${note.join(": ")}` : head;
    }
    case "rescheduled": {
      const day = e.message.split("→").pop()?.trim() ?? "";
      return fmt(m.order.evRescheduled, { date: /^\d{4}-\d{2}-\d{2}$/.test(day) ? formatDay(day, locale) : day });
    }
    case "message":
      return `${m.order.evMessage}: ${e.message}`;
    default:
      return e.message;
  }
}
