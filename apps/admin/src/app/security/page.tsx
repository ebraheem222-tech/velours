"use client";

import { Fragment, useState } from "react";
import { ORDER_STATUS_NAMES, type OrderStatus } from "@velours/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Devices } from "@/components/Devices";
import { SecurityBans, SecurityEvents, SecurityOverview, SecuritySettingsForm } from "@/components/security/SecurityCentre";
import { securityT } from "@/i18n/security";
import { Empty, ErrorBox, Loading, PageHead, Pager } from "@/components/ui";
import { staffT } from "@/i18n/staff";
import { api } from "@/lib/api";
import { catalog2 } from "@/i18n/catalog2";
import { dateTime, money } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";
import { useRoleName } from "@/lib/roles";

interface Entry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  summary: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: string;
  actor: { name: string; email: string } | null;
}

/** "product.update" → "Product: changed", in the admin's language. */
function useActionText() {
  const t = useT(staffT);
  return (action: string) => {
    const dot = action.indexOf(".");
    const noun = t.nouns[action.slice(0, dot)];
    const verb = t.verbs[action] ?? t.verbs[action.slice(dot + 1)];
    return noun && verb ? `${noun}: ${verb}` : action;
  };
}

/** A short note in the admin's language, from the values stored with the entry; the server's own note otherwise. */
function useNote() {
  const t = useT(staffT);
  const c2 = useT(catalog2);
  const locale = useLocale();
  const text = useText();
  const roleName = useRoleName();
  const n = t.notes;
  const status = (s: unknown) => (typeof s === "string" && s in ORDER_STATUS_NAMES ? text(ORDER_STATUS_NAMES[s as OrderStatus]) : String(s));
  return (e: Entry): string | null => {
    // Free-form JSON that many API routes write; each case below reads only the fields its route sets.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const a = (e.after && typeof e.after === "object" ? e.after : null) as Record<string, any> | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = (e.before && typeof e.before === "object" ? e.before : null) as Record<string, any> | null;
    if (!a) return e.summary;
    switch (e.action) {
      case "giftcard.issue":
        return fmt(n.giftIssued, { amount: money(a.amountMinor, locale), last4: a.last4 });
      case "giftcard.adjust":
        if (a.isActive === false && !a.amountMinor) return fmt(n.giftSwitchedOff, { note: a.note });
        if (a.isActive === true && !a.amountMinor) return fmt(n.giftSwitchedOn, { note: a.note });
        return fmt(n.giftCorrected, { amount: money(a.amountMinor, locale), note: a.note });
      case "newsletter.export":
        return fmt(n.addresses, { n: a.count });
      case "newsletter.send":
        return fmt(n.recipients, { n: a.count, subject: a.subject });
      case "review.moderate":
        return a.status === "PUBLISHED" ? n.published : a.status === "HIDDEN" ? n.hidden : n.waiting;
      case "product.duplicate":
        return fmt(n.copiedFrom, { from: a.from });
      case "inventory.adjust":
        return fmt(n.stock, { delta: `${a.delta > 0 ? "+" : ""}${a.delta}`, reason: c2.reasons[a.reason] ?? a.reason });
      case "content.restore":
        return fmt(n.version, { version: a.version });
      case "order.refund":
        return fmt(n.refund, { number: a.number, amount: money(a.amountMinor, locale, a.currency), reason: a.reason });
      case "order.status":
        return fmt(n.status, { number: a.number, from: status(b?.status), to: status(a.status) });
      case "order.design":
        return fmt(a.decision === "APPROVED" ? n.approved : n.rejected, { number: a.number });
      case "staff.create":
        return fmt(n.staffAdded, { email: a.email, role: roleName(a.role) });
      case "staff.reset":
        return a.clearTwoStep ? n.resetBoth : n.resetPassword;
      default:
        return e.summary;
    }
  };
}

type Tab = "overview" | "bans" | "events" | "log" | "devices" | "settings";
const TABS: Tab[] = ["overview", "bans", "events", "log", "devices", "settings"];

export default function SecurityPage() {
  const t = useT(staffT);
  const s = useT(securityT);
  const [tab, setTab] = useState<Tab>("overview");
  const [ip, setIp] = useState("");
  return (
    <>
      <PageHead title={t.security} intro={t.securityIntro} />
      <div className="tabs" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {s.tabs[k]}
          </button>
        ))}
      </div>
      {tab === "overview" ? (
        <SecurityOverview
          onShowIp={(x) => {
            setIp(x);
            setTab("events");
          }}
        />
      ) : tab === "bans" ? (
        <SecurityBans />
      ) : tab === "events" ? (
        <SecurityEvents ip={ip} onIp={setIp} />
      ) : tab === "log" ? (
        <Log />
      ) : tab === "devices" ? (
        <div className="sheet">
          <Devices />
        </div>
      ) : (
        <SecuritySettingsForm />
      )}
    </>
  );
}

function Log() {
  const t = useT(staffT);
  const locale = useLocale();
  const actionText = useActionText();
  const note = useNote();
  const [area, setArea] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["audit", area, page],
    queryFn: () => api<{ items: Entry[]; page: number; pages: number }>("/admin/audit", { query: { action: area ? `${area}.` : undefined, page, pageSize: 50 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <div className="mb-4 max-w-xs">
        <select
          className="select"
          aria-label={t.what}
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{t.allAreas}</option>
          {Object.entries(t.nouns)
            .sort((a, b) => a[1].localeCompare(b[1], locale))
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </div>
      {q.isLoading ? (
        <Loading h={400} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : q.data?.items.length ? (
        <>
          <div className="sheet table-wrap" style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>{t.when}</th>
                  <th>{t.who}</th>
                  <th>{t.what}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((e) => (
                  <Fragment key={e.id}>
                    <tr>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>
                        {dateTime(e.createdAt, locale)}
                      </td>
                      <td>
                        <bdi>{e.actor?.name ?? t.system}</bdi>
                      </td>
                      <td>
                        {actionText(e.action)}
                        {note(e) ? (
                          <span className="tiny muted block">
                            <bdi>{note(e)}</bdi>
                          </span>
                        ) : null}
                      </td>
                      <td className="end">
                        {e.before || e.after ? (
                          <button type="button" className="btn btn-small btn-ghost" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>
                            {open === e.id ? t.hideDetails : t.details}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                    {open === e.id ? (
                      <tr>
                        <td colSpan={4} style={{ background: "var(--a-sheet-alt)" }}>
                          <div className={`grid gap-3 ${e.before && e.after ? "md:grid-cols-2" : ""}`}>
                            {(["before", "after"] as const).map((k) =>
                              e[k] ? (
                                <div key={k} className="min-w-0">
                                  <strong className="small">{t[k]}</strong>
                                  <pre className="tiny m-0 mt-1 max-h-72 overflow-auto whitespace-pre-wrap" dir="ltr" style={{ textAlign: "left" }}>
                                    {JSON.stringify(e[k], null, 2)}
                                  </pre>
                                </div>
                              ) : null,
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} />
        </>
      ) : (
        <div className="sheet">
          <Empty />
        </div>
      )}
    </>
  );
}
