"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ALLERGEN_NAMES, ORDER_STATUS_NAMES, PRODUCTION_STATUSES, type AllergenKey, type LocalizedText, type OrderStatus } from "@velours/shared";
import { Check, ErrorBox, Loading, PageHead, Spinner, Tag, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { common } from "@/i18n/common";
import { orders as ordersT, orderWords } from "@/i18n/orders";
import { api, newKey } from "@/lib/api";
import { dateTime, day as dayLabel, money, toMinor, todayKey } from "@/lib/format";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";
import { STAGE, TASK_STATUS } from "@/lib/production";
import { statusTone } from "@/lib/status";

interface Item {
  id: string;
  productType: string;
  slug: string | null;
  name: LocalizedText;
  variantName: LocalizedText | null;
  options: { group: LocalizedText; name: LocalizedText; priceMinor: number }[] | null;
  inscription: string | null;
  cake: { config: { inscription?: string; instructions?: string }; lines: { name: LocalizedText; amountMinor: number }[]; servings: number } | null;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  allergens: string[];
  imageUrl: string | null;
}
export interface OrderDetail {
  id: string;
  number: string;
  email: string;
  phone: string;
  name: string;
  locale: string;
  status: OrderStatus;
  paymentStatus: string;
  productionStatus: string;
  fulfillment: "DELIVERY" | "PICKUP";
  day: string;
  slotKey: string;
  slotLabel: LocalizedText;
  address: { recipient: string; phone: string; city: string; street: string; building?: string; floor?: string; apartment?: string; notes?: string } | null;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  giftCardMinor: number;
  taxMinor: number;
  totalMinor: number;
  refundedMinor: number;
  couponCode: string | null;
  giftMessage: string | null;
  notes: string | null;
  requiresApproval: boolean;
  approvalStatus: string | null;
  createdAt: string;
  items: Item[];
  payments: { id: string; provider: string; providerRef: string | null; amountMinor: number; status: string; failureReason: string | null; createdAt: string }[];
  refunds: { id: string; amountMinor: number; reason: string; status: string; error: string | null; createdAt: string }[];
  events: { id: string; type: string; message: string | null; actorId: string | null; visibleToCustomer: boolean; createdAt: string }[];
  tasks: { id: string; orderItemId: string | null; day: string; stage: string; title: string; status: string; dueTime: string | null; assignee: { id: string; name: string } | null }[];
  user: { id: string; name: string; email: string; createdAt: string } | null;
  references: { id: string; url: string }[];
  actors: Record<string, string>;
  allowedStatuses: OrderStatus[];
  refundableMinor: number;
}

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT(ordersT);
  const q = useQuery({ queryKey: ["order", id], queryFn: () => api<OrderDetail>(`/admin/orders/${id}`) });
  return (
    <>
      <p className="m-0 mb-2 small">
        <Link href="/orders" className="link">
          {t.back}
        </Link>
      </p>
      {q.isLoading ? <Loading h={480} /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : q.data ? <Order o={q.data} /> : null}
    </>
  );
}

function useOrderAction<B>(id: string, path: string, done: string) {
  const qc = useQueryClient();
  const err = useErrorText();
  return useMutation({
    mutationFn: (body: B) => api(`/admin/orders/${id}/${path}`, { method: "POST", body }),
    onSuccess: () => {
      toast(done);
      void qc.invalidateQueries({ queryKey: ["order", id] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(err(e), true),
  });
}

function Order({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const w = useT(orderWords);
  const locale = useLocale();
  const text = useText();
  const can = useCan();
  return (
    <>
      <PageHead
        title={`${t.number} ${o.number}`}
        intro={
          <span className="flex flex-wrap items-center gap-2">
            <Tag tone={statusTone(o.status)}>{text(ORDER_STATUS_NAMES[o.status])}</Tag>
            <Tag tone={o.paymentStatus === "PAID" ? "ok" : o.paymentStatus === "FAILED" ? "bad" : o.paymentStatus.includes("REFUND") ? "warn" : undefined}>
              {w.payment[o.paymentStatus as keyof typeof w.payment] ?? o.paymentStatus}
            </Tag>
            <span className="small">{fmt(t.placed, { date: dateTime(o.createdAt, locale) })}</span>
          </span>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="grid gap-5">
          {o.requiresApproval ? <Design o={o} /> : null}
          <Items o={o} />
          {o.references.length ? (
            <section className="sheet sheet-pad">
              <h2>{t.references}</h2>
              <div className="flex flex-wrap gap-3">
                {o.references.map((r) => (
                  <a key={r.id} href={r.url} target="_blank" rel="noopener">
                    <img src={r.url} alt="" className="h-40 w-40 rounded object-cover" style={{ border: "1px solid var(--a-line)" }} />
                  </a>
                ))}
              </div>
            </section>
          ) : null}
          {o.tasks.length ? <Tasks o={o} /> : null}
          <Timeline o={o} />
        </div>
        <div className="grid gap-5">
          <StatusCard o={o} />
          {can("production.manage") ? <Kitchen o={o} /> : null}
          <Schedule o={o} />
          <Customer o={o} />
          <Money o={o} />
        </div>
      </div>
    </>
  );
}

function StatusCard({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const text = useText();
  const can = useCan();
  const [note, setNote] = useState("");
  const confirm = useConfirm();
  const move = useOrderAction<{ status: OrderStatus; note?: string }>(o.id, "status", t.statusChanged);
  if (!can("orders.update")) return null;
  const next = o.allowedStatuses;
  return (
    <section className="sheet sheet-pad">
      <h2>{t.nextStep}</h2>
      {next.length ? (
        <>
          <div className="flex flex-wrap gap-2">
            {next.map((s) => (
              <button
                key={s}
                type="button"
                className={`btn ${s === "CANCELLED" ? "btn-danger" : "btn-primary"}`}
                disabled={move.isPending}
                onClick={async () => {
                  if (s === "CANCELLED" && !(await confirm.ask(fmt(t.confirmCancel, { number: o.number })))) return;
                  move.mutate({ status: s, ...(note.trim() ? { note: note.trim() } : {}) }, { onSuccess: () => setNote("") });
                }}
              >
                {text(ORDER_STATUS_NAMES[s])}
              </button>
            ))}
          </div>
          <div className="field mt-3">
            <label htmlFor="st-note">{t.statusNote}</label>
            <input id="st-note" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </>
      ) : (
        <p className="muted m-0">{t.noNext}</p>
      )}
      {confirm.node}
    </section>
  );
}

function Kitchen({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const w = useT(orderWords);
  const save = useOrderAction<{ productionStatus: string }>(o.id, "production", t.kitchenSaved);
  const closed = ["DELIVERED", "PICKED_UP", "CANCELLED", "EXPIRED", "PAYMENT_FAILED", "PENDING_PAYMENT"].includes(o.status);
  return (
    <section className="sheet sheet-pad">
      <h2>{t.kitchen}</h2>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.kitchen}>
        {PRODUCTION_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={o.productionStatus === s}
            disabled={closed || save.isPending}
            className={`btn btn-small ${o.productionStatus === s ? "btn-primary" : ""}`}
            onClick={() => o.productionStatus !== s && save.mutate({ productionStatus: s })}
          >
            {w.production[s]}
          </button>
        ))}
      </div>
    </section>
  );
}

function Design({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const can = useCan();
  const [note, setNote] = useState("");
  const confirm = useConfirm();
  const decide = useOrderAction<{ decision: string; note: string }>(o.id, "design", t.designSaved);
  const label: Record<string, string> = { APPROVED: t.approved, CHANGES_REQUESTED: t.changes, REJECTED: t.rejected, PENDING: t.pending };
  const lastDecision = [...o.events].reverse().find((e) => e.type === "design")?.message?.split(": ").slice(1).join(": ");
  const open = o.status === "AWAITING_APPROVAL" || (o.approvalStatus !== "APPROVED" && o.approvalStatus !== "REJECTED" && ["PAID", "AWAITING_APPROVAL"].includes(o.status));
  return (
    <section className="sheet sheet-pad" style={open ? { borderColor: "var(--a-warn)" } : undefined}>
      <h2 className="flex items-center gap-2">
        {t.design}
        <Tag tone={o.approvalStatus === "APPROVED" ? "ok" : o.approvalStatus === "REJECTED" ? "bad" : "warn"}>{label[o.approvalStatus ?? "PENDING"] ?? o.approvalStatus}</Tag>
      </h2>
      {!open && lastDecision ? (
        <p className="small m-0">
          <bdi>{lastDecision}</bdi>
        </p>
      ) : null}
      {open && can("production.approve") ? (
        <>
          <p className="small muted mt-0">{t.designPending}</p>
          <div className="field">
            <label htmlFor="d-note">{t.designNote}</label>
            <textarea id="d-note" className="textarea" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="hint">{t.designNoteHint}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "APPROVED", note })}>
              {t.approve}
            </button>
            <button type="button" className="btn" disabled={decide.isPending || note.trim().length < 3} onClick={() => decide.mutate({ decision: "CHANGES_REQUESTED", note })}>
              {t.askChanges}
            </button>
            {can("orders.refund") ? (
              <button
                type="button"
                className="btn btn-danger"
                disabled={decide.isPending || note.trim().length < 3}
                onClick={async () => {
                  if (await confirm.ask(fmt(t.confirmCancel, { number: o.number }))) decide.mutate({ decision: "REJECTED", note });
                }}
              >
                {t.reject}
              </button>
            ) : null}
          </div>
          {confirm.node}
        </>
      ) : null}
    </section>
  );
}

function Items({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const text = useText();
  const locale = useLocale();
  return (
    <section className="sheet">
      <h2 className="sheet-pad pb-0">{t.items}</h2>
      <ul className="m-0 list-none p-0">
        {o.items.map((i) => (
          <li key={i.id} className="flex gap-4 px-5 py-4" style={{ borderTop: "1px solid var(--a-line)" }}>
            {i.imageUrl ? (
              <img src={i.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded object-cover" />
            ) : (
              <span className="h-20 w-20 shrink-0 rounded" style={{ background: "var(--a-sheet-alt)" }} />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="m-0 font-medium">
                  <span className="num">{i.quantity} × </span>
                  {text(i.name)}
                  {i.variantName ? <span className="muted">, {text(i.variantName)}</span> : null}
                </p>
                <span className="num">{money(i.lineTotalMinor, locale, o.currency)}</span>
              </div>
              {i.options?.length ? (
                <p className="small muted m-0 mt-1">
                  {i.options.map((op, k) => (
                    <span key={k}>
                      {k ? ", " : ""}
                      {text(op.group)}: {text(op.name)}
                    </span>
                  ))}
                </p>
              ) : null}
              {i.cake ? (
                <div className="small mt-2 grid gap-1">
                  <p className="m-0 muted">{fmt(t.serves, { n: i.cake.servings })}</p>
                  <ul className="m-0 grid list-none gap-0.5 p-0 sm:grid-cols-2">
                    {i.cake.lines.map((l, k) => (
                      <li key={k}>{text(l.name)}</li>
                    ))}
                  </ul>
                  {i.cake.config.instructions ? (
                    <p className="m-0 mt-1">
                      <span className="muted">{t.instructions}: </span>
                      {i.cake.config.instructions}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {i.inscription || i.cake?.config.inscription ? (
                <p className="small m-0 mt-2 rounded px-3 py-2" style={{ background: "var(--a-sheet-alt)" }}>
                  <span className="muted">{t.inscription}: </span>
                  <span dir="auto" className="font-medium">
                    {i.inscription || i.cake?.config.inscription}
                  </span>
                </p>
              ) : null}
              {i.allergens.length ? (
                <p className="tiny muted m-0 mt-2">
                  {t.allergens}: {i.allergens.map((a) => (ALLERGEN_NAMES[a as AllergenKey] ? text(ALLERGEN_NAMES[a as AllergenKey]) : a)).join(", ")}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {o.giftMessage || o.notes ? (
        <div className="grid gap-3 px-5 py-4" style={{ borderTop: "1px solid var(--a-line)" }}>
          {o.giftMessage ? (
            <p className="small m-0">
              <span className="muted">{t.giftMessage}: </span>
              <span dir="auto">{o.giftMessage}</span>
            </p>
          ) : null}
          {o.notes ? (
            <p className="small m-0">
              <span className="muted">{t.customerNotes}: </span>
              <span dir="auto">{o.notes}</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Tasks({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const text = useText();
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const tick = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api(`/admin/tasks/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["order", o.id] }),
    onError: (e) => toast(err(e), true),
  });
  return (
    <section className="sheet">
      <h2 className="sheet-pad pb-0">{t.tasks}</h2>
      <div className="table-wrap">
        <table className="data">
          <tbody>
            {o.tasks.map((k) => (
              <tr key={k.id}>
                <td style={{ width: "2.5rem" }}>
                  <input
                    type="checkbox"
                    aria-label={text(STAGE[k.stage] ?? { en: k.stage })}
                    checked={k.status === "DONE"}
                    disabled={tick.isPending}
                    onChange={(e) => tick.mutate({ id: k.id, status: e.target.checked ? "DONE" : "TODO" })}
                    style={{ accentColor: "var(--a-ink)", width: "1.05rem", height: "1.05rem" }}
                  />
                </td>
                <td className="whitespace-nowrap">{dayLabel(k.day, locale)}</td>
                <td>
                  <span className="font-medium">{text(STAGE[k.stage] ?? { en: k.stage })}</span>
                  {(() => {
                    const item = o.items.find((i) => i.id === k.orderItemId);
                    return item ? <span className="muted small"> {`${item.quantity} × ${text(item.name)}`}</span> : null;
                  })()}
                </td>
                <td className="small">{k.assignee?.name ?? <span className="muted">{t.unassigned}</span>}</td>
                <td className="end">
                  <Tag tone={k.status === "DONE" ? "ok" : k.status === "DOING" ? "info" : undefined}>{text(TASK_STATUS[k.status] ?? { en: k.status })}</Tag>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Timeline({ o }: { o: OrderDetail }) {
  const join = useJoin();
  const t = useT(ordersT);
  const w = useT(orderWords);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const can = useCan();
  const [message, setMessage] = useState("");
  const [toCustomer, setToCustomer] = useState(false);
  const add = useOrderAction<{ message: string; toCustomer: boolean }>(o.id, "notes", toCustomer ? t.messageSent : t.noteSaved);
  const readable = (e: OrderDetail["events"][number]) => {
    if (!e.message) return "";
    if (e.type === "status") {
      const [s, ...rest] = e.message.split(": ");
      const name = ORDER_STATUS_NAMES[s as OrderStatus];
      return name ? [text(name), rest.join(": ")].filter(Boolean).join(": ") : e.message;
    }
    if (e.type === "production") return w.production[e.message as keyof typeof w.production] ?? e.message;
    if (e.type === "design") {
      const [d, ...rest] = e.message.split(": ");
      const name = ({ APPROVED: t.approved, CHANGES_REQUESTED: t.changes, REJECTED: t.rejected } as Record<string, string>)[d ?? ""];
      return name ? [name, rest.join(": ")].filter(Boolean).join(": ") : e.message;
    }
    if (e.type === "paid" || e.type === "created") return "";
    return e.message;
  };
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!message.trim()) return;
    add.mutate({ message: message.trim(), toCustomer }, { onSuccess: () => setMessage("") });
  };
  return (
    <section className="sheet sheet-pad">
      <h2>{t.timeline}</h2>
      <ol className="m-0 grid list-none gap-3 p-0">
        {[...o.events].reverse().map((e) => (
          <li key={e.id} className="grid gap-0.5" style={{ borderInlineStart: `2px solid ${e.visibleToCustomer ? "var(--a-gold)" : "var(--a-line)"}`, paddingInlineStart: "0.8rem" }}>
            <span className="small">
              <b className="font-medium">{w.events[e.type] ?? e.type}</b>
              {readable(e) ? (
                <>
                  : <bdi>{readable(e)}</bdi>
                </>
              ) : null}
            </span>
            <span className="tiny muted">
              {join(dateTime(e.createdAt, locale), e.actorId ? fmt(t.by, { name: o.actors[e.actorId] ?? "—" }) : t.system, e.visibleToCustomer && t.customerSaw)}
            </span>
          </li>
        ))}
      </ol>
      {can("orders.update") ? (
        <form onSubmit={submit} className="mt-5 grid gap-2">
          <label htmlFor="n-msg" className="field-label">
            {t.note}
          </label>
          <textarea id="n-msg" className="textarea" rows={2} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            {can("orders.message") ? <Check label={t.toCustomer} checked={toCustomer} onChange={setToCustomer} /> : <span className="hint">{t.noteHint}</span>}
            <button type="submit" className="btn" disabled={add.isPending || !message.trim()}>
              {add.isPending ? <Spinner /> : null}
              {c.actions.add}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

function Schedule({ o }: { o: OrderDetail }) {
  const join = useJoin();
  const t = useT(ordersT);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(o.day);
  const [slot, setSlot] = useState(o.slotKey);
  const [over, setOver] = useState(false);
  const [notify, setNotify] = useState(true);
  const slots = useQuery({
    queryKey: ["slots"],
    queryFn: () => api<{ key: string; label: LocalizedText; fulfillment: string; isActive: boolean }[]>("/admin/slots"),
    enabled: open,
  });
  const move = useOrderAction<{ date: string; slot: string; overCapacity: boolean; notify: boolean }>(o.id, "reschedule", t.rescheduled);
  const closed = ["DELIVERED", "PICKED_UP", "CANCELLED", "EXPIRED", "PAYMENT_FAILED"].includes(o.status);
  return (
    <section className="sheet sheet-pad">
      <h2>{t.schedule}</h2>
      <p className="m-0 font-medium">{dayLabel(o.day, locale, { weekday: "long", day: "numeric", month: "long" })}</p>
      <p className="m-0 small muted">
        {join(o.fulfillment === "DELIVERY" ? t.delivery : t.pickup, text(o.slotLabel))}
      </p>
      {can("orders.update") && !closed ? (
        open ? (
          <form
            className="mt-4 grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              move.mutate({ date, slot, overCapacity: over, notify }, { onSuccess: () => setOpen(false) });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="field">
                <label htmlFor="r-day">{t.newDay}</label>
                <input id="r-day" type="date" className="input" min={todayKey()} required value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="r-slot">{t.newTime}</label>
                <select id="r-slot" className="select" value={slot} onChange={(e) => setSlot(e.target.value)}>
                  {(slots.data ?? [])
                    .filter((s) => s.isActive && (s.fulfillment === "BOTH" || s.fulfillment === o.fulfillment || !s.fulfillment))
                    .map((s) => (
                      <option key={s.key} value={s.key}>
                        {text(s.label)}
                      </option>
                    ))}
                  {!slots.data ? <option value={o.slotKey}>{text(o.slotLabel)}</option> : null}
                </select>
              </div>
            </div>
            <Check label={t.overCapacity} checked={over} onChange={setOver} />
            <Check label={t.notify} checked={notify} onChange={setNotify} />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                {c.actions.cancel}
              </button>
              <button type="submit" className="btn btn-primary" disabled={move.isPending}>
                {move.isPending ? <Spinner /> : null}
                {c.actions.save}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn-small mt-3" onClick={() => setOpen(true)}>
            {t.reschedule}
          </button>
        )
      ) : null}
    </section>
  );
}

function Customer({ o }: { o: OrderDetail }) {
  const join = useJoin();
  const t = useT(ordersT);
  const locale = useLocale();
  const a = o.address;
  return (
    <section className="sheet sheet-pad">
      <h2>{t.contact}</h2>
      <p className="m-0 font-medium">{o.name}</p>
      <p className="m-0 small">
        <a href={`mailto:${o.email}`} className="link" dir="ltr">
          {o.email}
        </a>
      </p>
      <p className="m-0 small">
        <a href={`tel:${o.phone}`} className="link" dir="ltr">
          {o.phone}
        </a>
      </p>
      <p className="tiny muted m-0 mt-1">{o.user ? fmt(t.account, { date: dayLabel(o.user.createdAt.slice(0, 10), locale, { day: "numeric", month: "short", year: "numeric" }) }) : t.guest}</p>
      {a ? (
        <div className="mt-4">
          <p className="field-label m-0">{t.address}</p>
          <address className="small not-italic">
            <bdi>{a.recipient}</bdi>
            <br />
            <span dir="ltr">{a.phone}</span>
            <br />
            <bdi>{join(`${a.street} ${a.building ?? ""}`.trim(), a.floor && fmt(t.floor, { v: a.floor }), a.apartment && fmt(t.apartment, { v: a.apartment }))}</bdi>
            <br />
            <bdi>{a.city}</bdi>
            {a.notes ? (
              <>
                <br />
                <span className="muted">{a.notes}</span>
              </>
            ) : null}
          </address>
        </div>
      ) : null}
    </section>
  );
}

function Money({ o }: { o: OrderDetail }) {
  const join = useJoin();
  const w = useT(orderWords);
  const t = useT(ordersT);
  const locale = useLocale();
  const m = (v: number) => money(v, locale, o.currency);
  const row = (label: string, value: number, neg = false) =>
    value ? (
      <div className="flex justify-between gap-3">
        <dt className="muted">{label}</dt>
        <dd className="num m-0" dir="ltr">
          {neg ? `−${m(value)}` : m(value)}
        </dd>
      </div>
    ) : null;
  return (
    <section className="sheet sheet-pad">
      <h2>{t.money}</h2>
      <dl className="small m-0 grid gap-1">
        {row(t.subtotal, o.subtotalMinor)}
        {row(o.couponCode ? `${t.discount} (${fmt(t.coupon, { code: o.couponCode })})` : t.discount, o.discountMinor, true)}
        {row(t.deliveryFee, o.deliveryFeeMinor)}
        {row(t.giftCard, o.giftCardMinor, true)}
        <div className="flex justify-between gap-3 border-t pt-1 font-medium" style={{ borderColor: "var(--a-line)" }}>
          <dt>{t.total}</dt>
          <dd className="num m-0">{m(o.totalMinor)}</dd>
        </div>
        {o.taxMinor ? (
          <div className="flex justify-between gap-3 tiny">
            <dt className="muted">{t.tax}</dt>
            <dd className="num m-0 muted">{m(o.taxMinor)}</dd>
          </div>
        ) : null}
        {row(t.refunded, o.refundedMinor, true)}
      </dl>
      {o.payments.length ? (
        <>
          <p className="field-label mb-1 mt-4">{t.payments}</p>
          <ul className="small m-0 grid list-none gap-1 p-0">
            {o.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2">
                <span>
                  {p.provider === "sandbox" ? w.testPayments : p.provider} <Tag tone={p.status === "SUCCEEDED" ? "ok" : p.status === "FAILED" ? "bad" : undefined}>{w.record[p.status] ?? p.status}</Tag>
                </span>
                <span className="num">{m(p.amountMinor)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {o.refunds.length ? (
        <>
          <p className="field-label mb-1 mt-4">{t.refunds}</p>
          <ul className="small m-0 grid list-none gap-1 p-0">
            {o.refunds.map((r) => (
              <li key={r.id}>
                <div className="flex justify-between gap-2">
                  <span>
                    {dateTime(r.createdAt, locale)} <Tag tone={r.status === "SUCCEEDED" ? "ok" : r.status === "FAILED" ? "bad" : undefined}>{w.record[r.status] ?? r.status}</Tag>
                  </span>
                  <span className="num">{m(r.amountMinor)}</span>
                </div>
                <div className="tiny muted" dir="auto">
                  {join(r.reason, r.error)}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {o.refundableMinor > 0 ? <Refund o={o} /> : null}
    </section>
  );
}

function Refund({ o }: { o: OrderDetail }) {
  const t = useT(ordersT);
  const c = useT(common);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState((o.refundableMinor / 100).toFixed(2));
  const [reason, setReason] = useState("");
  // One key per refund attempt, so a retry after a dropped connection can never refund twice.
  const [key, setKey] = useState(newKey);
  const m = (v: number) => money(v, locale, o.currency);
  const minor = toMinor(amount);
  const valid = minor !== null && minor > 0 && minor <= o.refundableMinor && reason.trim().length >= 3;
  const refund = useMutation({
    mutationFn: () => api<{ status: string; error: string | null }>(`/admin/orders/${o.id}/refund`, { method: "POST", body: { amountMinor: minor, reason: reason.trim() }, idempotencyKey: key }),
    onSuccess: (r) => {
      if (r.status === "FAILED") toast(fmt(t.refundFailed, { error: r.error ?? "" }), true);
      else {
        toast(t.refundDone);
        setOpen(false);
        setReason("");
      }
      setKey(newKey());
      void qc.invalidateQueries({ queryKey: ["order", o.id] });
    },
    onError: (e) => toast(err(e), true),
  });
  if (!open) {
    return (
      <button type="button" className="btn btn-small mt-4" onClick={() => setOpen(true)}>
        {t.refund}
      </button>
    );
  }
  return (
    <form
      className="mt-4 grid gap-3 rounded p-3"
      style={{ background: "var(--a-sheet-alt)" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || !minor) return;
        if (await confirm.ask(fmt(t.refundConfirm, { amount: m(minor) }))) refund.mutate();
      }}
    >
      <div className="field">
        <label htmlFor="rf-amount">{t.refundAmount}</label>
        <input id="rf-amount" className="input num" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={minor !== null && minor > o.refundableMinor ? true : undefined} />
        <p className="hint">{fmt(t.refundMax, { amount: m(o.refundableMinor) })}</p>
      </div>
      <div className="field">
        <label htmlFor="rf-reason">{t.refundReason}</label>
        <input id="rf-reason" className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
          {c.actions.cancel}
        </button>
        <button type="submit" className="btn btn-small btn-danger" disabled={!valid || refund.isPending}>
          {refund.isPending ? <Spinner /> : null}
          {t.refund}
        </button>
      </div>
      {confirm.node}
    </form>
  );
}
