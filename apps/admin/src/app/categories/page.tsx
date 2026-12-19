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
import { useT, useText } from "@/lib/locale";

interface Category {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText | null;
  imageId: string | null;
  image: Media | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  products: number;
  seo: { title?: LocalizedText; description?: LocalizedText } | null;
}
type Form = Omit<Category, "id" | "products" | "image"> & { image: Media | null };

export default function CategoriesPage() {
  const t = useT(catalog2);
  const p = useT(catalog);
  const c = useT(common);
  const text = useText();
  const all = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/admin/categories") });
  return (
    <ResourcePage<Category, Form>
      title={t.categories}
      intro={t.categoriesIntro}
      path="/admin/categories"
      queryKey="categories"
      editPerm="products.edit"
      deletePerm="products.delete"
      deleteText={t.deleteCategory}
      addLabel={t.addCategory}
      rowTitle={(r) => text(r.name)}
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
        { label: t.parent, cell: (r) => (r.parentId ? text(all.data?.find((x) => x.id === r.parentId)?.name ?? {}) : "—") },
        { label: t.productsN, cell: (r) => r.products, end: true },
        { label: c.words.status, cell: (r) => <Tag tone={r.isActive ? "ok" : undefined}>{r.isActive ? c.words.active : c.words.inactive}</Tag> },
      ]}
      blank={() => ({ slug: "", name: {}, description: null, imageId: null, image: null, parentId: null, sortOrder: (all.data?.length ?? 0) * 10, isActive: true, seo: {} })}
      toForm={(r) => ({ slug: r.slug, name: r.name, description: r.description, imageId: r.imageId, image: r.image, parentId: r.parentId, sortOrder: r.sortOrder, isActive: r.isActive, seo: r.seo ?? {} })}
      renderForm={(f, set, e, row) => (
        <>
          <LocalizedField label={c.words.name} value={f.name} onChange={(name) => set({ name })} required maxLength={80} error={e.name} />
          <TextField label={c.words.slug} value={f.slug} dir="ltr" onChange={(slug) => set({ slug })} hint={c.words.slugHint} error={e.slug} />
          <LocalizedField label={p.description} value={f.description} onChange={(description) => set({ description })} multiline rows={2} maxLength={600} />
          <ImageField label={t.picture} media={f.image} onChange={(m) => set({ image: m, imageId: m?.id ?? null })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={t.parent}
              value={f.parentId ?? ""}
              onChange={(v) => set({ parentId: v || null })}
              options={[{ value: "", label: t.noParent }, ...(all.data ?? []).filter((x) => x.id !== row?.id).map((x) => ({ value: x.id, label: text(x.name) }))]}
            />
            <NumberField label={c.words.sortOrder} value={f.sortOrder} onChange={(v) => set({ sortOrder: v ?? 0 })} />
          </div>
          <Check label={t.visible} checked={f.isActive} onChange={(isActive) => set({ isActive })} />
          <LocalizedField label={p.seoTitle} value={f.seo?.title} onChange={(title) => set({ seo: { ...f.seo, title } })} maxLength={70} />
          <LocalizedField label={p.seoDescription} value={f.seo?.description} onChange={(description) => set({ seo: { ...f.seo, description } })} multiline rows={2} maxLength={170} />
        </>
      )}
    />
  );
}
