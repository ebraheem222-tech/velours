"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { StateTabs } from "@/components/StateTabs";
import {
  Drawer,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Pager,
  SaveButton,
  SelectField,
  Tag,
  TextField,
  toast,
  useErrorText,
} from "@/components/ui";
import { inboxT } from "@/i18n/inbox";
import { api } from "@/lib/api";
import { date, dateTime, day } from "@/lib/format";
import { useLocale, useT } from "@/lib/locale";

type Tab = "contact" | "events" | "outbox";
type Page<T> = { items: T[]; page: number; pages: number; total: number };

export default function MessagesPage() {
  const t = useT(inboxT);
  const [tab, setTab] = useState<Tab>("contact");
  return (
    <>
      <PageHead title={t.messages} intro={t.messagesIntro} />
      <div className="tabs" role="tablist">
        {(["contact", "events", "outbox"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
          >
            {t.tabs[k]}
          </button>
        ))}
      </div>
      {tab === "contact" ? (
        <Contact />
      ) : tab === "events" ? (
        <Events />
      ) : (
        <Outbox />
      )}
    </>
  );
}

function List<T>({
  q,
  children,
  empty,
}: {
  q: {
    isLoading: boolean;
    error: unknown;
    data?: Page<T>;
    isPlaceholderData: boolean;
    refetch: () => unknown;
  };
  children: (rows: T[]) => ReactNode;
  empty?: ReactNode;
}) {
  if (q.isLoading) return <Loading h={300} />;
  if (q.error) return <ErrorBox error={q.error} retry={() => q.refetch()} />;
  if (!q.data?.items.length)
    return (
      <div className="sheet">
        <Empty>{empty}</Empty>
      </div>
    );
  return (
    <div
      className="sheet table-wrap"
      style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}
    >
      {children(q.data.items)}
    </div>
  );
}

// ── Contact form ──

interface Message {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  status: "NEW" | "READ" | "ARCHIVED";
  createdAt: string;
}

function Contact() {
  const t = useT(inboxT);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Message | null>(null);
  const q = useQuery({
    queryKey: ["messages", status, page],
    queryFn: () =>
      api<Page<Message>>("/admin/messages", {
        query: { status, page, pageSize: 30 },
      }),
    placeholderData: keepPreviousData,
  });
  const mark = useMutation({
    mutationFn: ({ id, to }: { id: string; to: Message["status"] }) =>
      api<Message>(`/admin/messages/${id}`, {
        method: "PATCH",
        body: { status: to },
      }),
    onSuccess: (m) => {
      setOpen((o) => (o && o.id === m.id ? { ...o, status: m.status } : o));
      void qc.invalidateQueries({ queryKey: ["messages"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const show = (m: Message) => {
    setOpen(m);
    if (m.status === "NEW") mark.mutate({ id: m.id, to: "READ" });
  };
  return (
    <>
      <StateTabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={(["", "NEW", "READ", "ARCHIVED"] as const).map((k) => ({
          value: k,
          label: t.msgStates[k]!,
        }))}
      />
      <List q={q}>
        {(rows) => (
          <table className="data">
            <thead>
              <tr>
                <th>{t.from}</th>
                <th>{t.subjectCol}</th>
                <th>{t.received}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr
                  key={m.id}
                  className="row-link"
                  onClick={() => show(m)}
                  style={m.status === "NEW" ? { fontWeight: 600 } : undefined}
                >
                  <td>
                    <button
                      type="button"
                      className="link text-start"
                      onClick={(e) => (e.stopPropagation(), show(m))}
                    >
                      <bdi>{m.name}</bdi>
                    </button>
                  </td>
                  <td>
                    <bdi>{m.subject}</bdi>
                  </td>
                  <td className="small">{dateTime(m.createdAt, locale)}</td>
                  <td>
                    {m.status === "NEW" ? (
                      <Tag tone="info">{t.msgStates.NEW}</Tag>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </List>
      {q.data ? (
        <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} />
      ) : null}
      {open ? (
        <Drawer
          title={open.subject}
          onClose={() => setOpen(null)}
          footer={
            <div className="flex w-full flex-wrap justify-between gap-2">
              <a
                className="btn btn-primary"
                href={`mailto:${encodeURIComponent(open.email)}?subject=${encodeURIComponent(`Re: ${open.subject}`)}`}
              >
                {t.reply}
              </a>
              <span className="flex gap-2">
                {open.status !== "NEW" ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => mark.mutate({ id: open.id, to: "NEW" })}
                  >
                    {t.markUnread}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    mark.mutate({
                      id: open.id,
                      to: open.status === "ARCHIVED" ? "READ" : "ARCHIVED",
                    })
                  }
                >
                  {open.status === "ARCHIVED" ? t.unarchive : t.archive}
                </button>
              </span>
            </div>
          }
        >
          <dl className="kv m-0">
            <dt>{t.from}</dt>
            <dd>
              <bdi>{open.name}</bdi>
            </dd>
            <dt>{t.email}</dt>
            <dd dir="ltr">{open.email}</dd>
            <dt>{t.phone}</dt>
            <dd dir="ltr">{open.phone || "—"}</dd>
            <dt>{t.received}</dt>
            <dd>{dateTime(open.createdAt, locale)}</dd>
          </dl>
          <p
            className="m-0"
            dir="auto"
            style={{ whiteSpace: "pre-line", textAlign: "start" }}
          >
            {open.message}
          </p>
        </Drawer>
      ) : null}
    </>
  );
}

// ── Event requests ──

interface Inquiry {
  id: string;
  kind: string;
  name: string;
  email: string;
  phone: string;
  eventDate: string;
  guests: number;
  budget: string | null;
  venue: string | null;
  message: string;
  status: string;
  notes: string | null;
  createdAt: string;
}

function Events() {
  const t = useT(inboxT);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Inquiry | null>(null);
  const [edit, setEdit] = useState({ status: "NEW", notes: "" });
  useEffect(() => {
    if (open) setEdit({ status: open.status, notes: open.notes ?? "" });
  }, [open]);
  const q = useQuery({
    queryKey: ["inquiries", status, page],
    queryFn: () =>
      api<Page<Inquiry>>("/admin/inquiries", {
        query: { status, page, pageSize: 30 },
      }),
    placeholderData: keepPreviousData,
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/inquiries/${open!.id}`, {
        method: "PATCH",
        body: { status: edit.status, notes: edit.notes.trim() },
      }),
    onSuccess: () => {
      toast(t.saved);
      setOpen(null);
      void qc.invalidateQueries({ queryKey: ["inquiries"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const tone = (s: string) =>
    s === "NEW"
      ? "info"
      : s === "IN_PROGRESS"
        ? "warn"
        : s === "WON"
          ? "ok"
          : undefined;
  return (
    <>
      <StateTabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={(["", "NEW", "IN_PROGRESS", "WON", "LOST"] as const).map(
          (k) => ({ value: k, label: t.eventStates[k]! }),
        )}
      />
      <List q={q}>
        {(rows) => (
          <table className="data">
            <thead>
              <tr>
                <th>{t.from}</th>
                <th>{t.channel}</th>
                <th>{t.eventDate}</th>
                <th className="end">{t.guests}</th>
                <th>{t.status}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="row-link" onClick={() => setOpen(m)}>
                  <td>
                    <button
                      type="button"
                      className="link text-start"
                      onClick={(e) => (e.stopPropagation(), setOpen(m))}
                    >
                      <bdi>{m.name}</bdi>
                    </button>
                  </td>
                  <td>{t.eventKinds[m.kind] ?? m.kind}</td>
                  <td>
                    {/^\d{4}-\d{2}-\d{2}$/.test(m.eventDate) ? (
                      day(m.eventDate, locale, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    ) : (
                      <bdi>{m.eventDate}</bdi>
                    )}
                  </td>
                  <td className="end num">{m.guests}</td>
                  <td>
                    <Tag tone={tone(m.status)}>
                      {t.eventStates[m.status] ?? m.status}
                    </Tag>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </List>
      {q.data ? (
        <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} />
      ) : null}
      {open ? (
        <Drawer
          title={`${t.eventKinds[open.kind] ?? open.kind}: ${open.name}`}
          onClose={() => setOpen(null)}
          footer={
            <>
              <a
                className="btn"
                href={`mailto:${encodeURIComponent(open.email)}`}
              >
                {t.reply}
              </a>
              <SaveButton busy={save.isPending} form="inquiry-form" />
            </>
          }
        >
          <dl className="kv m-0">
            <dt>{t.email}</dt>
            <dd dir="ltr">{open.email}</dd>
            <dt>{t.phone}</dt>
            <dd dir="ltr">{open.phone}</dd>
            <dt>{t.eventDate}</dt>
            <dd>
              {/^\d{4}-\d{2}-\d{2}$/.test(open.eventDate) ? (
                day(open.eventDate, locale, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })
              ) : (
                <bdi>{open.eventDate}</bdi>
              )}
            </dd>
            <dt>{t.guests}</dt>
            <dd className="num">{open.guests}</dd>
            <dt>{t.budget}</dt>
            <dd>
              <bdi>{open.budget || "—"}</bdi>
            </dd>
            <dt>{t.venue}</dt>
            <dd>
              <bdi>{open.venue || "—"}</bdi>
            </dd>
            <dt>{t.received}</dt>
            <dd>{date(open.createdAt, locale)}</dd>
          </dl>
          <p
            className="m-0"
            dir="auto"
            style={{ whiteSpace: "pre-line", textAlign: "start" }}
          >
            {open.message}
          </p>
          <form
            id="inquiry-form"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <SelectField
              label={t.status}
              value={edit.status}
              onChange={(s) => setEdit({ ...edit, status: s })}
              options={(["NEW", "IN_PROGRESS", "WON", "LOST"] as const).map(
                (k) => ({ value: k, label: t.eventStates[k]! }),
              )}
            />
            <TextField
              label={t.notes}
              value={edit.notes}
              multiline
              rows={4}
              maxLength={3000}
              onChange={(notes) => setEdit({ ...edit, notes })}
            />
          </form>
        </Drawer>
      ) : null}
    </>
  );
}

// ── Sent emails and texts ──

interface OutboxMessage {
  id: string;
  channel: "EMAIL" | "SMS";
  to: string;
  template: string;
  status: "PENDING" | "SENDING" | "SENT" | "FAILED" | "SKIPPED";
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

function Outbox() {
  const t = useT(inboxT);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["outbox", status, page],
    queryFn: () =>
      api<Page<OutboxMessage>>("/admin/outbox", {
        query: { status, page, pageSize: 40 },
      }),
    placeholderData: keepPreviousData,
  });
  const retry = useMutation({
    mutationFn: (id: string) =>
      api(`/admin/outbox/${id}/retry`, { method: "POST" }),
    onSuccess: () => {
      toast(t.retried);
      void qc.invalidateQueries({ queryKey: ["outbox"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const tone = (s: OutboxMessage["status"]) =>
    s === "SENT"
      ? "ok"
      : s === "FAILED"
        ? "bad"
        : s === "SKIPPED"
          ? "warn"
          : "info";
  return (
    <>
      <StateTabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={(["", "PENDING", "SENT", "FAILED", "SKIPPED"] as const).map(
          (k) => ({ value: k, label: t.outStates[k]! }),
        )}
      />
      <p className="hint mb-3 mt-0">{t.skippedHint}</p>
      <List q={q}>
        {(rows) => (
          <table className="data">
            <thead>
              <tr>
                <th>{t.what}</th>
                <th>{t.to}</th>
                <th>{t.created}</th>
                <th>{t.status}</th>
                <th className="end">{t.attempts}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const devKept =
                  m.status === "SENT" &&
                  Boolean(m.lastError?.startsWith("Development:"));
                const problem = devKept
                  ? null
                  : m.status === "SKIPPED"
                    ? t.noProvider
                    : m.lastError;
                return (
                  <tr key={m.id}>
                    <td>
                      {t.templates[m.template] ?? m.template}
                      <span className="tiny muted block">
                        {t.channels[m.channel]}
                      </span>
                    </td>
                    <td
                      className="small"
                      dir="ltr"
                      style={{ textAlign: "start" }}
                    >
                      {m.to}
                    </td>
                    <td className="small">{dateTime(m.createdAt, locale)}</td>
                    <td>
                      <Tag tone={devKept ? "info" : tone(m.status)}>
                        {devKept ? t.devKept : t.outStates[m.status]}
                      </Tag>
                      {problem ? (
                        <span
                          className="tiny muted block"
                          dir="auto"
                          style={{ textAlign: "start" }}
                          title={problem}
                        >
                          {problem.slice(0, 80)}
                        </span>
                      ) : null}
                    </td>
                    <td className="end num">{m.attempts}</td>
                    <td className="end">
                      {m.status === "FAILED" || m.status === "SKIPPED" ? (
                        <button
                          type="button"
                          className="btn btn-small"
                          disabled={retry.isPending}
                          onClick={() => retry.mutate(m.id)}
                        >
                          {t.retry}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </List>
      {q.data ? (
        <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} />
      ) : null}
    </>
  );
}
