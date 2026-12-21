"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ALLERGEN_NAMES,
  ALLERGENS,
  CARD_STYLES,
  COATING_KINDS,
  FLAVOURS,
  LAYER_KINDS,
  LAYER_NAMES,
  type AllergenKey,
  type CakeAnatomy,
  type LayerKind,
  type LocalizedText,
} from "@velours/shared";
import { MediaPicker, Thumb, type Media } from "@/components/Media";
import { Check, ErrorBox, useFieldErrors, Loading, LocalizedField, MoneyField, NumberField, PageHead, SelectField, Spinner, Tag, TextField, toast, useCan, useConfirm, useErrorText } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { date as dateLabel } from "@/lib/format";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";

type Variant = {
  id?: string;
  sku: string | null;
  name: LocalizedText;
  servings: number | null;
  diameterCm: number | null;
  priceMinor: number;
  compareAtMinor: number | null;
  stockQty: number | null;
  capacityUnits: number | null;
  isDefault: boolean;
  isActive: boolean;
};
type Option = { id?: string; name: LocalizedText; priceMinor: number; color: string | null; allergens: string[]; isActive: boolean };
type Group = { key: string; name: LocalizedText; kind: "SINGLE" | "MULTI"; required: boolean; options: Option[] };
type Form = {
  slug: string;
  type: string;
  status: string;
  name: LocalizedText;
  subtitle: LocalizedText | null;
  description: LocalizedText | null;
  story: LocalizedText | null;
  categoryId: string | null;
  basePriceMinor: number;
  compareAtMinor: number | null;
  flavours: string[];
  anatomy: CakeAnatomy | null;
  servingsText: LocalizedText | null;
  leadTimeHours: number;
  capacityUnits: number;
  stockMode: "MADE_TO_ORDER" | "STOCKED";
  stockQty: number | null;
  allowInscription: boolean;
  inscriptionMaxLength: number;
  allergens: string[];
  mayContain: string[];
  confirmAllergens: boolean;
  isFeatured: boolean;
  isSignature: boolean;
  cardStyle: string | null;
  sortOrder: number;
  seo: { title?: LocalizedText; description?: LocalizedText };
  modelMediaId: string | null;
  variants: Variant[];
  optionGroups: Group[];
  media: { mediaId: string; role: string }[];
  ingredients: { ingredientId: string; quantityPerUnit: number | null }[];
  collectionIds: string[];
  bundleItems: { productId: string; quantity: number }[];
};
// What the server sends for one product (only the parts the editor reads).
type Loaded = Omit<Form, "media" | "ingredients" | "collectionIds" | "bundleItems" | "confirmAllergens"> & {
  id: string;
  isDemo: boolean;
  allergensConfirmedAt: string | null;
  media: { mediaId: string; role: string; media: Media | null }[];
  ingredients: { ingredientId: string; quantityPerUnit: number | null }[];
  collections: { collectionId: string }[];
  bundleItems: { productId: string; quantity: number }[];
};

const EMPTY: Form = {
  slug: "",
  type: "STANDARD",
  status: "DRAFT",
  name: {},
  subtitle: null,
  description: null,
  story: null,
  categoryId: null,
  basePriceMinor: 0,
  compareAtMinor: null,
  flavours: [],
  anatomy: null,
  servingsText: null,
  leadTimeHours: 24,
  capacityUnits: 1,
  stockMode: "MADE_TO_ORDER",
  stockQty: null,
  allowInscription: false,
  inscriptionMaxLength: 30,
  allergens: [],
  mayContain: [],
  confirmAllergens: false,
  isFeatured: false,
  isSignature: false,
  cardStyle: null,
  sortOrder: 0,
  seo: {},
  modelMediaId: null,
  variants: [],
  optionGroups: [],
  media: [],
  ingredients: [],
  collectionIds: [],
  bundleItems: [],
};

const CARD_STYLE_NAMES: Record<string, LocalizedText> = {
  editorial: { en: "Editorial", ar: "تحريري", he: "עריכתי" },
  floating: { en: "Floating", ar: "عائم", he: "מרחף" },
  cinematic: { en: "Cinematic", ar: "سينمائي", he: "קולנועי" },
  fullbleed: { en: "Full picture", ar: "صورة كاملة", he: "תמונה מלאה" },
  minimal: { en: "Minimal", ar: "بسيط", he: "מינימלי" },
  ingredient: { en: "Ingredients", ar: "المكونات", he: "רכיבים" },
  horizontal: { en: "Horizontal", ar: "أفقي", he: "אופקי" },
  interactive: { en: "Interactive", ar: "تفاعلي", he: "אינטראקטיבי" },
  gift: { en: "Gift", ar: "هدية", he: "מתנה" },
  magazine: { en: "Magazine", ar: "مجلة", he: "מגזין" },
  glaze: { en: "Poured glaze", ar: "تغطية منسكبة", he: "ציפוי נשפך" },
};
const SHAPES = ["round", "square", "heart", "dome", "loaf", "ring", "tart", "piece"] as const;
const SHAPE_NAMES: Record<string, LocalizedText> = {
  round: { en: "Round", ar: "دائري", he: "עגול" },
  square: { en: "Square", ar: "مربع", he: "מרובע" },
  heart: { en: "Heart", ar: "قلب", he: "לב" },
  dome: { en: "Dome", ar: "قبة", he: "כיפה" },
  loaf: { en: "Loaf", ar: "مستطيل", he: "אינגליש קייק" },
  ring: { en: "Ring", ar: "حلقة", he: "טבעת" },
  tart: { en: "Tart", ar: "تارت", he: "טארט" },
  piece: { en: "Single piece", ar: "قطعة", he: "יחידה" },
};

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 100);
}

export default function ProductEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const q = useQuery({ queryKey: ["product", id], queryFn: () => api<Loaded>(`/admin/products/${id}`), enabled: !isNew });
  const t = useT(catalog);
  return (
    <>
      <p className="m-0 mb-2 small">
        <Link href="/products" className="link">
          {t.back}
        </Link>
      </p>
      {isNew ? <Editor key="new" /> : q.isLoading ? <Loading h={600} /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : q.data ? <Editor key={q.data.id} loaded={q.data} /> : null}
    </>
  );
}

function fromLoaded(p: Loaded): { form: Form; media: Record<string, Media> } {
  const media: Record<string, Media> = {};
  for (const m of p.media) if (m.media) media[m.mediaId] = m.media;
  return {
    media,
    form: {
      ...EMPTY,
      ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (p as unknown as Record<string, unknown>)[k] ?? (EMPTY as Record<string, unknown>)[k]])),
      confirmAllergens: false,
      seo: p.seo ?? {},
      variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, name: v.name, servings: v.servings, diameterCm: v.diameterCm, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor, stockQty: v.stockQty, capacityUnits: v.capacityUnits, isDefault: v.isDefault, isActive: v.isActive })),
      optionGroups: p.optionGroups.map((g) => ({
        key: g.key,
        name: g.name,
        kind: g.kind,
        required: g.required,
        options: g.options.map((o) => ({ id: o.id, name: o.name, priceMinor: o.priceMinor, color: o.color, allergens: o.allergens, isActive: o.isActive })),
      })),
      media: p.media.map((m) => ({ mediaId: m.mediaId, role: m.role })),
      ingredients: p.ingredients.map((i) => ({ ingredientId: i.ingredientId, quantityPerUnit: i.quantityPerUnit })),
      collectionIds: p.collections.map((c) => c.collectionId),
      bundleItems: p.bundleItems.map((b) => ({ productId: b.productId, quantity: b.quantity })),
    } as Form,
  };
}

function Section({ id, title, children, hint }: { id: string; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="sheet sheet-pad grid gap-4" style={{ scrollMarginTop: "1rem" }}>
      <div>
        <h2 className="m-0">{title}</h2>
        {hint ? <p className="hint m-0 mt-1">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Editor({ loaded }: { loaded?: Loaded }) {
  const t = useT(catalog);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const join = useJoin();
  const can = useCan();
  const router = useRouter();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const initial = useMemo(() => (loaded ? fromLoaded(loaded) : { form: EMPTY, media: {} }), [loaded]);
  const [f, setF] = useState<Form>(initial.form);
  const [mediaById, setMediaById] = useState<Record<string, Media>>(initial.media);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState(false);
  const [slugTouched, setSlugTouched] = useState(Boolean(loaded));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    // A field's error goes away once it is edited.
    setErrors((e) => (Object.keys(e).some((x) => x === k || x.startsWith(`${String(k)}.`)) ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k && !x.startsWith(`${String(k)}.`))) : e));
  };
  const toFieldErrors = useFieldErrors();
  const editable = can("products.edit");

  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api<{ id: string; name: LocalizedText }[]>("/admin/categories"), staleTime: 60_000 });
  const cols = useQuery({ queryKey: ["collections"], queryFn: () => api<{ id: string; name: LocalizedText }[]>("/admin/collections"), staleTime: 60_000 });
  const ings = useQuery({ queryKey: ["ingredients"], queryFn: () => api<{ id: string; name: LocalizedText; unit: string; allergens: string[] }[]>("/admin/ingredients"), staleTime: 60_000 });
  const others = useQuery({
    queryKey: ["products-pick"],
    queryFn: () => api<{ items: { id: string; name: LocalizedText; type: string }[] }>("/admin/products?pageSize=100"),
    enabled: f.type === "BUNDLE" || f.type === "GIFT_BOX",
    staleTime: 60_000,
  });

  // A new product's web address follows its English name until someone edits it.
  useEffect(() => {
    if (!slugTouched) set("slug", slugify(f.name.en ?? ""));
  }, [f.name.en, slugTouched]);

  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, variants: f.variants.map((v, i) => ({ ...v, isDefault: v.isDefault || (i === 0 && !f.variants.some((x) => x.isDefault)) })) };
      return loaded ? api<{ id: string }>(`/admin/products/${loaded.id}`, { method: "PUT", body }) : api<{ id: string }>("/admin/products", { method: "POST", body });
    },
    onSuccess: (r) => {
      setErrors({});
      toast(loaded ? t.saved : t.created);
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["product", r.id] });
      if (!loaded) router.replace(`/products/${r.id}`);
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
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
    onError: (e) => toast(err(e), true),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const E = (path: string) => errors[path];
  // "variants.1.priceMinor" reads as "Sizes 2".
  const where = (path: string) => {
    const [top, n] = path.split(".");
    const names: Record<string, string> = {
      name: t.name,
      subtitle: t.subtitle,
      slug: c.words.slug,
      basePriceMinor: t.basePrice,
      compareAtMinor: t.compareAt,
      variants: t.variants,
      optionGroups: t.optionGroups,
      media: t.sections.pictures,
      ingredients: t.ingredients,
      allergens: t.contains,
      mayContain: t.mayContain,
      anatomy: t.sections.layers,
      bundleItems: t.bundleItems,
      seo: t.sections.seo,
      description: t.description,
      story: t.story,
    };
    const label = names[top ?? ""] ?? top ?? path;
    return n && /^\d+$/.test(n) ? `${label} ${Number(n) + 1}` : label;
  };
  const anyError = Object.keys(errors).length > 0;

  // Allergens implied by the recipe's ingredients and the answers' own lists, missing from "contains".
  const implied = useMemo(() => {
    const s = new Set<string>();
    for (const i of f.ingredients) ings.data?.find((x) => x.id === i.ingredientId)?.allergens.forEach((a) => s.add(a));
    return [...s].filter((a) => !f.allergens.includes(a));
  }, [f.ingredients, f.allergens, ings.data]);

  const sections: [string, string][] = [
    ["basics", t.sections.basics],
    ["pictures", t.sections.pictures],
    ["prices", t.sections.prices],
    ["options", t.sections.options],
    ["kitchen", t.sections.kitchen],
    ["allergens", t.sections.allergens],
    ["text", t.sections.text],
    ["layers", t.sections.layers],
    ...(f.type === "BUNDLE" || f.type === "GIFT_BOX" ? ([["bundle", t.sections.bundle]] as [string, string][]) : []),
    ["seo", t.sections.seo],
  ];

  return (
    <form onSubmit={submit}>
      <PageHead
        title={text(f.name) || t.newProduct}
        intro={
          loaded ? (
            <span className="flex flex-wrap items-center gap-2">
              <Tag tone={f.status === "ACTIVE" ? "ok" : f.status === "ARCHIVED" ? undefined : "warn"}>{t.status[f.status]}</Tag>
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
          editable ? (
            <>
              {loaded ? (
                <button type="button" className="btn" disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>
                  {t.duplicate}
                </button>
              ) : null}
              <button type="submit" className="btn btn-primary" disabled={save.isPending}>
                {save.isPending ? <Spinner /> : null}
                {save.isPending ? c.actions.saving : c.actions.save}
              </button>
            </>
          ) : null
        }
      />
      {loaded?.isDemo ? <p className="notice notice-info mb-4">{t.exampleHint}</p> : null}
      {anyError ? (
        <div className="notice notice-bad mb-4" role="alert">
          <p className="m-0 font-medium">{c.errors.invalid}</p>
          <ul className="small m-0 mt-1 ps-5">
            {Object.entries(errors)
              .slice(0, 8)
              .map(([k, v]) => (
                <li key={k}>
                  {where(k)}: {v}
                </li>
              ))}
          </ul>
        </div>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[11rem_minmax(0,1fr)]">
        <nav className="sticky top-4 hidden xl:grid" style={{ gap: "0.15rem" }} aria-label={t.product}>
          {sections.map(([k, label]) => (
            <a key={k} href={`#${k}`} className="small rounded px-2 py-1 no-underline hover:bg-[var(--a-sheet)]">
              {label}
            </a>
          ))}
        </nav>
        <fieldset disabled={!editable} className="m-0 grid min-w-0 gap-5 border-0 p-0">
          <Section id="basics" title={t.sections.basics}>
            <LocalizedField label={t.name} value={f.name} onChange={(v) => set("name", v)} required maxLength={120} error={E("name")} />
            <LocalizedField label={t.subtitle} value={f.subtitle} onChange={(v) => set("subtitle", v)} maxLength={200} />
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                label={c.words.slug}
                value={f.slug}
                dir="ltr"
                maxLength={100}
                hint={c.words.slugHint}
                error={E("slug")}
                onChange={(v) => {
                  setSlugTouched(true);
                  set("slug", v);
                }}
              />
              <SelectField label={c.words.status} value={f.status} onChange={(v) => set("status", v)} options={Object.entries(t.status).map(([value, label]) => ({ value, label }))} />
              <SelectField label={t.anyType} value={f.type} onChange={(v) => set("type", v)} options={Object.entries(t.type).map(([value, label]) => ({ value, label }))} />
              <SelectField
                label={t.category}
                value={f.categoryId ?? ""}
                onChange={(v) => set("categoryId", v || null)}
                options={[{ value: "", label: "—" }, ...(cats.data ?? []).map((x) => ({ value: x.id, label: text(x.name) }))]}
              />
              <SelectField
                label={t.cardStyle}
                value={f.cardStyle ?? ""}
                onChange={(v) => set("cardStyle", v || null)}
                options={[{ value: "", label: t.cardStyleTheme }, ...CARD_STYLES.map((s) => ({ value: s, label: text(CARD_STYLE_NAMES[s]!) }))]}
              />
              <NumberField label={c.words.sortOrder} value={f.sortOrder} onChange={(v) => set("sortOrder", v ?? 0)} />
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Check label={t.featured} checked={f.isFeatured} onChange={(v) => set("isFeatured", v)} />
              <Check label={t.signature} checked={f.isSignature} onChange={(v) => set("isSignature", v)} />
            </div>
            {cols.data?.length ? (
              <fieldset className="m-0 border-0 p-0">
                <legend className="field-label mb-1">{t.collections}</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                  {cols.data.map((col) => (
                    <Check
                      key={col.id}
                      label={text(col.name)}
                      checked={f.collectionIds.includes(col.id)}
                      onChange={(v) => set("collectionIds", v ? [...f.collectionIds, col.id] : f.collectionIds.filter((x) => x !== col.id))}
                    />
                  ))}
                </div>
              </fieldset>
            ) : null}
            <fieldset className="m-0 border-0 p-0">
              <legend className="field-label mb-1">{t.flavours}</legend>
              <div className="flex flex-wrap gap-1.5">
                {FLAVOURS.map((fl) => {
                  const on = f.flavours.includes(fl.key);
                  return (
                    <button
                      key={fl.key}
                      type="button"
                      aria-pressed={on}
                      className={`btn btn-small ${on ? "btn-primary" : ""}`}
                      disabled={!on && f.flavours.length >= 6}
                      onClick={() => set("flavours", on ? f.flavours.filter((x) => x !== fl.key) : [...f.flavours, fl.key])}
                    >
                      <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 999, background: fl.palette.base, border: "1px solid rgb(0 0 0 / 0.15)" }} />
                      {text(fl.name)}
                    </button>
                  );
                })}
              </div>
              <p className="hint mt-1">{t.flavoursHint}</p>
            </fieldset>
          </Section>

          <Section id="pictures" title={t.sections.pictures}>
            {f.media.length ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {f.media.map((m, i) => (
                  <li key={m.mediaId} className="flex flex-wrap items-center gap-3">
                    <Thumb media={mediaById[m.mediaId]} size={64} />
                    <select className="select" style={{ width: "auto" }} value={m.role} aria-label={t.sections.pictures} onChange={(e) => set("media", f.media.map((x, k) => (k === i ? { ...x, role: e.target.value } : x)))}>
                      {Object.entries(t.role).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <MoveButtons list={f.media} index={i} onChange={(l) => set("media", l)} />
                    <button type="button" className="btn btn-small btn-ghost" onClick={() => set("media", f.media.filter((_, k) => k !== i))}>
                      {c.actions.remove}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted m-0">{t.noPictures}</p>
            )}
            <div>
              <button type="button" className="btn" onClick={() => setPicking(true)}>
                {t.addPicture}
              </button>
            </div>
            {picking ? (
              <MediaPicker
                picked={f.media.map((m) => m.mediaId)}
                onClose={() => setPicking(false)}
                onPick={(m) => {
                  setMediaById((x) => ({ ...x, [m.id]: m }));
                  setF((p) => (p.media.some((x) => x.mediaId === m.id) ? p : { ...p, media: [...p.media, { mediaId: m.id, role: p.media.length ? "GALLERY" : "HERO" }] }));
                }}
              />
            ) : null}
          </Section>

          <Section id="prices" title={t.sections.prices}>
            <div className="grid gap-4 md:grid-cols-2">
              <MoneyField label={t.basePrice} value={f.basePriceMinor} onChange={(v) => set("basePriceMinor", v ?? 0)} hint={t.basePriceHint} error={E("basePriceMinor")} />
              <MoneyField label={t.compareAt} value={f.compareAtMinor} nullable onChange={(v) => set("compareAtMinor", v)} />
            </div>
            <div>
              <p className="field-label m-0">{t.variants}</p>
              <p className="hint m-0">{t.variantsHint}</p>
            </div>
            {f.variants.map((v, i) => {
              const upd = (patch: Partial<Variant>) => set("variants", f.variants.map((x, k) => (k === i ? { ...x, ...patch } : patch.isDefault ? { ...x, isDefault: false } : x)));
              return (
                <div key={v.id ?? `new-${i}`} className="grid gap-3 rounded p-3" style={{ border: "1px solid var(--a-line)" }}>
                  <LocalizedField label={t.variantName} value={v.name} onChange={(name) => upd({ name })} required maxLength={80} error={E(`variants.${i}.name`)} />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <MoneyField label={c.words.price} value={v.priceMinor} onChange={(x) => upd({ priceMinor: x ?? 0 })} error={E(`variants.${i}.priceMinor`)} />
                    <MoneyField label={t.compareAt} value={v.compareAtMinor} nullable onChange={(x) => upd({ compareAtMinor: x })} />
                    <NumberField label={t.servings} value={v.servings} nullable min={1} onChange={(x) => upd({ servings: x })} />
                    <NumberField label={t.diameter} value={v.diameterCm} nullable min={1} onChange={(x) => upd({ diameterCm: x })} />
                    <NumberField label={t.units} value={v.capacityUnits} nullable min={0} onChange={(x) => upd({ capacityUnits: x })} hint={t.unitsHint} />
                    <TextField label={t.sku} value={v.sku} dir="ltr" maxLength={60} onChange={(x) => upd({ sku: x || null })} />
                    {f.stockMode === "STOCKED" ? <NumberField label={t.stockQty} value={v.stockQty} nullable min={0} onChange={(x) => upd({ stockQty: x })} /> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <Check label={t.isDefault} checked={v.isDefault} onChange={(x) => upd({ isDefault: x })} />
                    <Check label={t.activeShort} checked={v.isActive} onChange={(x) => upd({ isActive: x })} />
                    <span className="flex-1" />
                    <MoveButtons list={f.variants} index={i} onChange={(l) => set("variants", l)} />
                    <button type="button" className="btn btn-small btn-ghost" onClick={() => set("variants", f.variants.filter((_, k) => k !== i))}>
                      {c.actions.remove}
                    </button>
                  </div>
                </div>
              );
            })}
            <div>
              <button
                type="button"
                className="btn btn-small"
                onClick={() =>
                  set("variants", [
                    ...f.variants,
                    { sku: null, name: {}, servings: null, diameterCm: null, priceMinor: f.basePriceMinor, compareAtMinor: null, stockQty: null, capacityUnits: null, isDefault: f.variants.length === 0, isActive: true },
                  ])
                }
              >
                {t.addVariant}
              </button>
            </div>
          </Section>

          <Section id="options" title={t.sections.options} hint={t.optionGroupsHint}>
            {f.optionGroups.map((g, gi) => {
              const updG = (patch: Partial<Group>) => set("optionGroups", f.optionGroups.map((x, k) => (k === gi ? { ...x, ...patch } : x)));
              return (
                <div key={gi} className="grid gap-3 rounded p-3" style={{ border: "1px solid var(--a-line)" }}>
                  <LocalizedField label={t.name} value={g.name} onChange={(name) => updG({ name })} required maxLength={80} error={E(`optionGroups.${gi}.name`)} />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <TextField label={t.groupKey} value={g.key} dir="ltr" maxLength={40} hint={t.groupKeyHint} error={E(`optionGroups.${gi}.key`)} onChange={(key) => updG({ key: key.toLowerCase() })} />
                    <SelectField
                      label={t.optionGroups}
                      value={g.kind}
                      onChange={(kind) => updG({ kind })}
                      options={[
                        { value: "SINGLE", label: t.single },
                        { value: "MULTI", label: t.multi },
                      ]}
                    />
                    <div className="field self-end pb-2">
                      <Check label={t.requiredQ} checked={g.required} onChange={(required) => updG({ required })} />
                    </div>
                  </div>
                  <ul className="m-0 grid list-none gap-2 p-0">
                    {g.options.map((o, oi) => {
                      const updO = (patch: Partial<Option>) => updG({ options: g.options.map((x, k) => (k === oi ? { ...x, ...patch } : x)) });
                      return (
                        <li key={o.id ?? `n${oi}`} className="grid gap-2 rounded p-2.5" style={{ background: "var(--a-sheet-alt)" }}>
                          <LocalizedField label={fmt(t.answer, { n: oi + 1 })} value={o.name} onChange={(name) => updO({ name })} required maxLength={80} error={E(`optionGroups.${gi}.options.${oi}.name`)} />
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                            <MoneyField label={t.optionPrice} value={o.priceMinor} onChange={(x) => updO({ priceMinor: x ?? 0 })} />
                            <div className="field">
                              <label>{t.optionColor}</label>
                              <input type="color" className="input" style={{ padding: 2 }} value={o.color ?? "#ffffff"} onChange={(e) => updO({ color: e.target.value })} />
                            </div>
                          </div>
                          <AllergenPicker label={t.contains} value={o.allergens} onChange={(allergens) => updO({ allergens })} compact />
                          <div className="flex flex-wrap items-center gap-3">
                            <Check label={t.activeShort} checked={o.isActive} onChange={(isActive) => updO({ isActive })} />
                            <span className="flex-1" />
                            <MoveButtons list={g.options} index={oi} onChange={(options) => updG({ options })} />
                            <button type="button" className="btn btn-small btn-ghost" disabled={g.options.length <= 1} onClick={() => updG({ options: g.options.filter((_, k) => k !== oi) })}>
                              {c.actions.remove}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex flex-wrap justify-between gap-2">
                    <button type="button" className="btn btn-small" onClick={() => updG({ options: [...g.options, { name: {}, priceMinor: 0, color: null, allergens: [], isActive: true }] })}>
                      {t.addOption}
                    </button>
                    <button type="button" className="btn btn-small btn-ghost" onClick={() => set("optionGroups", f.optionGroups.filter((_, k) => k !== gi))}>
                      {c.actions.remove}
                    </button>
                  </div>
                </div>
              );
            })}
            <div>
              <button
                type="button"
                className="btn btn-small"
                onClick={() =>
                  set("optionGroups", [...f.optionGroups, { key: `choice-${f.optionGroups.length + 1}`, name: {}, kind: "SINGLE", required: true, options: [{ name: {}, priceMinor: 0, color: null, allergens: [], isActive: true }] }])
                }
              >
                {t.addGroup}
              </button>
            </div>
          </Section>

          <Section id="kitchen" title={t.sections.kitchen}>
            <div className="grid gap-4 md:grid-cols-3">
              <NumberField label={t.leadTime} value={f.leadTimeHours} min={0} onChange={(v) => set("leadTimeHours", v ?? 0)} hint={t.leadTimeHint} />
              <NumberField label={t.capacity} value={f.capacityUnits} min={0} onChange={(v) => set("capacityUnits", v ?? 0)} hint={t.unitsHint} />
              <SelectField
                label={t.stockMode}
                value={f.stockMode}
                onChange={(v) => set("stockMode", v)}
                options={[
                  { value: "MADE_TO_ORDER", label: t.madeToOrder },
                  { value: "STOCKED", label: t.stocked },
                ]}
              />
              {f.stockMode === "STOCKED" && !f.variants.length ? <NumberField label={t.stockQty} value={f.stockQty} nullable min={0} onChange={(v) => set("stockQty", v)} /> : null}
            </div>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <Check label={t.inscription} checked={f.allowInscription} onChange={(v) => set("allowInscription", v)} />
              {f.allowInscription ? <NumberField label={t.inscriptionMax} value={f.inscriptionMaxLength} min={1} max={80} onChange={(v) => set("inscriptionMaxLength", v ?? 30)} className="w-40" /> : null}
            </div>
            <div>
              <p className="field-label m-0">{t.ingredients}</p>
              <p className="hint m-0">{t.ingredientsHint}</p>
            </div>
            {f.ingredients.map((ing, i) => {
              const info = ings.data?.find((x) => x.id === ing.ingredientId);
              return (
                <div key={i} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
                  <SelectField
                    label={t.ingredient}
                    value={ing.ingredientId}
                    onChange={(v) => set("ingredients", f.ingredients.map((x, k) => (k === i ? { ...x, ingredientId: v } : x)))}
                    options={(ings.data ?? []).map((x) => ({ value: x.id, label: text(x.name) }))}
                  />
                  <NumberField
                    label={`${t.perItem}${info ? ` (${info.unit})` : ""}`}
                    value={ing.quantityPerUnit}
                    nullable
                    min={0}
                    step={0.1}
                    onChange={(v) => set("ingredients", f.ingredients.map((x, k) => (k === i ? { ...x, quantityPerUnit: v } : x)))}
                  />
                  <button type="button" className="btn btn-ghost" onClick={() => set("ingredients", f.ingredients.filter((_, k) => k !== i))}>
                    {c.actions.remove}
                  </button>
                </div>
              );
            })}
            <div>
              <button
                type="button"
                className="btn btn-small"
                disabled={!ings.data?.length}
                onClick={() => {
                  const next = ings.data?.find((x) => !f.ingredients.some((i) => i.ingredientId === x.id));
                  if (next) set("ingredients", [...f.ingredients, { ingredientId: next.id, quantityPerUnit: null }]);
                }}
              >
                {t.addIngredient}
              </button>
            </div>
          </Section>

          <Section id="allergens" title={t.sections.allergens}>
            {loaded?.allergensConfirmedAt ? (
              <p className="notice notice-info m-0">{fmt(t.allergenConfirmed, { date: dateLabel(loaded.allergensConfirmedAt, locale) })}</p>
            ) : (
              <p className="notice m-0">{t.allergenNotConfirmed}</p>
            )}
            <AllergenPicker label={t.contains} value={f.allergens} onChange={(v) => set("allergens", v)} />
            {implied.length ? (
              <p className="small m-0 flex flex-wrap items-center gap-2">
                <span className="muted">{fmt(t.implied, { list: join(...implied.map((a) => text(ALLERGEN_NAMES[a as AllergenKey]))) })}</span>
                <button type="button" className="btn btn-small" onClick={() => set("allergens", [...f.allergens, ...implied])}>
                  {c.actions.add}
                </button>
              </p>
            ) : null}
            <AllergenPicker label={t.mayContain} value={f.mayContain} onChange={(v) => set("mayContain", v)} />
            <Check label={t.confirmAllergens} hint={t.confirmAllergensHint} checked={f.confirmAllergens} onChange={(v) => set("confirmAllergens", v)} />
          </Section>

          <Section id="text" title={t.sections.text}>
            <LocalizedField label={t.description} value={f.description} onChange={(v) => set("description", v)} multiline rows={4} maxLength={5000} />
            <LocalizedField label={t.story} value={f.story} onChange={(v) => set("story", v)} multiline rows={3} maxLength={5000} />
            <LocalizedField label={t.servingsText} value={f.servingsText} onChange={(v) => set("servingsText", v)} maxLength={80} />
          </Section>

          <Section id="layers" title={t.sections.layers} hint={t.layersHint}>
            <Layers value={f.anatomy} onChange={(v) => set("anatomy", v)} />
          </Section>

          {f.type === "BUNDLE" || f.type === "GIFT_BOX" ? (
            <Section id="bundle" title={t.sections.bundle}>
              {f.bundleItems.map((b, i) => (
                <div key={i} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto]">
                  <SelectField
                    label={t.product}
                    value={b.productId}
                    onChange={(v) => set("bundleItems", f.bundleItems.map((x, k) => (k === i ? { ...x, productId: v } : x)))}
                    options={(others.data?.items ?? []).filter((p) => p.id !== loaded?.id).map((p) => ({ value: p.id, label: text(p.name) }))}
                  />
                  <NumberField label={t.qty} value={b.quantity} min={1} max={50} onChange={(v) => set("bundleItems", f.bundleItems.map((x, k) => (k === i ? { ...x, quantity: v ?? 1 } : x)))} />
                  <button type="button" className="btn btn-ghost" onClick={() => set("bundleItems", f.bundleItems.filter((_, k) => k !== i))}>
                    {c.actions.remove}
                  </button>
                </div>
              ))}
              <div>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!others.data?.items.length}
                  onClick={() => {
                    const first = others.data?.items.find((p) => p.id !== loaded?.id && !f.bundleItems.some((b) => b.productId === p.id));
                    if (first) set("bundleItems", [...f.bundleItems, { productId: first.id, quantity: 1 }]);
                  }}
                >
                  {t.addBundleItem}
                </button>
              </div>
            </Section>
          ) : null}

          <Section id="seo" title={t.sections.seo}>
            <LocalizedField label={t.seoTitle} value={f.seo.title} onChange={(v) => set("seo", { ...f.seo, title: v })} maxLength={70} />
            <LocalizedField label={t.seoDescription} value={f.seo.description} onChange={(v) => set("seo", { ...f.seo, description: v })} multiline rows={2} maxLength={170} />
          </Section>

          {loaded && can("products.delete") ? (
            <section className="sheet sheet-pad flex flex-wrap items-center justify-between gap-3">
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
          {editable ? (
            <div className="flex justify-end">
              <button type="submit" className="btn btn-primary" disabled={save.isPending}>
                {save.isPending ? <Spinner /> : null}
                {save.isPending ? c.actions.saving : c.actions.save}
              </button>
            </div>
          ) : null}
        </fieldset>
      </div>
      {confirm.node}
    </form>
  );
}

function MoveButtons<T>({ list, index, onChange }: { list: T[]; index: number; onChange: (l: T[]) => void }) {
  const c = useT(common);
  const move = (to: number) => {
    const next = [...list];
    const [x] = next.splice(index, 1);
    next.splice(to, 0, x!);
    onChange(next);
  };
  return (
    <span className="inline-flex gap-1">
      <button type="button" className="btn btn-small btn-ghost" disabled={index === 0} onClick={() => move(index - 1)} aria-label={c.actions.moveUp} title={c.actions.moveUp}>
        ↑
      </button>
      <button type="button" className="btn btn-small btn-ghost" disabled={index === list.length - 1} onClick={() => move(index + 1)} aria-label={c.actions.moveDown} title={c.actions.moveDown}>
        ↓
      </button>
    </span>
  );
}

function AllergenPicker({ label, value, onChange, compact }: { label: string; value: string[]; onChange: (v: string[]) => void; compact?: boolean }) {
  const text = useText();
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className={compact ? "tiny muted mb-1" : "field-label mb-1"}>{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {ALLERGENS.map((a) => (
          <Check key={a} label={<span className={compact ? "small" : undefined}>{text(ALLERGEN_NAMES[a])}</span>} checked={value.includes(a)} onChange={(on) => onChange(on ? [...value, a] : value.filter((x) => x !== a))} />
        ))}
      </div>
    </fieldset>
  );
}

function Layers({ value, onChange }: { value: CakeAnatomy | null; onChange: (v: CakeAnatomy | null) => void }) {
  const t = useT(catalog);
  const c = useT(common);
  const text = useText();
  const a: CakeAnatomy = value ?? { shape: "round", layers: [], toppings: [] };
  const inside = LAYER_KINDS.filter((k) => !COATING_KINDS.includes(k));
  const upd = (patch: Partial<CakeAnatomy>) => onChange({ ...a, ...patch });
  const total = a.layers.reduce((s, l) => s + l.mm, 0) || 1;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_9rem]">
      <div className="grid gap-3">
        <SelectField label={t.shape} value={a.shape} onChange={(shape) => upd({ shape })} options={SHAPES.map((s) => ({ value: s, label: text(SHAPE_NAMES[s]!) }))} />
        <p className="field-label m-0">{t.layers}</p>
        {a.layers.map((l, i) => (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_5rem_auto]">
            <SelectField
              label={t.layerKind}
              value={l.kind}
              onChange={(kind) => upd({ layers: a.layers.map((x, k) => (k === i ? { ...x, kind: kind as LayerKind } : x)) })}
              options={inside.map((k) => ({ value: k, label: text(LAYER_NAMES[k]) }))}
            />
            <NumberField label={t.layerMm} value={l.mm} min={1} max={120} onChange={(mm) => upd({ layers: a.layers.map((x, k) => (k === i ? { ...x, mm: mm ?? 1 } : x)) })} />
            <div className="field">
              <label>{t.optionColor}</label>
              <input type="color" className="input" style={{ padding: 2 }} value={l.color} onChange={(e) => upd({ layers: a.layers.map((x, k) => (k === i ? { ...x, color: e.target.value } : x)) })} />
            </div>
            <span className="inline-flex">
              <MoveButtons list={a.layers} index={i} onChange={(layers) => upd({ layers })} />
              <button type="button" className="btn btn-small btn-ghost" onClick={() => upd({ layers: a.layers.filter((_, k) => k !== i) })}>
                {c.actions.remove}
              </button>
            </span>
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-small" disabled={a.layers.length >= 14} onClick={() => upd({ layers: [...a.layers, { kind: "sponge", color: "#c8a27a", mm: 15 }] })}>
            {t.addLayer}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_5rem]">
          <SelectField
            label={t.coating}
            value={a.coating?.kind ?? ""}
            onChange={(kind) => upd({ coating: kind ? { kind: kind as LayerKind, color: a.coating?.color ?? "#3a2016", mm: a.coating?.mm ?? 3 } : undefined })}
            options={[{ value: "", label: t.noCoating }, ...COATING_KINDS.map((k) => ({ value: k, label: text(LAYER_NAMES[k]) }))]}
          />
          {a.coating ? (
            <>
              <NumberField label={t.layerMm} value={a.coating.mm} min={1} max={20} onChange={(mm) => upd({ coating: { ...a.coating!, mm: mm ?? 1 } })} />
              <div className="field">
                <label>{t.optionColor}</label>
                <input type="color" className="input" style={{ padding: 2 }} value={a.coating.color} onChange={(e) => upd({ coating: { ...a.coating!, color: e.target.value } })} />
              </div>
            </>
          ) : null}
        </div>
        <TextField
          label={t.toppings}
          value={a.toppings.join(", ")}
          onChange={(v) =>
            upd({
              toppings: v
                .split(/[,،]/)
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 12),
            })
          }
        />
      </div>
      {/* Side view of the stack, bottom layer at the bottom. */}
      <div className="hidden md:block" aria-hidden="true">
        <div className="sticky top-4 grid overflow-hidden rounded" style={{ height: 220, gridTemplateRows: "1fr", border: `${a.coating ? Math.min(8, a.coating.mm) : 1}px solid ${a.coating?.color ?? "var(--a-line)"}` }}>
          <div className="flex flex-col-reverse">
            {a.layers.map((l, i) => (
              <div key={i} style={{ height: `${(l.mm / total) * 100}%`, background: l.color }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
