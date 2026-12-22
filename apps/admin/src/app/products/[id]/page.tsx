"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EasyEditor } from "@/components/products/EasyEditor";
import { FullEditor } from "@/components/products/FullEditor";
import { KindArt, KindPicker } from "@/components/products/KindPicker";
import { SaveBar } from "@/components/products/SaveBar";
import { useProductForm, type Saved } from "@/components/products/useProductForm";
import { ErrorBox, Loading, PageHead, Tag, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { common } from "@/i18n/common";
import { productsT } from "@/i18n/products";
import { api, ApiError } from "@/lib/api";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";
import type { LocalizedText } from "@velours/shared";
import type { Loaded } from "@/lib/product-form";
import { isKind, type Kind } from "@/lib/product-kinds";

export default function ProductEditorPage() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const isNew = id === "new";
  const kind = sp.get("kind");
  const q = useQuery({ queryKey: ["product", id], queryFn: () => api<Loaded>(`/admin/products/${id}`), enabled: !isNew, gcTime: 0 });
  const t = useT(catalog);
  const [done, setDone] = useState<Saved | null>(null);
  // Counts the products added one after another: each starts with an empty form.
  const [round, setRound] = useState(0);
  if (isNew && done && isKind(kind)) {
    return (
      <Done
        saved={done}
        kind={kind}
        onAnother={() => {
          setDone(null);
          setRound((n) => n + 1);
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  return (
    <>
      <p className="m-0 mb-2 small">
        <Link href="/products" className="link">
          {t.back}
        </Link>
      </p>
      {isNew ? (
        isKind(kind) || sp.get("view") === "all" ? (
          <Editor key={`new-${kind}-${round}`} kind={isKind(kind) ? kind : null} onPublished={setDone} />
        ) : (
          <KindPicker />
        )
      ) : q.isLoading ? (
        <Loading h={600} />
      ) : q.data ? (
        <Editor key={q.data.id} loaded={q.data} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : null}
    </>
  );
}

function Editor({ loaded, kind = null, onPublished }: { loaded?: Loaded; kind?: Kind | null; onPublished?: (s: Saved) => void }) {
  const t = useT(catalog);
  const p = useT(productsT);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const can = useCan();
  const router = useRouter();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const join = useJoin();
  const editable = can("products.edit");
  const [view, setView] = useState<"easy" | "full">(loaded || kind ? "easy" : "full");
  const form = useProductForm({
    loaded,
    kind,
    onSaved: (s) => {
      if (loaded) {
        toast(loaded.status === s.status ? t.saved : s.status === "ACTIVE" ? p.shownNow : s.status === "DRAFT" ? p.hiddenNow : t.saved);
        return;
      }
      // Working on another page by now: told, not pulled back.
      if (s.left) {
        toast(s.status === "ACTIVE" ? p.shownNow : p.draftSaved);
        return;
      }
      if (s.status === "ACTIVE" && kind && onPublished) {
        window.scrollTo(0, 0);
        onPublished(s);
        return;
      }
      toast(s.status === "ACTIVE" ? t.created : p.draftSaved);
      router.replace(`/products/${s.id}`);
    },
  });
  const { f, errors } = form;
  // The rarer kinds (a cake designed by the customer, a gift card) have questions only the full form asks.
  const easy = view === "easy" && form.kind !== null;
  const goTo = (v: "easy" | "full") => {
    if (v === "full") form.settleWay();
    setView(v);
    window.scrollTo(0, 0);
  };

  const duplicate = useMutation({
    mutationFn: () => api<{ id: string }>(`/admin/products/${loaded!.id}/duplicate`, { method: "POST" }),
    onSuccess: (r) => {
      toast(t.duplicated);
      void qc.invalidateQueries({ queryKey: ["products"] });
      router.push(`/products/${r.id}`);
    },
    onError: (e) => toast(err(e), true),
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/products/${loaded!.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(c.actions.deleted);
      void qc.invalidateQueries({ queryKey: ["products"] });
      router.replace("/products");
    },
    onError: (e) => {
      const gifts = e instanceof ApiError && e.code === "in_gift" ? ((e.details ?? []) as { name?: LocalizedText }[]).map((g) => text(g.name)).filter(Boolean) : [];
      toast(gifts.length ? fmt(p.inGifts, { list: join(...gifts) }) : err(e), true);
    },
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        // Enter in a field never publishes anything: only the buttons below save.
        e.preventDefault();
      }}
    >
      <PageHead
        title={text(f.name) || (kind ? p.newOf[kind] : t.newProduct)}
        intro={
          loaded ? (
            <span className="flex flex-wrap items-center gap-2">
              <Tag tone={loaded.status === "ACTIVE" ? "ok" : loaded.status === "ARCHIVED" ? undefined : "warn"}>{t.status[loaded.status]}</Tag>
              {loaded.isDemo ? <Tag>{t.example}</Tag> : null}
              {loaded.status === "ACTIVE" ? (
                <a href={`/${locale}/p/${loaded.slug}`} target="_blank" rel="noopener" className="link small">
                  {t.preview}
                </a>
              ) : null}
            </span>
          ) : undefined
        }
        actions={
          <>
            {form.kind ? (
              <div className="pf-views" role="group" aria-label={p.viewLabel}>
                <button type="button" aria-pressed={easy} onClick={() => goTo("easy")}>
                  {p.easyView}
                </button>
                <button type="button" aria-pressed={!easy} onClick={() => goTo("full")}>
                  {p.fullView}
                </button>
              </div>
            ) : null}
            {loaded && editable ? (
              <button type="button" className="btn" disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>
                {t.duplicate}
              </button>
            ) : null}
          </>
        }
      />
      {loaded?.isDemo ? <p className="notice notice-info mb-4">{t.exampleHint}</p> : null}
      {form.kept ? (
        <p className="notice notice-info mb-4 flex flex-wrap items-center gap-3">
          <span>{p.kept}</span>
          <button
            type="button"
            className="link"
            onClick={async () => {
              if (await confirm.ask(p.startOverAsk)) form.startOver();
            }}
          >
            {p.startOver}
          </button>
        </p>
      ) : null}
      {Object.keys(errors).length ? (
        <div className="notice notice-bad mb-4" role="alert" tabIndex={-1} data-errors="">
          <p className="m-0 font-medium">{c.errors.invalid}</p>
          <ul className="small m-0 mt-1 ps-5">
            {Object.entries(errors)
              .slice(0, 8)
              .map(([k, v]) => (
                <li key={k}>
                  {form.where(k)}: {v}
                </li>
              ))}
          </ul>
        </div>
      ) : null}
      {easy ? <EasyEditor key={form.round} form={form} kind={form.kind!} editable={editable} onDetails={() => goTo("full")} /> : <FullEditor form={form} editable={editable} />}
      {loaded && can("products.delete") ? (
        <section className="sheet sheet-pad mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="small muted m-0">{t.deleteHint}</p>
          <button
            type="button"
            className="btn btn-danger"
            disabled={remove.isPending || loaded.status === "ACTIVE"}
            onClick={async () => {
              if (await confirm.ask(`${t.confirmDelete} ${c.words.cannotUndo}`)) remove.mutate();
            }}
          >
            {t.deleteProduct}
          </button>
        </section>
      ) : null}
      {editable ? <SaveBar form={form} easy={easy} /> : null}
      {confirm.node}
    </form>
  );
}

/** After publishing: see it, or go on with the next one. */
function Done({ saved, kind, onAnother }: { saved: Saved; kind: Kind; onAnother: () => void }) {
  const p = useT(productsT);
  const text = useText();
  const locale = useLocale();
  // The button that was pressed is gone: whoever listens or uses the keys goes on from here.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  return (
    <section className="sheet pf-done">
      <KindArt kind={kind} size={150} />
      <h1 ref={title} tabIndex={-1}>
        {p.published}
      </h1>
      <p className="muted">{fmt(p.publishedText, { name: text(saved.name) })}</p>
      <div>
        <button type="button" className="btn btn-primary" onClick={onAnother}>
          {p.another[kind]}
        </button>
        <a href={`/${locale}/p/${saved.slug}`} target="_blank" rel="noopener" className="btn">
          {p.seeIt}
        </a>
        <Link href={`/products/${saved.id}`} className="btn btn-ghost">
          {p.editIt}
        </Link>
        <Link href="/products" className="btn btn-ghost">
          {p.allProducts}
        </Link>
      </div>
    </section>
  );
}
