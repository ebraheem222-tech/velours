"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ORDER_STATUSES, ORDER_STATUS_NAMES, type LocalizedText, type OrderStatus } from "@velours/shared";
import { Empty, ErrorBox, Loading, PageHead, Pager, Tag } from "@/components/ui";
import { orders as ordersT, orderWords } from "@/i18n/orders";
import { api } from "@/lib/api";
import { day as dayLabel, money } from "@/lib/format";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";
import { statusTone } from "@/lib/status";

export interface OrderRow {
  id: string;
  number: string;
  name: string;
  email: string;
  status: OrderStatus;
  paymentStatus: string;
  productionStatus: string;
  approvalStatus: string | null;
  fulfillment: "DELIVERY" | "PICKUP";
  day: string;
  slotLabel: LocalizedText;
  totalMinor: number;
  currency: string;
  requiresApproval: boolean;
  createdAt: string;
  items: { name: LocalizedText; quantity: number; productType: string }[];
}
interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

const KEYS = ["q", "status", "open", "approval", "day", "fulfillment", "sort", "page"] as const;

export default function OrdersPage() {
  const t = useT(ordersT);
  const w = useT(orderWords);
  const text = useText();
  const locale = useLocale();
  const join = useJoin();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, sp.get(k) ?? ""])) as Record<(typeof KEYS)[number], string>;
  const [q, setQ] = useState(f.q);
  useEffect(() => setQ(f.q), [f.q]);

  const set = (patch: Partial<typeof f>) => {
    const next = new URLSearchParams();
    for (const k of KEYS) {
      const v = k in patch ? patch[k] : k === "page" ? "" : f[k];
      if (v) next.set(k, v);
    }
    router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  useEffect(() => {
    if (q === f.q) return;
    const id = setTimeout(() => set({ q }), 350);
    return () => clearTimeout(id);
    // Only typing restarts the wait; the other filters are read when it ends.
  }, [q]);

  const query = new URLSearchParams({ pageSize: "30", page: f.page || "1", sort: f.sort || "created" });
  for (const k of ["q", "status", "open", "approval", "day", "fulfillment"] as const) if (f[k]) query.set(k, f[k]);
  const list = useQuery({
    queryKey: ["orders", query.toString()],
    queryFn: () => api<Page<OrderRow>>(`/admin/orders?${query}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  return (
    <>
      <PageHead title={t.title} intro={t.intro} />
      <div className="sheet sheet-pad mb-4 grid gap-3 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <div className="field">
          <label htmlFor="o-q">{t.search}</label>
          <input id="o-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="o-status">{t.status}</label>
          <select
            id="o-status"
            className="select"
            value={f.approval ? "approval" : f.open ? "open" : f.status}
            onChange={(e) => {
              const v = e.target.value;
              set({ status: ORDER_STATUSES.includes(v as OrderStatus) ? v : "", open: v === "open" ? "1" : "", approval: v === "approval" ? "1" : "" });
            }}
          >
            <option value="">{t.anyStatus}</option>
            <option value="open">{t.openOnly}</option>
            <option value="approval">{t.approval}</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {text(ORDER_STATUS_NAMES[s])}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="o-day">{t.day}</label>
          <input id="o-day" className="input" type="date" value={f.day} onChange={(e) => set({ day: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="o-ful">{t.fulfillment}</label>
          <select id="o-ful" className="select" value={f.fulfillment} onChange={(e) => set({ fulfillment: e.target.value })}>
            <option value="">{t.anyFulfillment}</option>
            <option value="DELIVERY">{t.delivery}</option>
            <option value="PICKUP">{t.pickup}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="o-sort">{t.sort}</label>
          <select id="o-sort" className="select" value={f.sort || "created"} onChange={(e) => set({ sort: e.target.value === "created" ? "" : e.target.value })}>
            <option value="created">{t.sortCreated}</option>
            <option value="day">{t.sortDay}</option>
          </select>
        </div>
      </div>

      {list.isLoading ? (
        <Loading h={400} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : list.data && list.data.items.length ? (
        <>
          <div className="sheet table-wrap" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>{t.number}</th>
                  <th>{t.customer}</th>
                  <th>{t.when}</th>
                  <th>{t.items}</th>
                  <th className="end">{t.total}</th>
                  <th>{t.status}</th>
                  <th>{t.payment}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((o) => (
                  <tr key={o.id} className="row-link" onClick={() => router.push(`/orders/${o.id}`)}>
                    <td className="num whitespace-nowrap">
                      <Link href={`/orders/${o.id}`} onClick={(e) => e.stopPropagation()} className="font-medium">
                        {o.number}
                      </Link>
                    </td>
                    <td>
                      <div>{o.name}</div>
                      <div className="tiny muted">
                        <bdi dir="ltr">{o.email}</bdi>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <div>{dayLabel(o.day, locale)}</div>
                      <div className="tiny muted">
                        {join(o.fulfillment === "DELIVERY" ? t.delivery : t.pickup, text(o.slotLabel))}
                      </div>
                    </td>
                    <td className="small">
                      {o.items
                        .slice(0, 2)
                        .map((i) => `${i.quantity} × ${text(i.name)}`)
                        .join(locale === "ar" ? "، " : ", ")}
                      {o.items.length > 2 ? <span className="muted"> {fmt(t.moreItems, { n: o.items.length - 2 })}</span> : null}
                    </td>
                    <td className="end num whitespace-nowrap">{money(o.totalMinor, locale, o.currency)}</td>
                    <td>
                      <Tag tone={statusTone(o.status)}>{text(ORDER_STATUS_NAMES[o.status])}</Tag>
                    </td>
                    <td>
                      <Tag tone={o.paymentStatus === "PAID" ? "ok" : o.paymentStatus === "FAILED" ? "bad" : o.paymentStatus.includes("REFUND") ? "warn" : undefined}>
                        {w.payment[o.paymentStatus as keyof typeof w.payment] ?? o.paymentStatus}
                      </Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={list.data.page} pages={list.data.pages} onPage={(p) => set({ page: String(p) })} />
        </>
      ) : (
        <div className="sheet">
          <Empty>{t.none}</Empty>
        </div>
      )}
    </>
  );
}
