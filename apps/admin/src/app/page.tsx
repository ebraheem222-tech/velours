"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ORDER_STATUS_NAMES, type LocalizedText, type OrderStatus } from "@velours/shared";
import { AddButtons } from "@/components/products/KindPicker";
import { ErrorBox, Loading, PageHead, Tag, useCan } from "@/components/ui";
import { common } from "@/i18n/common";
import { dashboard } from "@/i18n/dashboard";
import { api } from "@/lib/api";
import { day as dayLabel, money, num } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";
import { statusTone } from "@/lib/status";

interface Dashboard {
  currency: string;
  days: number;
  revenueMinor: number;
  previousRevenueMinor: number;
  orders: number;
  previousOrders: number;
  averageOrderMinor: number;
  customCakeShare: number;
  deliveryShare: number;
  series: { day: string; orders: number; revenueMinor: number }[];
  topProducts: { product: { id: string; name: LocalizedText; slug: string } | null; quantity: number; revenueMinor: number }[];
  openByStatus: Record<string, number>;
  week: { day: string; capacityUnits: number; closed: boolean; usedUnits: number; orders: number }[];
  attention: {
    awaitingApproval: number;
    lowStock: { id: string; name: LocalizedText; stockQty: number | null }[];
    unconfirmedAllergens: number;
    newMessages: number;
    newInquiries: number;
    undeliveredMessages: number;
    emailConnected: boolean;
  };
}

export default function DashboardPage() {
  const t = useT(dashboard);
  const can = useCan();
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["dashboard", days], queryFn: () => api<Dashboard>(`/admin/dashboard?days=${days}`), enabled: can("dashboard.view") });
  return (
    <>
      <PageHead
        title={t.title}
        intro={t.intro}
        actions={
          <div className="tabs m-0 border-0" role="tablist" aria-label={t.period}>
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => setDays(d)}>
                {fmt(t.days, { n: d })}
              </button>
            ))}
          </div>
        }
      />
      {can("products.edit") ? <AddButtons /> : null}
      {q.isLoading ? <Loading h={420} /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : q.data ? <Body d={q.data} /> : null}
    </>
  );
}

function change(now: number, before: number, locale: ReturnType<typeof useLocale>) {
  if (before <= 0) return null;
  const pct = ((now - before) / before) * 100;
  return `${pct >= 0 ? "+" : "−"}${num(Math.abs(pct), locale)}%`;
}

function Body({ d }: { d: Dashboard }) {
  const t = useT(dashboard);
  const c = useT(common);
  const locale = useLocale();
  const text = useText();
  const m = (v: number) => money(v, locale, d.currency);
  const rc = change(d.revenueMinor, d.previousRevenueMinor, locale);
  const oc = change(d.orders, d.previousOrders, locale);
  const a = d.attention;
  const items: { href: string; text: string; tone: "warn" | "bad" | "info" }[] = [];
  if (a.awaitingApproval) items.push({ href: "/orders?approval=1", text: fmt(t.approvals, { n: a.awaitingApproval }), tone: "warn" });
  if (!a.emailConnected) items.push({ href: "/settings", text: t.noEmail, tone: "bad" });
  if (a.undeliveredMessages) items.push({ href: "/messages?tab=outbox", text: fmt(t.undelivered, { n: a.undeliveredMessages }), tone: "bad" });
  if (a.unconfirmedAllergens) items.push({ href: "/products?allergens=unconfirmed", text: fmt(t.allergens, { n: a.unconfirmedAllergens }), tone: "warn" });
  if (a.newInquiries) items.push({ href: "/messages?tab=inquiries", text: fmt(t.inquiries, { n: a.newInquiries }), tone: "info" });
  if (a.newMessages) items.push({ href: "/messages", text: fmt(t.messages, { n: a.newMessages }), tone: "info" });
  for (const p of a.lowStock) items.push({ href: "/inventory", text: fmt(t.lowStock, { name: text(p.name), n: p.stockQty ?? 0 }), tone: "warn" });

  return (
    <div className="grid gap-5">
      <div className="sheet sheet-pad grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
        <div className="stat">
          <span className="small muted">{t.revenue}</span>
          <b className="num">{m(d.revenueMinor)}</b>
          <span className="tiny muted">{rc ? fmt(t.vsBefore, { change: rc, n: d.days }) : fmt(t.noBefore, { n: d.days })}</span>
        </div>
        <div className="stat">
          <span className="small muted">{t.orders}</span>
          <b className="num">{num(d.orders, locale)}</b>
          <span className="tiny muted">{oc ? fmt(t.vsBefore, { change: oc, n: d.days }) : ""}</span>
        </div>
        <div className="stat">
          <span className="small muted">{t.average}</span>
          <b className="num">{m(d.averageOrderMinor)}</b>
        </div>
        <div className="stat">
          <span className="small muted">{t.custom}</span>
          <b className="num">{num(d.customCakeShare * 100, locale)}%</b>
        </div>
        <div className="stat">
          <span className="small muted">{t.delivery}</span>
          <b className="num">{num(d.deliveryShare * 100, locale)}%</b>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="sheet sheet-pad">
          <h2>{t.salesByDay}</h2>
          <SalesChart series={d.series} fmtMoney={m} />
        </section>
        <section className="sheet sheet-pad">
          <h2>{t.attention}</h2>
          {items.length ? (
            <ul className="m-0 grid list-none gap-2 p-0">
              {items.map((i, k) => (
                <li key={k}>
                  <Link href={i.href} className="flex items-start gap-2 no-underline hover:underline">
                    <span className={`tag tag-${i.tone} mt-0.5`} aria-hidden="true">
                      !
                    </span>
                    <span>{i.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t.allClear}</p>
          )}
        </section>
      </div>

      <section className="sheet sheet-pad">
        <h2 className="mb-1">{t.week}</h2>
        <p className="small muted mb-4 mt-0">{t.weekHint}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {d.week.map((w) => {
            const share = w.capacityUnits > 0 ? w.usedUnits / w.capacityUnits : w.usedUnits > 0 ? 1.2 : 0;
            const level = share > 1 ? "over" : share >= 0.8 ? "high" : "ok";
            return (
              <Link key={w.day} href={`/production/${w.day}`} className="sheet grid gap-2 p-3 no-underline hover:border-[var(--a-ink)]">
                <span className="small font-medium">{dayLabel(w.day, locale)}</span>
                {w.closed ? (
                  <Tag>{t.closed}</Tag>
                ) : (
                  <>
                    <span className="bar" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, share * 100)}%` }} data-level={level} />
                    </span>
                    <span className="tiny muted num">
                      {w.usedUnits} / {w.capacityUnits}
                    </span>
                  </>
                )}
                <span className="tiny muted">{fmt(t.ordersN, { n: w.orders })}</span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="sheet sheet-pad">
          <h2>{t.open}</h2>
          {Object.keys(d.openByStatus).length ? (
            <ul className="m-0 grid list-none gap-2 p-0">
              {Object.entries(d.openByStatus).map(([s, n]) => (
                <li key={s} className="flex items-center justify-between gap-3">
                  <Link href={`/orders?status=${s}`} className="no-underline hover:underline">
                    <Tag tone={statusTone(s)}>{text(ORDER_STATUS_NAMES[s as OrderStatus])}</Tag>
                  </Link>
                  <span className="num">{n}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{c.words.none}</p>
          )}
        </section>
        <section className="sheet">
          <h2 className="sheet-pad pb-0">{t.top}</h2>
          {d.topProducts.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t.product}</th>
                    <th className="end">{t.sold}</th>
                    <th className="end">{t.sales}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.topProducts.map((p, i) => (
                    <tr key={i}>
                      <td>{p.product ? <Link href={`/products/${p.product.id}`}>{text(p.product.name)}</Link> : "—"}</td>
                      <td className="end num">{p.quantity}</td>
                      <td className="end num">{m(p.revenueMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted sheet-pad pt-0">{c.words.none}</p>
          )}
        </section>
      </div>
    </div>
  );
}

/** One series, one colour: sales per day, the most recent day at the end. */
function SalesChart({ series, fmtMoney }: { series: Dashboard["series"]; fmtMoney: (v: number) => string }) {
  const locale = useLocale();
  const max = Math.max(1, ...series.map((s) => s.revenueMinor));
  const W = 640;
  const H = 180;
  const gap = series.length > 40 ? 1 : 3;
  const bw = (W - gap * (series.length - 1)) / series.length;
  const total = series.reduce((s, x) => s + x.revenueMinor, 0);
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="block h-auto w-full" role="img" aria-label={fmtMoney(total)} style={{ direction: "ltr" }}>
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--a-line)" />
        {/* The top of the scale only means something once there are sales: "0.01" over an empty chart does not. */}
        {total > 0 ? (
          <>
            <text x="0" y="10" fontSize="11" fill="var(--a-muted)">
              {fmtMoney(max)}
            </text>
            <line x1="0" x2={W} y1="14" y2="14" stroke="var(--a-line)" strokeDasharray="3 4" />
          </>
        ) : null}
        {series.map((s, i) => {
          const h = s.revenueMinor > 0 ? Math.max(2, ((H - 16) * s.revenueMinor) / max) : 0;
          return (
            <rect key={s.day} x={i * (bw + gap)} y={H - h} width={bw} height={h} fill="var(--a-rose)" rx="1.5">
              <title>{`${dayLabel(s.day, locale)}: ${fmtMoney(s.revenueMinor)} (${s.orders})`}</title>
            </rect>
          );
        })}
        <text x="0" y={H + 16} fontSize="11" fill="var(--a-muted)">
          {dayLabel(series[0]?.day, locale, { day: "numeric", month: "short" })}
        </text>
        <text x={W} y={H + 16} fontSize="11" fill="var(--a-muted)" textAnchor="end">
          {dayLabel(series[series.length - 1]?.day, locale, { day: "numeric", month: "short" })}
        </text>
      </svg>
    </figure>
  );
}
