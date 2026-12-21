"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { HOME_SECTION_NAMES, type HomeDoc, type HomeSection, type HomeSectionType, type LocalizedText } from "@velours/shared";
import { MediaIdField, MediaIdsField } from "@/components/Media";
import { Check, LocalizedField, NumberField, SelectField, Tag, TextField, useConfirm } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { scenesT } from "@/i18n/scenes";
import { api } from "@/lib/api";
import { fmt, useT, useText } from "@/lib/locale";
import { ItemTools, moveItem, newId, Panel } from "./parts";

interface Named {
  id: string;
  name: LocalizedText;
}

const SECTION_TYPES = Object.keys(HOME_SECTION_NAMES) as HomeSectionType[];

/** A new section of a type, with empty text the merchant fills in. */
function blankSection(type: HomeSectionType): HomeSection {
  const base = { id: newId(type), enabled: true };
  switch (type) {
    case "hero":
      return { ...base, type, headline: {}, sub: {}, ctaShop: {}, ctaCustom: {}, featuredProductId: null, posterMediaId: null, videoMediaId: null, videoLayout: "backdrop", shade: 35 };
    case "collections":
      return { ...base, type, title: {}, intro: {}, collectionIds: [] };
    case "bestsellers":
      return { ...base, type, title: {}, limit: 6 };
    case "flavours":
      return { ...base, type, title: {}, intro: {} };
    case "signature":
      return { ...base, type, title: {}, body: {}, productId: null };
    case "story":
      return { ...base, type, title: {}, intro: {}, stages: Array.from({ length: 5 }, () => ({ title: {}, text: {} })), videoMediaId: null, posterMediaId: null, videoMode: "scroll", framesId: null };
    case "seasonal":
      return { ...base, type, title: {}, body: {}, collectionId: null };
    case "builder":
      return { ...base, type, title: {}, body: {} };
    case "weddings":
      return { ...base, type, title: {}, body: {}, mediaId: null };
    case "gifts":
      return { ...base, type, title: {}, body: {}, collectionId: null };
    case "atelier":
      return { ...base, type, title: {}, body: {}, mediaId: null };
    case "reviews":
      return { ...base, type, title: {} };
    case "gallery":
      return { ...base, type, title: {}, handle: "", mediaIds: [] };
    case "newsletter":
      return { ...base, type, title: {}, body: {} };
    case "cinema":
      return { ...base, type, title: {}, body: {}, cta: {}, href: "", videoMediaId: null, posterMediaId: null, mode: "play", size: "screen", align: "start", shade: 35, sound: false, framesId: null };
  }
}

/** Videos are chosen on the cinematic scenes page, where they can be seen and uploaded. */
function VideoLink({ id, has }: { id: string; has: boolean }) {
  const s = useT(scenesT);
  return (
    <p className="notice notice-info m-0 flex flex-wrap items-center justify-between gap-2">
      <span>
        {s.video}: {has ? "✓" : s.noVideo}
      </span>
      <Link className="btn btn-small" href={`/scenes#scene-${id}`}>
        {s.title}
      </Link>
    </p>
  );
}

export function HomeEditor({ doc, set }: { doc: HomeDoc; set: (d: HomeDoc) => void }) {
  const t = useT(contentT);
  const text = useText();
  const confirm = useConfirm();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<HomeSectionType>("signature");
  const sections = doc.sections;
  const update = (id: string, next: HomeSection) => set({ sections: sections.map((s) => (s.id === id ? next : s)) });
  const titleOf = (s: HomeSection) => ("title" in s && text(s.title)) || ("headline" in s && text(s.headline)) || "";
  return (
    <Panel
      title={t.sections}
      actions={
        sections.length < 20 ? (
          <span className="flex flex-wrap items-center gap-2">
            <select className="select" aria-label={t.addSection} value={adding} onChange={(e) => setAdding(e.target.value as HomeSectionType)} style={{ width: "auto" }}>
              {SECTION_TYPES.map((k) => (
                <option key={k} value={k}>
                  {text(HOME_SECTION_NAMES[k])}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                const s = blankSection(adding);
                set({ sections: [...sections, s] });
                setOpen(s.id);
              }}
            >
              {t.addSection}
            </button>
          </span>
        ) : null
      }
    >
      <ol className="m-0 grid list-none gap-2 p-0">
        {sections.map((s, i) => {
          const name = text(HOME_SECTION_NAMES[s.type]);
          const isOpen = open === s.id;
          return (
            <li key={s.id} className="rounded" style={{ border: "1px solid var(--a-line)", background: s.enabled ? "var(--a-sheet)" : "var(--a-sheet-alt)" }}>
              <div className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="num tiny muted" style={{ width: "1.5rem" }}>
                  {i + 1}
                </span>
                <span className="grid min-w-0 flex-1">
                  <strong>{name}</strong>
                  <span className="small muted truncate">{titleOf(s)}</span>
                </span>
                <Tag tone={s.enabled ? "ok" : undefined}>{s.enabled ? t.shown : t.hiddenSection}</Tag>
                <button type="button" className="btn btn-small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                  {isOpen ? t.close : t.edit}
                </button>
                <ItemTools
                  index={i}
                  count={sections.length}
                  label={name}
                  onMove={(from, to) => set({ sections: moveItem(sections, from, to) })}
                  onRemove={async () => {
                    if (await confirm.ask(t.removeSection)) set({ sections: sections.filter((x) => x.id !== s.id) });
                  }}
                />
              </div>
              {isOpen ? (
                <div className="grid gap-4 border-t px-3 py-4" style={{ borderColor: "var(--a-line)" }}>
                  <Check label={t.shown} checked={s.enabled} onChange={(enabled) => update(s.id, { ...s, enabled })} />
                  <SectionFields section={s} onChange={(next) => update(s.id, next)} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {confirm.node}
    </Panel>
  );
}

function usePickLists() {
  const products = useQuery({ queryKey: ["products-pick"], queryFn: () => api<{ items: Named[] }>("/admin/products?pageSize=100"), staleTime: 60_000 });
  const collections = useQuery({ queryKey: ["collections"], queryFn: () => api<Named[]>("/admin/collections"), staleTime: 60_000 });
  return { products: products.data?.items ?? [], collections: collections.data ?? [] };
}

function SectionFields({ section: s, onChange }: { section: HomeSection; onChange: (s: HomeSection) => void }) {
  const t = useT(contentT);
  const text = useText();
  const lists = usePickLists();
  // Every section keeps its own shape; this helper only merges fields the section has.
  const put = (patch: Record<string, unknown>) => onChange({ ...s, ...patch } as HomeSection);
  const pick = (label: string, items: Named[], value: string | null | undefined, key: string) => (
    <SelectField label={label} value={value ?? ""} onChange={(v) => put({ [key]: v || null })} options={[{ value: "", label: t.none }, ...items.map((x) => ({ value: x.id, label: text(x.name) }))]} />
  );
  const title = "title" in s ? <LocalizedField label={t.sectionTitle} value={s.title} onChange={(v) => put({ title: v })} maxLength={120} /> : null;
  switch (s.type) {
    case "hero":
      return (
        <>
          <LocalizedField label={t.headline} value={s.headline} onChange={(v) => put({ headline: v })} maxLength={140} />
          <LocalizedField label={t.sub} value={s.sub} onChange={(v) => put({ sub: v })} multiline rows={2} maxLength={300} />
          <div className="grid gap-4 lg:grid-cols-2">
            <LocalizedField label={t.ctaShop} value={s.ctaShop} onChange={(v) => put({ ctaShop: v })} maxLength={40} />
            <LocalizedField label={t.ctaCustom} value={s.ctaCustom} onChange={(v) => put({ ctaCustom: v })} maxLength={40} />
          </div>
          {pick(t.featuredProduct, lists.products, s.featuredProductId, "featuredProductId")}
          <MediaIdField label={t.poster} value={s.posterMediaId} onChange={(v) => put({ posterMediaId: v })} />
          <VideoLink id={s.id} has={Boolean(s.videoMediaId)} />
        </>
      );
    case "collections":
      return (
        <>
          {title}
          <LocalizedField label={t.sectionIntro} value={s.intro} onChange={(v) => put({ intro: v })} multiline rows={2} maxLength={300} />
          <fieldset className="m-0 border-0 p-0">
            <legend className="field-label mb-1">{t.collectionsPick}</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {lists.collections.map((c) => (
                <Check
                  key={c.id}
                  label={text(c.name)}
                  checked={s.collectionIds.includes(c.id)}
                  onChange={(on) => put({ collectionIds: on ? [...s.collectionIds, c.id].slice(0, 8) : s.collectionIds.filter((x) => x !== c.id) })}
                />
              ))}
            </div>
          </fieldset>
        </>
      );
    case "bestsellers":
      return (
        <>
          {title}
          <NumberField label={t.howMany} value={s.limit} min={2} max={12} onChange={(v) => put({ limit: Math.min(12, Math.max(2, v ?? 6)) })} />
        </>
      );
    case "flavours":
      return (
        <>
          {title}
          <LocalizedField label={t.sectionIntro} value={s.intro} onChange={(v) => put({ intro: v })} multiline rows={2} maxLength={300} />
        </>
      );
    case "signature":
      return (
        <>
          {title}
          <LocalizedField label={t.body} value={s.body} onChange={(v) => put({ body: v })} multiline rows={3} maxLength={800} />
          {pick(t.product, lists.products, s.productId, "productId")}
        </>
      );
    case "story":
      return (
        <>
          {title}
          <LocalizedField label={t.sectionIntro} value={s.intro} onChange={(v) => put({ intro: v })} multiline rows={2} maxLength={300} />
          <VideoLink id={s.id} has={Boolean(s.videoMediaId || s.framesId)} />
          <fieldset className="m-0 grid gap-4 border-0 p-0">
            <legend className="field-label mb-1">{t.stages}</legend>
            {s.stages.map((st, i) => (
              <div key={i} className="grid gap-3 rounded p-3" style={{ background: "var(--a-sheet-alt)" }}>
                <strong className="small">{fmt(t.stage, { n: i + 1 })}</strong>
                <LocalizedField label={t.sectionTitle} value={st.title} onChange={(v) => put({ stages: s.stages.map((x, k) => (k === i ? { ...x, title: v } : x)) })} maxLength={80} />
                <LocalizedField label={t.body} value={st.text} onChange={(v) => put({ stages: s.stages.map((x, k) => (k === i ? { ...x, text: v } : x)) })} multiline rows={2} maxLength={300} />
              </div>
            ))}
          </fieldset>
        </>
      );
    case "seasonal":
    case "gifts":
      return (
        <>
          {title}
          <LocalizedField label={t.body} value={s.body} onChange={(v) => put({ body: v })} multiline rows={3} maxLength={s.type === "gifts" ? 400 : 500} />
          {pick(t.collection, lists.collections, s.collectionId, "collectionId")}
        </>
      );
    case "builder":
    case "newsletter":
      return (
        <>
          {title}
          <LocalizedField label={t.body} value={s.body} onChange={(v) => put({ body: v })} multiline rows={3} maxLength={s.type === "builder" ? 500 : 300} />
        </>
      );
    case "weddings":
    case "atelier":
      return (
        <>
          {title}
          <LocalizedField label={t.body} value={s.body} onChange={(v) => put({ body: v })} multiline rows={4} maxLength={s.type === "atelier" ? 1200 : 600} />
          <MediaIdField label={t.picture} value={s.mediaId} onChange={(v) => put({ mediaId: v })} />
        </>
      );
    case "reviews":
      return title;
    case "gallery":
      return (
        <>
          {title}
          <TextField label={t.handle} dir="ltr" value={s.handle} maxLength={60} onChange={(v) => put({ handle: v })} />
          <MediaIdsField label={t.pictures} value={s.mediaIds} onChange={(v) => put({ mediaIds: v })} max={12} />
        </>
      );
    case "cinema":
      return (
        <>
          {title}
          <LocalizedField label={t.body} value={s.body} onChange={(v) => put({ body: v })} multiline rows={2} maxLength={400} />
          <VideoLink id={s.id} has={Boolean(s.videoMediaId || s.framesId)} />
        </>
      );
  }
}
