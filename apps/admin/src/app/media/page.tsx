"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Thumb, UploadButton, type Media } from "@/components/Media";
import { Drawer, LocalizedField, Loading, PageHead, Pager, SaveButton, Tag, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { useT, useText } from "@/lib/locale";

export default function MediaPage() {
  const t = useT(catalog);
  const c = useT(common);
  const text = useText();
  const can = useCan();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const [kind, setKind] = useState<Media["kind"]>("IMAGE");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Media | null>(null);
  const [alt, setAlt] = useState<Media["alt"]>(null);
  const q = useQuery({
    queryKey: ["media", kind, page, "library"],
    queryFn: () => api<{ items: Media[]; page: number; pages: number; total: number }>(`/admin/media?kind=${kind}&page=${page}&pageSize=48`),
    placeholderData: keepPreviousData,
  });
  const saveAlt = useMutation({
    mutationFn: () => api(`/admin/media/${open!.id}`, { method: "PATCH", body: { alt: alt ?? {} } }),
    onSuccess: () => {
      toast(t.altSaved);
      setOpen(null);
      void qc.invalidateQueries({ queryKey: ["media"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/media/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(c.actions.deleted);
      setOpen(null);
      void qc.invalidateQueries({ queryKey: ["media"] });
    },
    onError: (e) => toast(err(e), true),
  });
  return (
    <>
      <PageHead title={t.library} intro={t.libraryIntro} actions={can("products.edit") ? <UploadButton /> : null} />
      <div className="tabs" role="tablist">
        {(["IMAGE", "VIDEO", "MODEL"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => {
              setKind(k);
              setPage(1);
            }}
          >
            {t.kinds[k]}
          </button>
        ))}
      </div>
      {q.isLoading ? (
        <Loading h={400} />
      ) : (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(9.5rem, 1fr))", opacity: q.isPlaceholderData ? 0.6 : 1 }}>
            {q.data?.items.map((m) => (
              <button
                key={m.id}
                type="button"
                className="sheet grid gap-1.5 p-2 text-start"
                style={{ cursor: "pointer" }}
                onClick={() => {
                  setOpen(m);
                  setAlt(m.alt);
                }}
              >
                <Thumb media={m} size={144} className="w-full" />
                <span className="tiny truncate">{text(m.alt ?? {}) || <span className="muted">—</span>}</span>
                <span className="flex gap-1">
                  {!m.alt || !Object.values(m.alt).some(Boolean) ? <Tag tone="warn">{t.altText}</Tag> : null}
                  {m.isDemo ? <Tag>{t.example}</Tag> : null}
                </span>
              </button>
            ))}
          </div>
          {q.data ? <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} /> : null}
        </>
      )}
      {open ? (
        <Drawer
          title={t.altText}
          onClose={() => setOpen(null)}
          footer={
            <div className="flex w-full justify-between gap-2">
              {can("products.delete") ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={async () => {
                    if (await confirm.ask(t.confirmDeleteFile)) remove.mutate(open.id);
                  }}
                >
                  {t.deleteFile}
                </button>
              ) : (
                <span />
              )}
              {can("products.edit") ? <SaveButton busy={saveAlt.isPending} form="alt-form" /> : null}
            </div>
          }
        >
          {open.kind === "IMAGE" ? (
            <img src={open.url} alt="" className="max-h-80 w-full rounded object-contain" style={{ background: "var(--a-sheet-alt)" }} />
          ) : null}
          <p className="tiny muted m-0 num">
            <bdi dir="ltr">
              {open.width && open.height ? `${open.width} × ${open.height}` : ""} {open.mime ?? ""} {open.bytes ? `${Math.round(open.bytes / 1024)} KB` : ""}
            </bdi>
          </p>
          <form
            id="alt-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveAlt.mutate();
            }}
          >
            <LocalizedField label={t.altText} value={alt} onChange={setAlt} maxLength={200} />
          </form>
        </Drawer>
      ) : null}
      {confirm.node}
    </>
  );
}
