"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { StateTabs } from "@/components/StateTabs";
import { Empty, ErrorBox, Loading, PageHead, Pager, Tag, toast, useConfirm, useErrorText } from "@/components/ui";
import { common } from "@/i18n/common";
import { inboxT } from "@/i18n/inbox";
import { api } from "@/lib/api";
import { date } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";

interface Review {
  id: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  status: "PENDING" | "PUBLISHED" | "HIDDEN";
  isDemo: boolean;
  locale: string;
  createdAt: string;
  product: { name: LocalizedText; slug: string };
}

export default function ReviewsPage() {
  const t = useT(inboxT);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const [status, setStatus] = useState("PENDING");
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ["reviews", status, page],
    queryFn: () => api<{ items: Review[]; page: number; pages: number; total: number }>("/admin/reviews", { query: { status, page, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  });
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["reviews"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const moderate = useMutation({
    mutationFn: ({ id, to }: { id: string; to: Review["status"] }) => api(`/admin/reviews/${id}`, { method: "PATCH", body: { status: to } }),
    onSuccess: (_d, v) => {
      toast(v.to === "PUBLISHED" ? t.published : t.hidden);
      done();
    },
    onError: (e) => toast(err(e), true),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/reviews/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(c.actions.deleted);
      done();
    },
    onError: (e) => toast(err(e), true),
  });
  return (
    <>
      <PageHead title={t.reviews} intro={t.reviewsIntro} />
      <StateTabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={(["PENDING", "PUBLISHED", "HIDDEN", ""] as const).map((k) => ({ value: k, label: t.reviewStates[k]! }))}
      />
      {list.isLoading ? (
        <Loading h={300} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : list.data?.items.length ? (
        <>
          <ul className="m-0 grid list-none gap-3 p-0" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            {list.data.items.map((r) => (
              <li key={r.id} className="sheet sheet-pad grid gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{text(r.product.name)}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {r.isDemo ? <Tag>{t.example}</Tag> : null}
                    {status === "" ? <Tag tone={r.status === "PUBLISHED" ? "ok" : r.status === "PENDING" ? "warn" : undefined}>{t.reviewStates[r.status]}</Tag> : null}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 small">
                  <span aria-label={fmt(t.stars, { n: r.rating })} title={fmt(t.stars, { n: r.rating })} style={{ color: "var(--a-gold)", letterSpacing: "0.1em" }}>
                    <span aria-hidden="true">
                      {"★".repeat(r.rating)}
                      <span style={{ color: "var(--a-line)" }}>{"★".repeat(5 - r.rating)}</span>
                    </span>
                  </span>
                  <bdi className="font-medium">{r.authorName}</bdi>
                  <span className="muted">{date(r.createdAt, locale)}</span>
                </div>
                <div lang={r.locale} dir="auto" className="grid gap-1" style={{ textAlign: "start" }}>
                  {r.title ? <strong>{r.title}</strong> : null}
                  <p className="m-0" style={{ whiteSpace: "pre-line" }}>
                    {r.body}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {r.status !== "PUBLISHED" ? (
                    <button type="button" className="btn btn-small btn-primary" disabled={moderate.isPending} onClick={() => moderate.mutate({ id: r.id, to: "PUBLISHED" })}>
                      {t.publish}
                    </button>
                  ) : null}
                  {r.status !== "HIDDEN" ? (
                    <button type="button" className="btn btn-small" disabled={moderate.isPending} onClick={() => moderate.mutate({ id: r.id, to: "HIDDEN" })}>
                      {t.hide}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    disabled={remove.isPending}
                    onClick={async () => {
                      if (await confirm.ask(t.deleteReview)) remove.mutate(r.id);
                    }}
                  >
                    {c.actions.delete}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <Pager page={list.data.page} pages={list.data.pages} onPage={setPage} />
        </>
      ) : (
        <div className="sheet">
          <Empty />
        </div>
      )}
      {confirm.node}
    </>
  );
}
