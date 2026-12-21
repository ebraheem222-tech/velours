"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SecuritySettings } from "@velours/shared";
import { Check, Empty, ErrorBox, Loading, NumberField, Pager, Tag, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { securityT } from "@/i18n/security";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";

interface Overview {
  checks: { key: string; level: "ok" | "warn" | "bad" | "info"; names?: string[] }[];
  score: number;
  day: Record<string, number>;
  week: Record<string, number>;
  activeBans: number;
  top: { ip: string; count: number }[];
  settings: SecuritySettings;
  yourIp: string;
}
interface Ban {
  id: string;
  ip: string;
  reason: string;
  auto: boolean;
  hits: number;
  expiresAt: string | null;
  createdAt: string;
  active: boolean;
}
interface Event {
  id: string;
  kind: string;
  ip: string | null;
  email: string | null;
  path: string | null;
  detail: string | null;
  createdAt: string;
}

const ATTACKS = ["login_failed", "code_failed", "flood", "forged", "attack_pattern", "probe", "honeypot", "banned", "admin_ip"];
const ICON: Record<string, string> = { ok: "✓", warn: "!", bad: "✕", info: "i" };

function useOverview() {
  return useQuery({ queryKey: ["security-overview"], queryFn: () => api<Overview>("/admin/security/overview"), refetchInterval: 30_000 });
}

/** The protection checklist with what to do, and what attackers tried lately. */
export function SecurityOverview({ onShowIp }: { onShowIp: (ip: string) => void }) {
  const t = useT(securityT);
  const q = useOverview();
  if (q.isLoading) return <Loading h={400} />;
  if (q.error || !q.data) return <ErrorBox error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  const tone = d.score >= 80 ? "ok" : d.score >= 50 ? "warn" : "bad";
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section className="sheet sheet-pad grid gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="sec-score" data-tone={tone} role="img" aria-label={`${t.score}: ${d.score}%`} style={{ ["--p" as string]: d.score }}>
            <b className="num">{d.score}%</b>
          </div>
          <div className="grid gap-1">
            <h2 className="m-0">{t.checklist}</h2>
            <span className="small muted">{t.scoreHint}</span>
            <span className="tiny muted num" dir="ltr" style={{ textAlign: "start" }}>
              {fmt(t.yourIp, { ip: d.yourIp })}
            </span>
          </div>
        </div>
        <ul className="sec-checks">
          {d.checks.map((c) => {
            const [title, todo] = t.checks[c.key] ?? [c.key, ""];
            return (
              <li key={c.key} data-level={c.level}>
                <span className="sec-icon" aria-hidden="true">
                  {ICON[c.level]}
                </span>
                <span className="grid gap-0.5">
                  <strong className="small">{title}</strong>
                  {c.level !== "ok" ? (
                    <span className="tiny muted">
                      {todo} {c.names?.length ? <bdi>{c.names.join("، ")}</bdi> : null}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="grid content-start gap-5">
        <section className="sheet sheet-pad grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0">{t.attacks}</h2>
            <Tag tone={d.activeBans ? "warn" : "ok"}>{fmt(t.activeBans, { n: d.activeBans })}</Tag>
          </div>
          <dl className="sec-counts">
            {ATTACKS.filter((k) => d.week[k]).map((k) => (
              <div key={k}>
                <dt className="small">{t.kinds[k]}</dt>
                <dd className="num">
                  <b>{d.day[k] ?? 0}</b> <span className="tiny muted">/ {d.week[k]} · {t.week}</span>
                </dd>
              </div>
            ))}
          </dl>
          {ATTACKS.every((k) => !d.week[k]) ? <p className="small muted m-0">{t.nothing}</p> : null}
        </section>
        {d.top.length ? (
          <section className="sheet sheet-pad grid gap-2">
            <h2 className="m-0">{t.topAddresses}</h2>
            <ul className="m-0 grid list-none gap-1 p-0">
              {d.top.map((x) => (
                <li key={x.ip} className="flex items-center justify-between gap-2">
                  <button type="button" className="link num small" dir="ltr" onClick={() => onShowIp(x.ip)}>
                    {x.ip}
                  </button>
                  <span className="tiny muted num">{x.count}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** Addresses shut out (automatically or by staff), and a form to shut one out. */
export function SecurityBans() {
  const t = useT(securityT);
  const locale = useLocale();
  const can = useCan();
  const err = useErrorText();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["security-bans"], queryFn: () => api<Ban[]>("/admin/security/bans") });
  const [ip, setIp] = useState("");
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState<number | null>(24 * 60);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["security-bans"] });
    void qc.invalidateQueries({ queryKey: ["security-overview"] });
  };
  const add = useMutation({
    mutationFn: () => api("/admin/security/bans", { method: "POST", body: { ip, reason, minutes } }),
    onSuccess: () => {
      toast(t.banned);
      setIp("");
      setReason("");
      refresh();
    },
    onError: (e) => toast(err(e), true),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/security/bans/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(t.unbanned);
      refresh();
    },
    onError: (e) => toast(err(e), true),
  });
  const durations: { value: number | null; label: string }[] = [
    { value: 60, label: fmt(t.banHours, { n: 1 }) },
    { value: 24 * 60, label: fmt(t.banDays, { n: 1 }) },
    { value: 7 * 24 * 60, label: fmt(t.banDays, { n: 7 }) },
    { value: 30 * 24 * 60, label: fmt(t.banDays, { n: 30 }) },
    { value: null, label: t.banForever },
  ];
  return (
    <div className="grid gap-5">
      {can("staff.manage") ? (
        <form
          className="sheet sheet-pad grid items-end gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            if (ip.trim()) add.mutate();
          }}
        >
          <label className="field">
            <span className="field-label">{t.banIp}</span>
            <input className="input num" dir="ltr" value={ip} maxLength={64} required placeholder="203.0.113.7" onChange={(e) => setIp(e.target.value)} />
            <span className="hint">{t.banIpHint}</span>
          </label>
          <label className="field">
            <span className="field-label">{t.banReason}</span>
            <input className="input" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
            <span className="hint">&nbsp;</span>
          </label>
          <label className="field">
            <span className="field-label">{t.banFor}</span>
            <select className="select" value={minutes ?? ""} onChange={(e) => setMinutes(e.target.value ? Number(e.target.value) : null)}>
              {durations.map((o) => (
                <option key={o.label} value={o.value ?? ""}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="hint">&nbsp;</span>
          </label>
          <div className="field">
            <button type="submit" className="btn btn-primary" disabled={add.isPending}>
              {t.banAdd}
            </button>
            <span className="hint">&nbsp;</span>
          </div>
        </form>
      ) : null}
      {q.isLoading ? (
        <Loading h={300} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : q.data?.length ? (
        <div className="sheet table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t.address}</th>
                <th>{t.reason}</th>
                <th>{t.when}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {q.data.map((b) => (
                <tr key={b.id} style={{ opacity: b.active ? 1 : 0.55 }}>
                  <td className="num" dir="ltr" style={{ textAlign: "start" }}>
                    {b.ip}
                  </td>
                  <td>
                    <span className="flex flex-wrap items-center gap-2">
                      <Tag tone={b.auto ? "warn" : "info"}>{b.auto ? t.auto : t.manual}</Tag>
                      <span className="small">{t.kinds[b.reason] ?? b.reason}</span>
                    </span>
                    <span className="tiny muted block">{fmt(t.hits, { n: b.hits })}</span>
                  </td>
                  <td className="small">
                    {dateTime(b.createdAt, locale)}
                    <span className="tiny muted block">{!b.active ? t.expired : b.expiresAt ? fmt(t.expires, { date: dateTime(b.expiresAt, locale) }) : t.forever}</span>
                  </td>
                  <td className="end">
                    {b.active && can("staff.manage") ? (
                      <button type="button" className="btn btn-small" disabled={remove.isPending} onClick={() => remove.mutate(b.id)}>
                        {t.letIn}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="sheet">
          <Empty>{t.noBans}</Empty>
        </div>
      )}
    </div>
  );
}

/** Every security event, newest first, by kind or by address. */
export function SecurityEvents({ ip, onIp }: { ip: string; onIp: (ip: string) => void }) {
  const t = useT(securityT);
  const locale = useLocale();
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [ip, kind]);
  const q = useQuery({
    queryKey: ["security-events", kind, ip, page],
    queryFn: () => api<{ items: Event[]; page: number; pages: number }>("/admin/security/events", { query: { kind: kind || undefined, ip: ip || undefined, page, pageSize: 50 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <select className="select" style={{ width: "auto" }} aria-label={t.what} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">{t.allKinds}</option>
          {Object.entries(t.kinds).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {ip ? (
          <span className="flex items-center gap-2">
            <Tag tone="info">
              <bdi dir="ltr">{ip}</bdi>
            </Tag>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => onIp("")}>
              {t.clearFilter}
            </button>
          </span>
        ) : null}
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
                  <th>{t.what}</th>
                  <th>{t.address}</th>
                  <th>{t.details}</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((e) => (
                  <tr key={e.id}>
                    <td className="small" style={{ whiteSpace: "nowrap" }}>
                      {dateTime(e.createdAt, locale)}
                    </td>
                    <td>
                      <Tag tone={e.kind === "login_ok" ? "ok" : e.kind === "new_device" ? "info" : e.kind === "banned" ? "bad" : "warn"}>{t.kinds[e.kind] ?? e.kind}</Tag>
                    </td>
                    <td>
                      {e.ip ? (
                        <button type="button" className="link num small" dir="ltr" title={t.filterIp} onClick={() => onIp(e.ip!)}>
                          {e.ip}
                        </button>
                      ) : null}
                    </td>
                    <td className="tiny" style={{ maxWidth: "28rem" }}>
                      {e.email ? <bdi className="block">{e.email}</bdi> : null}
                      <bdi className="muted block" dir="ltr" style={{ textAlign: "start", overflowWrap: "anywhere" }}>
                        {[e.path, e.detail].filter(Boolean).join(" · ")}
                      </bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} />
        </>
      ) : (
        <div className="sheet">
          <Empty>{t.nothing}</Empty>
        </div>
      )}
    </div>
  );
}

/** How the store defends itself, and the button that signs everybody out. */
export function SecuritySettingsForm() {
  const t = useT(securityT);
  const can = useCan();
  const err = useErrorText();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const q = useOverview();
  const [form, setForm] = useState<SecuritySettings | null>(null);
  const [list, setList] = useState("");
  const [customers, setCustomers] = useState(false);
  useEffect(() => {
    if (q.data && !form) {
      setForm(q.data.settings);
      setList(q.data.settings.adminAllowlist.join("\n"));
    }
  }, [q.data, form]);
  const save = useMutation({
    mutationFn: () => api("/admin/settings/security", { method: "PUT", body: { value: { ...form, adminAllowlist: list.split(/\s+/).filter(Boolean) } } }),
    onSuccess: () => {
      toast(t.saved);
      void qc.invalidateQueries({ queryKey: ["security-overview"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const panic = useMutation({
    mutationFn: () => api<{ staff: number; customers: number }>("/admin/security/sign-out-all", { method: "POST", body: { customers } }),
    onSuccess: (r) => toast(fmt(t.panicDone, { staff: r.staff, customers: r.customers })),
    onError: (e) => toast(err(e), true),
  });
  if (!form || !q.data) return <Loading h={400} />;
  const editable = can("staff.manage");
  const set = (patch: Partial<SecuritySettings>) => setForm({ ...form, ...patch });
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <form
        className="sheet sheet-pad grid content-start gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <fieldset className="m-0 grid gap-4 border-0 p-0" disabled={!editable}>
          <Check label={t.autoBan} hint={t.autoBanHint} checked={form.autoBan} onChange={(autoBan) => set({ autoBan })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField label={t.threshold} value={form.banThreshold} min={4} max={200} onChange={(v) => set({ banThreshold: Math.min(200, Math.max(4, v ?? 15)) })} />
            <NumberField label={t.banMinutes} value={form.banMinutes} min={5} max={43200} onChange={(v) => set({ banMinutes: Math.min(43200, Math.max(5, v ?? 120)) })} />
          </div>
          <Check label={t.requireTwoStep} hint={t.requireTwoStepHint} checked={form.requireStaffTwoStep} onChange={(requireStaffTwoStep) => set({ requireStaffTwoStep })} />
          <Check label={t.alertNewDevice} hint={t.alertNewDeviceHint} checked={form.alertNewDevice} onChange={(alertNewDevice) => set({ alertNewDevice })} />
          <label className="field">
            <span className="field-label">{t.allowlist}</span>
            <textarea className="textarea num" dir="ltr" rows={4} value={list} onChange={(e) => setList(e.target.value)} />
            <span className="hint">{t.allowlistHint}</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-small" onClick={() => setList((l) => [...l.split(/\s+/).filter(Boolean), q.data!.yourIp].filter((x, i, a) => a.indexOf(x) === i).join("\n"))}>
              {t.addMine}
            </button>
          </div>
        </fieldset>
        {editable ? (
          <div>
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>
              {t.saveSettings}
            </button>
          </div>
        ) : null}
      </form>
      {editable ? (
        <section className="sheet sheet-pad sec-panic grid content-start gap-3">
          <h2 className="m-0">{t.panic}</h2>
          <p className="small muted m-0">{t.panicHint}</p>
          <Check label={t.panicCustomers} checked={customers} onChange={setCustomers} />
          <div>
            <button
              type="button"
              className="btn btn-danger"
              disabled={panic.isPending}
              onClick={async () => {
                if (await confirm.ask(t.panicConfirm)) panic.mutate();
              }}
            >
              {t.panic}
            </button>
          </div>
          {confirm.node}
        </section>
      ) : null}
    </div>
  );
}
