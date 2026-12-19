"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ORDER_STATUS_NAMES, type OrderStatus } from "@velours/shared";
import { Drawer, Empty, ErrorBox, Loading, PageHead, Pager, Tag, TextField, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { common } from "@/i18n/common";
import { marketingT } from "@/i18n/marketing";
import { api } from "@/lib/api";
import { date, dateTime, money } from "@/lib/format";
import { useLocale, useT, useText } from "@/lib/locale";
import { statusTone } from "@/lib/status";

interface Row {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  orders: number;
  spentMinor: number;
  lastOrderAt: string | null;
}
interface Detail {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  locale: string;
  isActive: boolean;
  blockedReason: string | null;
  marketingOptIn: boolean;
  newsletter: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  addresses: { id: string; label: string | null; recipient: string | null; phone: string | null; city: string; street: string; building: string | null; apartment: string | null; notes: string | null }[];
  orders: { id: string; number: string; status: OrderStatus; totalMinor: number; currency: string; day: string | null; createdAt: string }[];
}
const LANGUAGE_NAMES: Record<string, string> = { ar: "العربية", he: "עברית", en: "English" };

export default function CustomersPage() {
  const t = useT(marketingT);
  const c = useT(common);
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [q]);
  const list = useQuery({
    queryKey: ["customers", search, page],
    queryFn: () => api<{ items: Row[]; page: number; pages: number; total: number }>("/admin/customers", { query: { q: search || undefined, page, pageSize: 30 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHead title={t.customers} intro={t.customersIntro} />
      <div className="mb-4 max-w-md">
        <input className="input" type="search" aria-label={t.search} placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.isLoading ? (
        <Loading h={400} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : list.data?.items.length ? (
        <>
          <div className="sheet table-wrap" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>{c.words.name}</th>
                  <th>{t.email}</th>
                  <th>{t.joined}</th>
                  <th className="end">{t.orders}</th>
                  <th className="end">{t.spent}</th>
                  <th>{t.lastOrder}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((r) => (
                  <tr key={r.id} className="row-link" onClick={() => setOpen(r.id)}>
                    <td>
                      <button type="button" className="link font-medium text-start" onClick={(e) => (e.stopPropagation(), setOpen(r.id))}>
                        <bdi>{r.name || "—"}</bdi>
                      </button>
                    </td>
                    <td className="small">
                      <bdi dir="ltr">{r.email}</bdi>
                    </td>
                    <td className="small">{date(r.createdAt, locale)}</td>
                    <td className="end num">{r.orders}</td>
                    <td className="end num">{money(r.spentMinor, locale)}</td>
                    <td className="small">{r.lastOrderAt ? date(r.lastOrderAt, locale) : "—"}</td>
                    <td>{r.isActive ? null : <Tag tone="bad">{t.blocked}</Tag>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={list.data.page} pages={list.data.pages} onPage={setPage} />
        </>
      ) : (
        <div className="sheet">
          <Empty />
        </div>
      )}
      {open ? <Customer id={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Customer({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useT(marketingT);
  const text = useText();
  const locale = useLocale();
  const can = useCan();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const [reason, setReason] = useState("");
  const q = useQuery({ queryKey: ["customer", id], queryFn: () => api<Detail>(`/admin/customers/${id}`) });
  const block = useMutation({
    mutationFn: (isActive: boolean) => api(`/admin/customers/${id}`, { method: "PATCH", body: { isActive, blockedReason: isActive ? null : reason.trim() || null } }),
    onSuccess: (_d, isActive) => {
      toast(isActive ? t.unblockedDone : t.blockedDone);
      setReason("");
      void qc.invalidateQueries({ queryKey: ["customer", id] });
      void qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const u = q.data;
  return (
    <Drawer title={u ? u.name || u.email : "…"} onClose={onClose}>
      {q.isLoading ? (
        <Loading h={300} />
      ) : q.error || !u ? (
        <ErrorBox error={q.error} />
      ) : (
        <div className="grid gap-5">
          {!u.isActive ? (
            <div className="notice notice-bad">
              <strong>{t.blocked}</strong>
              {u.blockedReason ? (
                <>
                  {": "}
                  <bdi>{u.blockedReason}</bdi>
                </>
              ) : null}
            </div>
          ) : null}
          <dl className="kv m-0">
            <dt>{t.email}</dt>
            <dd dir="ltr">{u.email}</dd>
            <dt>{t.phone}</dt>
            <dd dir="ltr">{u.phone || "—"}</dd>
            <dt>{t.language}</dt>
            <dd>{LANGUAGE_NAMES[u.locale] ?? u.locale}</dd>
            <dt>{t.joined}</dt>
            <dd>{date(u.createdAt, locale)}</dd>
            <dt>{t.lastSignIn}</dt>
            <dd>{u.lastLoginAt ? dateTime(u.lastLoginAt, locale) : "—"}</dd>
            <dt>{t.newsletter}</dt>
            <dd>{u.newsletter ? (t.newsletterStates[u.newsletter] ?? u.newsletter) : "—"}</dd>
            <dt>{t.offers}</dt>
            <dd>{u.marketingOptIn ? t.yes : t.no}</dd>
          </dl>
          <section>
            <h3 className="mb-2">{t.orders}</h3>
            {u.orders.length ? (
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {u.orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 small">
                    <Link className="link num" href={`/orders/${o.id}`} dir="ltr">
                      {o.number}
                    </Link>
                    <span className="muted">{date(o.createdAt, locale)}</span>
                    <Tag tone={statusTone(o.status)}>{text(ORDER_STATUS_NAMES[o.status])}</Tag>
                    <span className="num">{money(o.totalMinor, locale, o.currency)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small m-0">{t.noOrders}</p>
            )}
          </section>
          <section>
            <h3 className="mb-2">{t.addresses}</h3>
            {u.addresses.length ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {u.addresses.map((a) => (
                  <li key={a.id} className="small">
                    {a.label ? <strong className="block">{a.label}</strong> : null}
                    <bdi>{[a.street, a.building, a.apartment, a.city].filter(Boolean).join(", ")}</bdi>
                    {a.notes ? (
                      <span className="muted block">
                        <bdi>{a.notes}</bdi>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small m-0">{t.noAddresses}</p>
            )}
          </section>
          {can("customers.edit") ? (
            <section className="grid gap-3 border-t pt-4" style={{ borderColor: "var(--a-line)" }}>
              {u.isActive ? (
                <>
                  <TextField label={t.blockReason} value={reason} onChange={setReason} maxLength={200} />
                  <div>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={block.isPending}
                      onClick={async () => {
                        if (await confirm.ask(t.blockConfirm)) block.mutate(false);
                      }}
                    >
                      {t.block}
                    </button>
                  </div>
                </>
              ) : (
                <div>
                  <button type="button" className="btn" disabled={block.isPending} onClick={() => block.mutate(true)}>
                    {t.unblock}
                  </button>
                </div>
              )}
            </section>
          ) : null}
        </div>
      )}
      {confirm.node}
    </Drawer>
  );
}
