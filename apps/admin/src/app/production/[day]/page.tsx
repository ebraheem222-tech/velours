"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ALLERGEN_NAMES, ORDER_STATUS_NAMES, type AllergenKey, type LocalizedText, type OrderStatus } from "@velours/shared";
import { Check, ErrorBox, Loading, PageHead, Spinner, Tag, toast, useCan, useErrorText } from "@/components/ui";
import { common } from "@/i18n/common";
import { orders as ordersT, orderWords } from "@/i18n/orders";
import { production } from "@/i18n/production";
import { api } from "@/lib/api";
import { day as dayLabel } from "@/lib/format";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";
import { STAGE, TASK_STATUS } from "@/lib/production";
import { statusTone } from "@/lib/status";

interface SheetItem {
  name: LocalizedText;
  variantName: LocalizedText | null;
  quantity: number;
  options: { group: LocalizedText; name: LocalizedText }[] | null;
  inscription: string | null;
  cake: { config: { inscription?: string; instructions?: string }; lines: { name: LocalizedText }[]; servings: number } | null;
  allergens: string[];
}
interface Sheet {
  day: string;
  orders: {
    id: string;
    number: string;
    name: string;
    status: OrderStatus;
    productionStatus: string;
    approvalStatus: string | null;
    fulfillment: "DELIVERY" | "PICKUP";
    slotLabel: LocalizedText;
    notes: string | null;
    giftMessage: string | null;
    address: { city: string; street: string; building?: string } | null;
    phone: string;
    items: SheetItem[];
  }[];
  tasks: { id: string; stage: string; title: string; status: string; dueTime: string | null; orderItemId: string | null; assignee: { id: string; name: string } | null; order: { number: string; status: string } }[];
  ingredients: { ingredients: { id: string; name: LocalizedText; unit: string; quantity: number }[]; withoutRecipe: { name: LocalizedText; quantity: number }[] };
}
interface CalendarDay {
  day: string;
  closed: boolean;
  capacityUnits: number;
  usedUnits: number;
  note: string | null;
  override: { isClosed: boolean; capacityUnits: number | null } | null;
}

export default function DaySheetPage() {
  const { day } = useParams<{ day: string }>();
  const t = useT(production);
  const locale = useLocale();
  const can = useCan();
  const q = useQuery({ queryKey: ["sheet", day], queryFn: () => api<Sheet>(`/admin/production/day/${day}`), refetchInterval: 60_000 });
  return (
    <>
      <p className="m-0 mb-2 small no-print">
        <Link href="/production" className="link">
          {t.allDays}
        </Link>
      </p>
      <PageHead
        title={dayLabel(day, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        actions={
          <button type="button" className="btn no-print" onClick={() => window.print()}>
            {t.print}
          </button>
        }
      />
      {q.isLoading ? (
        <Loading h={480} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : q.data ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <div className="grid gap-5">
            <Orders sheet={q.data} />
            <Tasks sheet={q.data} />
          </div>
          <div className="grid gap-5">
            {can("production.manage") ? <DayControls day={day} /> : null}
            <Ingredients sheet={q.data} />
          </div>
        </div>
      ) : null}
    </>
  );
}

function Orders({ sheet }: { sheet: Sheet }) {
  const t = useT(production);
  const o = useT(ordersT);
  const w = useT(orderWords);
  const text = useText();
  const join = useJoin();
  return (
    <section className="sheet">
      <h2 className="sheet-pad pb-0">{t.sheet}</h2>
      {sheet.orders.length ? (
        <ul className="m-0 list-none p-0">
          {sheet.orders.map((r) => (
            <li key={r.id} className="grid gap-2 px-5 py-4 print-avoid" style={{ borderTop: "1px solid var(--a-line)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/orders/${r.id}`} className="num font-semibold">
                    {r.number}
                  </Link>
                  <span>{r.name}</span>
                  <Tag tone={statusTone(r.status)}>{text(ORDER_STATUS_NAMES[r.status])}</Tag>
                  <Tag>{w.production[r.productionStatus as keyof typeof w.production] ?? r.productionStatus}</Tag>
                </span>
                <span className="small">{join(r.fulfillment === "DELIVERY" ? o.delivery : o.pickup, text(r.slotLabel))}</span>
              </div>
              {r.address ? (
                <p className="small muted m-0">
                  <bdi>{join(`${r.address.street} ${r.address.building ?? ""}`.trim(), r.address.city)}</bdi>, <bdi dir="ltr">{r.phone}</bdi>
                </p>
              ) : null}
              <ul className="m-0 grid list-none gap-2 p-0">
                {r.items.map((i, k) => (
                  <li key={k} className="small">
                    <span className="font-medium">
                      <span className="num">{i.quantity} × </span>
                      {text(i.name)}
                      {i.variantName ? `, ${text(i.variantName)}` : ""}
                    </span>
                    {i.options?.length ? <span className="muted">: {join(...i.options.map((op) => text(op.name)))}</span> : null}
                    {i.cake ? (
                      <span className="muted">
                        {" "}
                        ({join(fmt(o.serves, { n: i.cake.servings }), ...i.cake.lines.map((l) => text(l.name)))})
                      </span>
                    ) : null}
                    {i.inscription || i.cake?.config.inscription ? (
                      <span className="mt-1 block rounded px-2 py-1" style={{ background: "var(--a-sheet-alt)" }}>
                        {o.inscription}: <bdi className="font-medium">{i.inscription || i.cake?.config.inscription}</bdi>
                      </span>
                    ) : null}
                    {i.cake?.config.instructions ? (
                      <span className="mt-1 block">
                        {o.instructions}: <bdi>{i.cake.config.instructions}</bdi>
                      </span>
                    ) : null}
                    {i.allergens.length ? (
                      <span className="tiny muted block">
                        {o.allergens}: {join(...i.allergens.map((a) => (ALLERGEN_NAMES[a as AllergenKey] ? text(ALLERGEN_NAMES[a as AllergenKey]) : a)))}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              {r.giftMessage ? (
                <p className="small m-0">
                  {o.giftMessage}: <bdi>{r.giftMessage}</bdi>
                </p>
              ) : null}
              {r.notes ? (
                <p className="small m-0">
                  {o.customerNotes}: <bdi>{r.notes}</bdi>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted sheet-pad pt-0">{t.noOrders}</p>
      )}
    </section>
  );
}

function Tasks({ sheet }: { sheet: Sheet }) {
  const t = useT(production);
  const text = useText();
  const can = useCan();
  const qc = useQueryClient();
  const err = useErrorText();
  const staff = useQuery({
    queryKey: ["assignable"],
    queryFn: () => api<{ id: string; name: string }[]>("/admin/staff/assignable"),
    enabled: can("production.manage"),
    staleTime: 300_000,
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; status?: string; assigneeId?: string | null }) => api(`/admin/tasks/${id}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sheet", sheet.day] }),
    onError: (e) => toast(err(e), true),
  });
  return (
    <section className="sheet">
      <h2 className="sheet-pad pb-0">{t.tasks}</h2>
      {sheet.tasks.length ? (
        <div className="table-wrap">
          <table className="data">
            <tbody>
              {sheet.tasks.map((k) => (
                <tr key={k.id}>
                  <td style={{ width: "2.5rem" }}>
                    <input
                      type="checkbox"
                      aria-label={text(STAGE[k.stage] ?? { en: k.stage })}
                      checked={k.status === "DONE"}
                      onChange={(e) => update.mutate({ id: k.id, status: e.target.checked ? "DONE" : "TODO" })}
                      style={{ accentColor: "var(--a-ink)", width: "1.05rem", height: "1.05rem" }}
                    />
                  </td>
                  <td>
                    <span className="font-medium">{text(STAGE[k.stage] ?? { en: k.stage })}</span> <span className="muted small num">{k.order.number}</span>
                  </td>
                  <td className="small">
                    {can("production.manage") ? (
                      <select
                        className="select"
                        style={{ minHeight: "1.9rem", padding: "0 0.4rem", width: "auto" }}
                        aria-label={t.assign}
                        value={k.assignee?.id ?? ""}
                        onChange={(e) => update.mutate({ id: k.id, assigneeId: e.target.value || null })}
                      >
                        <option value="">—</option>
                        {(staff.data ?? (k.assignee ? [k.assignee] : [])).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      (k.assignee?.name ?? "—")
                    )}
                  </td>
                  <td className="end">
                    <Tag tone={k.status === "DONE" ? "ok" : k.status === "DOING" ? "info" : undefined}>{text(TASK_STATUS[k.status] ?? { en: k.status })}</Tag>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted sheet-pad pt-0">{t.noTasks}</p>
      )}
    </section>
  );
}

function Ingredients({ sheet }: { sheet: Sheet }) {
  const t = useT(production);
  const text = useText();
  const locale = useLocale();
  const { ingredients, withoutRecipe } = sheet.ingredients;
  return (
    <section className="sheet sheet-pad print-avoid">
      <h2 className="mb-1">{t.ingredients}</h2>
      <p className="tiny muted mt-0">{t.ingredientsHint}</p>
      {ingredients.length ? (
        <ul className="small m-0 grid list-none gap-1 p-0">
          {ingredients.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span>{text(i.name)}</span>
              <span className="num">
                {new Intl.NumberFormat(locale === "en" ? "en-IL" : `${locale}-IL`, { maximumFractionDigits: 1 }).format(i.quantity)} {i.unit}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted m-0">{t.noIngredients}</p>
      )}
      {withoutRecipe.length ? (
        <>
          <p className="field-label mb-1 mt-4">{t.withoutRecipe}</p>
          <ul className="small m-0 grid list-none gap-1 p-0">
            {withoutRecipe.map((i, k) => (
              <li key={k} className="flex justify-between gap-3">
                <span>{text(i.name)}</span>
                <span className="num">× {i.quantity}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function DayControls({ day }: { day: string }) {
  const t = useT(production);
  const c = useT(common);
  const qc = useQueryClient();
  const err = useErrorText();
  const cal = useQuery({ queryKey: ["calendar-day", day], queryFn: () => api<CalendarDay[]>(`/admin/production/calendar?from=${day}&days=1`) });
  const d = cal.data?.[0];
  const [closed, setClosed] = useState(false);
  const [cap, setCap] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!d) return;
    setClosed(d.closed);
    setCap(d.override?.capacityUnits != null ? String(d.override.capacityUnits) : "");
    setNote(d.note ?? "");
  }, [d]);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["calendar-day", day] });
    void qc.invalidateQueries({ queryKey: ["calendar"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const save = useMutation({
    mutationFn: () => api(`/admin/days/${day}`, { method: "PUT", body: { isClosed: closed, capacityUnits: cap.trim() === "" ? null : Math.max(0, Math.round(Number(cap))), note: note.trim() || null } }),
    onSuccess: () => {
      toast(t.daySaved);
      refresh();
    },
    onError: (e) => toast(err(e), true),
  });
  const reset = useMutation({
    mutationFn: () => api(`/admin/days/${day}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(t.dayReset);
      refresh();
    },
    onError: (e) => toast(err(e), true),
  });
  if (!d) return <Loading h={200} />;
  return (
    <section className="sheet sheet-pad no-print">
      <h2>{t.dayOptions}</h2>
      <p className="small muted mt-0 num">{d.closed ? t.closed : fmt(t.units, { used: d.usedUnits, cap: d.capacityUnits })}</p>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Check label={t.closeDay} checked={closed} onChange={setClosed} />
        <div className="field">
          <label htmlFor="d-cap">{t.capacity}</label>
          <input id="d-cap" className="input num" type="number" min={0} max={10000} dir="ltr" disabled={closed} value={cap} onChange={(e) => setCap(e.target.value)} />
          <p className="hint">{t.capacityHint}</p>
        </div>
        <div className="field">
          <label htmlFor="d-note">{t.dayNote}</label>
          <input id="d-note" className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          {d.override ? (
            <button type="button" className="btn" disabled={reset.isPending} onClick={() => reset.mutate()}>
              {t.resetDay}
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? <Spinner /> : null}
            {c.actions.save}
          </button>
        </div>
      </form>
    </section>
  );
}
