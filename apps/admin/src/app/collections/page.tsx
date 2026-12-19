"use client";

import { useQuery } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { ImageField, Thumb, type Media } from "@/components/Media";
import { ResourcePage } from "@/components/Resource";
import { Check, LocalizedField, NumberField, SelectField, Tag, TextField } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { catalog2 } from "@/i18n/catalog2";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { dayEdge, dayOf } from "@/lib/format";
import { useT, useText } from "@/lib/locale";

interface Collection {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText | null;
  kind: string;
  imageId: string | null;
  image: Media | null;
  isActive: boolean;
  isFeatured: boolean;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  seo: { title?: LocalizedText; description?: LocalizedText } | null;
  productIds: string[];
}
type Form = Omit<Collection, "id" | "startsAt" | "endsAt"> & { startsAt: string; endsAt: string };

export default function CollectionsPage() {
  const t = useT(catalog2);
  const p = useT(catalog);
  const c = useT(common);
  const text = useText();
  const products = useQuery({ queryKey: ["products-pick"], queryFn: () => api<{ items: { id: string; name: LocalizedText; status: string }[] }>("/admin/products?pageSize=100"), staleTime: 60_000 });
  return (
    <ResourcePage<Collection, Form>
      title={t.collections}
      intro={t.collectionsIntro}
      path="/admin/collections"
      queryKey="collections"
      editPerm="products.edit"
      deletePerm="products.delete"
      deleteText={t.deleteCollection}
      addLabel={t.addCollection}
      rowTitle={(r) => text(r.name)}
      wide
      columns={[
        {
          label: c.words.name,
          cell: (r) => (
            <span className="inline-flex items-center gap-3">
              <Thumb media={r.image} size={36} />
              {text(r.name)}
            </span>
          ),
        },
        { label: t.kind, cell: (r) => t.kinds[r.kind] ?? r.kind },
        { label: t.productsN, cell: (r) => r.productIds.length, end: true },
        {
          label: c.words.status,
          cell: (r) => (
            <span className="flex flex-wrap gap-1">
              <Tag tone={r.isActive ? "ok" : undefined}>{r.isActive ? c.words.active : c.words.inactive}</Tag>
              {r.isFeatured ? <Tag tone="info">{t.featured}</Tag> : null}
            </span>
          ),
        },
      ]}
      blank={() => ({ slug: "", name: {}, description: null, kind: "STANDARD", imageId: null, image: null, isActive: true, isFeatured: false, startsAt: "", endsAt: "", sortOrder: 0, seo: {}, productIds: [] })}
      toForm={(r) => ({ ...r, startsAt: dayOf(r.startsAt), endsAt: dayOf(r.endsAt), seo: r.seo ?? {} })}
      toBody={(f) => ({ ...f, image: undefined, startsAt: f.startsAt ? dayEdge(f.startsAt, "start") : null, endsAt: f.endsAt ? dayEdge(f.endsAt, "end") : null })}
      renderForm={(f, set, e) => {
        const body = f as Form & { startsAt: string | null; endsAt: string | null };
        return (
          <>
            <LocalizedField label={c.words.name} value={f.name} onChange={(name) => set({ name })} required maxLength={80} error={e.name} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label={c.words.slug} value={f.slug} dir="ltr" onChange={(slug) => set({ slug })} hint={c.words.slugHint} error={e.slug} />
              <SelectField label={t.kind} value={f.kind} onChange={(kind) => set({ kind })} options={Object.entries(t.kinds).map(([value, label]) => ({ value, label }))} />
              <TextField label={t.starts} type="date" value={body.startsAt ?? ""} onChange={(v) => set({ startsAt: v })} />
              <TextField label={t.ends} type="date" value={body.endsAt ?? ""} onChange={(v) => set({ endsAt: v })} error={e.endsAt} />
              <NumberField label={c.words.sortOrder} value={f.sortOrder} onChange={(v) => set({ sortOrder: v ?? 0 })} />
            </div>
            <LocalizedField label={p.description} value={f.description} onChange={(description) => set({ description })} multiline rows={2} maxLength={800} />
            <ImageField label={t.picture} media={f.image} onChange={(m) => set({ image: m, imageId: m?.id ?? null })} />
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Check label={t.visible} checked={f.isActive} onChange={(isActive) => set({ isActive })} />
              <Check label={t.featured} checked={f.isFeatured} onChange={(isFeatured) => set({ isFeatured })} />
            </div>
            <fieldset className="m-0 border-0 p-0">
              <legend className="field-label mb-1">{t.inCollection}</legend>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {(products.data?.items ?? []).map((pr) => (
                  <Check
                    key={pr.id}
                    label={text(pr.name)}
                    checked={f.productIds.includes(pr.id)}
                    onChange={(on) => set({ productIds: on ? [...f.productIds, pr.id] : f.productIds.filter((x) => x !== pr.id) })}
                  />
                ))}
              </div>
            </fieldset>
          </>
        );
      }}
    />
  );
}
