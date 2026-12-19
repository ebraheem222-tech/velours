"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { addDays } from "@velours/shared";
import { ErrorBox, Loading, PageHead, Tag } from "@/components/ui";
import { production } from "@/i18n/production";
import { api } from "@/lib/api";
import { day as dayLabel, todayKey } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";

export interface CalendarDay {
  day: string;
  closed: boolean;
  reason: string | null;
  capacityUnits: number;
  usedUnits: number;
  orders: number;
  awaitingApproval: number;
  unpaid: number;
  note: string | null;
  override: { isClosed: boolean; capacityUnits: number | null } | null;
}

/** Monday-first weeks would suit Europe; the bakery's week starts on Sunday. */
function weekStart(day: string) {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -dow);
}

export default function ProductionPage() {
  const t = useT(production);
  const locale = useLocale();
  const today = todayKey();
  const [from, setFrom] = useState(weekStart(today));
  const q = useQuery({
    queryKey: ["calendar", from],
    queryFn: () => api<CalendarDay[]>(`/admin/production/calendar?from=${from}&days=35`),
    placeholderData: keepPreviousData,
  });
  const weekdays = Array.from({ length: 7 }, (_, i) => dayLabel(addDays(from, i), locale, { weekday: "short" }));
  return (
    <>
      <PageHead
        title={t.title}
        intro={t.intro}
        actions={
          <>
            <button type="button" className="btn btn-small" onClick={() => setFrom(addDays(from, -28))}>
              {t.earlier}
            </button>
            <button type="button" className="btn btn-small" onClick={() => setFrom(weekStart(today))}>
              {t.today}
            </button>
            <button type="button" className="btn btn-small" onClick={() => setFrom(addDays(from, 28))}>
              {t.later}
            </button>
          </>
        }
      />
      {q.isLoading ? (
        <Loading h={520} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : q.data ? (
        <div className="sheet overflow-x-auto p-3" style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
          <div className="grid min-w-[52rem] grid-cols-7 gap-2">
            {weekdays.map((w) => (
              <div key={w} className="small muted px-1 pb-1">
                {w}
              </div>
            ))}
            {q.data.map((d) => {
              const share = d.capacityUnits > 0 ? d.usedUnits / d.capacityUnits : d.usedUnits > 0 ? 1.2 : 0;
              const level = share > 1 ? "over" : share >= 0.8 ? "high" : "ok";
              const past = d.day < today;
              return (
                <Link
                  key={d.day}
                  href={`/production/${d.day}`}
                  className="grid min-h-[7.5rem] content-start gap-1.5 rounded p-2.5 no-underline"
                  style={{
                    border: `1px solid ${d.day === today ? "var(--a-ink)" : "var(--a-line)"}`,
                    background: d.closed ? "var(--a-sheet-alt)" : "var(--a-sheet)",
                    opacity: past ? 0.55 : 1,
                  }}
                >
                  <span className="flex items-baseline justify-between gap-1">
                    <span className="font-medium">{dayLabel(d.day, locale, { day: "numeric", month: "short" })}</span>
                    {d.override ? <span className="tiny muted">{t.special}</span> : null}
                  </span>
                  {d.closed ? (
                    <Tag>{t.closed}</Tag>
                  ) : (
                    <>
                      <span className="bar" aria-hidden="true">
                        <i style={{ width: `${Math.min(100, share * 100)}%` }} data-level={level} />
                      </span>
                      <span className="tiny muted num">{fmt(t.units, { used: d.usedUnits, cap: d.capacityUnits })}</span>
                    </>
                  )}
                  {d.orders ? <span className="tiny">{fmt(t.ordersN, { n: d.orders })}</span> : null}
                  {d.awaitingApproval ? <Tag tone="warn">{fmt(t.approvalN, { n: d.awaitingApproval })}</Tag> : null}
                  {d.unpaid ? <span className="tiny muted">{fmt(t.unpaidN, { n: d.unpaid })}</span> : null}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </>
  );
}
