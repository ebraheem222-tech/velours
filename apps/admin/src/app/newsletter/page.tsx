"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { StateTabs } from "@/components/StateTabs";
import { Drawer, Empty, ErrorBox, Loading, LocalizedField, PageHead, Pager, Tag, TextField, toast, useConfirm, useErrorText, useFieldErrors } from "@/components/ui";
import { common } from "@/i18n/common";
import { inboxT } from "@/i18n/inbox";
import { api, download } from "@/lib/api";
import { date } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";
import { useSettings } from "@/lib/settings";

interface Subscriber {
  id: string;
  email: string;
  locale: string;
  status: "PENDING" | "ACTIVE" | "UNSUBSCRIBED";
  source: string | null;
  createdAt: string;
}
const LANGUAGE_NAMES: Record<string, string> = { ar: "العربية", he: "עברית", en: "English" };
const TONE = { ACTIVE: "ok", PENDING: "warn", UNSUBSCRIBED: undefined } as const;

export default function NewsletterPage() {
  const t = useT(inboxT);
  const c = useT(common);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [q]);
  const list = useQuery({
    queryKey: ["newsletter", status, search, page],
    queryFn: () => api<{ items: Subscriber[]; page: number; pages: number; total: number; counts: Record<string, number> }>("/admin/newsletter", { query: { status, q: search, page, pageSize: 50 } }),
    placeholderData: keepPreviousData,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/newsletter/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(c.actions.deleted);
      void qc.invalidateQueries({ queryKey: ["newsletter"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const counts = list.data?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <>
      <PageHead
        title={t.newsletter}
        intro={t.newsletterIntro}
        actions={
          <>
            <button
              type="button"
              className="btn"
              title={t.exportHint}
              onClick={() => {
                download("/admin/newsletter/export.csv", "newsletter.csv").catch((e) => toast(err(e), true));
              }}
            >
              {t.exportCsv}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setWriting(true)}>
              {t.write}
            </button>
          </>
        }
      />
      <StateTabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={(["", "ACTIVE", "PENDING", "UNSUBSCRIBED"] as const).map((k) => ({ value: k, label: t.states[k]!, count: k ? (counts[k] ?? 0) : total }))}
      />
      <div className="mb-4 max-w-md">
        <input className="input" type="search" dir="ltr" aria-label={t.searchEmail} placeholder={t.searchEmail} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.isLoading ? (
        <Loading h={300} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : list.data?.items.length ? (
        <>
          <div className="sheet table-wrap" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>{t.email}</th>
                  <th>{t.language}</th>
                  <th>{c.words.status}</th>
                  <th>{t.joined}</th>
                  <th>{t.source}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <bdi dir="ltr">{s.email}</bdi>
                    </td>
                    <td>{LANGUAGE_NAMES[s.locale] ?? s.locale}</td>
                    <td>
                      <Tag tone={TONE[s.status]}>{t.states[s.status]}</Tag>
                    </td>
                    <td className="small">{date(s.createdAt, locale)}</td>
                    <td className="small muted">{s.source ?? "—"}</td>
                    <td className="end">
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        onClick={async () => {
                          if (await confirm.ask(t.removeOne)) remove.mutate(s.id);
                        }}
                      >
                        {c.actions.remove}
                      </button>
                    </td>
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
      {writing ? <Campaign confirmed={counts.ACTIVE ?? 0} onClose={() => setWriting(false)} /> : null}
      {confirm.node}
    </>
  );
}

function Campaign({ confirmed, onClose }: { confirmed: number; onClose: () => void }) {
  const t = useT(inboxT);
  const c = useT(common);
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const confirm = useConfirm();
  const settings = useSettings();
  const [subject, setSubject] = useState<LocalizedText>({});
  const [body, setBody] = useState<LocalizedText>({});
  const [testTo, setTestTo] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const send = useMutation({
    mutationFn: (test: boolean) => api<{ queued: number }>("/admin/newsletter/send", { method: "POST", body: { subject, body, testTo: test ? testTo.trim() : undefined } }),
    onSuccess: (r, test) => {
      setErrors({});
      if (test) toast(t.testSent);
      else {
        toast(fmt(t.sent, { n: r.queued }));
        onClose();
      }
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  const emailOff = settings.data && !settings.data.services.email;
  return (
    <Drawer
      title={t.write}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {c.actions.cancel}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={send.isPending || confirmed === 0}
            onClick={async () => {
              if (await confirm.ask(fmt(t.sendConfirm, { n: confirmed }))) send.mutate(false);
            }}
          >
            {fmt(t.sendAll, { n: confirmed })}
          </button>
        </>
      }
    >
      {emailOff ? <div className="notice notice-info">{t.noEmail}</div> : null}
      <LocalizedField label={t.subject} value={subject} onChange={setSubject} required maxLength={140} error={errors.subject} />
      <LocalizedField label={t.body} value={body} onChange={setBody} required multiline rows={8} maxLength={5000} error={errors.body} />
      <p className="hint m-0">{t.bodyHint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <TextField label={t.testTo} type="email" dir="ltr" value={testTo} onChange={setTestTo} error={errors.testTo} className="min-w-64 flex-1" />
        <button type="button" className="btn" disabled={send.isPending || !testTo.trim()} onClick={() => send.mutate(true)}>
          {t.sendTest}
        </button>
      </div>
      {confirm.node}
    </Drawer>
  );
}
