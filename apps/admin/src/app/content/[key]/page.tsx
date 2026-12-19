"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BannersDoc, HomeDoc, PageDoc, SiteDoc, ThemeDoc } from "@velours/shared";
import { BannersEditor } from "@/components/content/BannersEditor";
import { HomeEditor } from "@/components/content/HomeEditor";
import { PageEditor } from "@/components/content/PageEditor";
import { SiteEditor } from "@/components/content/SiteEditor";
import { ThemeEditor } from "@/components/content/ThemeEditor";
import { ErrorBox, Loading, PageHead, Tag, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { api, ApiError } from "@/lib/api";
import { docName, docPath } from "@/lib/content";
import { date, dateTime } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";

interface ContentDetail {
  key: string;
  draft: unknown;
  published: unknown;
  hasDraft: boolean;
  version: number;
  revisions: { version: number; publishedAt: string; publishedById: string | null }[];
}

export default function ContentEditorPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key);
  const t = useT(contentT);
  const locale = useLocale();
  const can = useCan();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ["content", key], queryFn: () => api<ContentDetail>(`/admin/content/${encodeURIComponent(key)}`) });
  const [doc, setDoc] = useState<unknown>(null);
  const [dirty, setDirtyState] = useState(false);
  const dirtyRef = useRef(false);
  const setDirty = (v: boolean) => {
    dirtyRef.current = v;
    setDirtyState(v);
  };
  const [problems, setProblems] = useState<string[]>([]);
  // Fresh data from the server replaces the form only when there are no unsaved edits.
  useEffect(() => {
    if (q.data && !dirtyRef.current) setDoc(q.data.draft);
  }, [q.data]);
  // Leaving with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["content"] });
  };
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.details?.length) setProblems(e.details.map((d) => d.path));
    toast(err(e), true);
  };
  const saveDraft = async () => {
    await api(`/admin/content/${encodeURIComponent(key)}`, { method: "PUT", body: { data: doc } });
    setDirty(false);
    setProblems([]);
  };
  const save = useMutation({
    mutationFn: saveDraft,
    onSuccess: () => {
      toast(t.draftSaved);
      refresh();
    },
    onError: fail,
  });
  const publish = useMutation({
    mutationFn: async () => {
      if (dirty) await saveDraft();
      await api(`/admin/content/${encodeURIComponent(key)}/publish`, { method: "POST" });
    },
    onSuccess: () => {
      toast(t.published);
      refresh();
    },
    onError: fail,
  });
  const discard = useMutation({
    mutationFn: () => api(`/admin/content/${encodeURIComponent(key)}/draft`, { method: "DELETE" }),
    onSuccess: () => {
      toast(t.discarded);
      setDirty(false);
      refresh();
    },
    onError: fail,
  });
  const restore = useMutation({
    mutationFn: (version: number) => api(`/admin/content/${encodeURIComponent(key)}/restore`, { method: "POST", body: { version } }),
    onSuccess: () => {
      toast(t.restored);
      setDirty(false);
      refresh();
    },
    onError: fail,
  });
  const preview = useMutation({
    mutationFn: async () => {
      if (dirty) await saveDraft();
    },
    onSuccess: () => {
      refresh();
      window.open(`/${locale}${docPath(key)}?preview=1`, "_blank", "noopener");
    },
    onError: fail,
  });
  const set = (next: unknown) => {
    setDoc(next);
    setDirty(true);
  };
  const canPublish = can("content.publish");
  const busy = save.isPending || publish.isPending || discard.isPending || restore.isPending || preview.isPending;
  const name = t.docs[docName(key)] ?? key;
  const editor =
    doc === null ? null : key === "site" ? (
      <SiteEditor doc={doc as SiteDoc} set={set} />
    ) : key === "theme" ? (
      <ThemeEditor doc={doc as ThemeDoc} set={set} />
    ) : key === "home" ? (
      <HomeEditor doc={doc as HomeDoc} set={set} />
    ) : key === "banners" ? (
      <BannersEditor doc={doc as BannersDoc} set={set} />
    ) : (
      <PageEditor doc={doc as PageDoc} set={set} />
    );
  return (
    <>
      <p className="no-print m-0 mb-2 small">
        <Link className="link" href="/content">
          {t.back}
        </Link>
      </p>
      <PageHead
        title={name}
        intro={
          q.data ? (
            <span className="flex flex-wrap items-center gap-2">
              {dirty ? <Tag tone="warn">{t.unsaved}</Tag> : q.data.hasDraft ? <Tag tone="warn">{t.unpublished}</Tag> : null}
              {q.data.revisions[0] ? fmt(t.publishedOn, { date: dateTime(q.data.revisions[0].publishedAt, locale) }) : t.neverPublished}
            </span>
          ) : null
        }
        actions={
          <>
            <button type="button" className="btn" disabled={busy || !q.data} onClick={() => preview.mutate()} title={t.previewHint}>
              {t.preview}
            </button>
            {key === "theme" && !canPublish ? null : (
              <button type="button" className="btn" disabled={busy || !dirty} onClick={() => save.mutate()}>
                {t.saveDraft}
              </button>
            )}
            {canPublish ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || (!dirty && !q.data?.hasDraft)}
                onClick={async () => {
                  if (await confirm.ask(t.publishConfirm)) publish.mutate();
                }}
              >
                {t.publish}
              </button>
            ) : null}
          </>
        }
      />
      {!canPublish ? <div className="notice notice-info mb-4">{t.noPublish}</div> : null}
      {problems.length ? (
        <div className="notice notice-bad mb-4">
          {t.problems}
          <ul className="m-0 mt-1 ps-5 tiny" dir="ltr" style={{ textAlign: "start" }}>
            {problems.slice(0, 8).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {q.isLoading ? (
        <Loading h={500} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0">{editor}</div>
          <aside className="sheet sheet-pad grid gap-3">
            <h2 className="m-0">{t.history}</h2>
            {q.data?.revisions.length ? (
              <ul className="m-0 grid list-none gap-2 p-0 small">
                {q.data.revisions.map((r) => (
                  <li key={r.version} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {fmt(t.version, { n: r.version })}
                      <span className="tiny muted block">{date(r.publishedAt, locale)}</span>
                    </span>
                    {canPublish ? (
                      <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => restore.mutate(r.version)}>
                        {t.restore}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted m-0">{t.noHistory}</p>
            )}
            {q.data?.hasDraft ? (
              <button
                type="button"
                className="btn btn-small btn-danger"
                disabled={busy}
                onClick={async () => {
                  if (await confirm.ask(t.discardConfirm)) discard.mutate();
                }}
              >
                {t.discard}
              </button>
            ) : null}
          </aside>
        </div>
      )}
      {confirm.node}
    </>
  );
}
