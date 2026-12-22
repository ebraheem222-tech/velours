"use client";

import { Check } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { money } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";
import { priceFrom } from "@/lib/product-form";
import type { Kind } from "@/lib/product-kinds";
import { CakeInside, Slice } from "./CakeInside";
import { Choices } from "./Choices";
import { GiftContents } from "./GiftContents";
import { Card, Fold, OneText } from "./parts";
import { Photos } from "./Photos";
import { Allergens, Ordering, Served } from "./Rules";
import { Sizes } from "./Sizes";
import { Where } from "./Where";
import type { ProductForm } from "./useProductForm";

/** Photos, a name and a price first; then only what a cake, an appetizer or a gift needs. */
export function EasyEditor({ form, kind, editable, onDetails }: { form: ProductForm; kind: Kind; editable: boolean; onDetails: () => void }) {
  const t = useT(productsT);
  const { f, set, E } = form;
  return (
    <div className="pf-page">
      {/* While it is being saved nothing can be typed that would not be saved. */}
      <fieldset disabled={!editable || form.busy === "saving"} className="pf-form">
        <Photos form={form} kind={kind} editable={editable} />
        <Card title={t.name}>
          <OneText label={t.name} hideLabel value={f.name} onChange={(v) => set("name", v)} placeholder={t.nameHint[kind]} maxLength={120} error={E("name")} hint={t.oneLanguage} />
          <OneText label={t.subtitle} value={f.subtitle} onChange={(v) => set("subtitle", v)} placeholder={t.subtitleHint[kind]} maxLength={200} optional />
        </Card>
        {kind === "gift" ? <GiftContents form={form} /> : null}
        <Sizes form={form} kind={kind} />
        <Where form={form} kind={kind} />
        {kind === "cake" ? <CakeInside form={form} onDetails={onDetails} /> : null}
        {kind === "appetizer" ? <Served form={form} /> : null}
        <Ordering form={form} kind={kind} />
        <Choices form={form} kind={kind} />
        <Allergens form={form} />
        <Fold title={t.extras} open={Boolean(f.description || f.isFeatured)} bad={Boolean(E("description"))}>
          <OneText label={t.description} value={f.description} onChange={(v) => set("description", v)} multiline maxLength={5000} />
          <Check label={t.featured} checked={f.isFeatured} onChange={(v) => set("isFeatured", v)} />
        </Fold>
      </fieldset>
      <Preview form={form} kind={kind} />
    </div>
  );
}

/** The product's card, filling up as the form does. */
function Preview({ form, kind }: { form: ProductForm; kind: Kind }) {
  const t = useT(productsT);
  const text = useText();
  const locale = useLocale();
  const { f, photos, mediaById } = form;
  const pictures = f.media.filter((m) => mediaById[m.mediaId]?.kind !== "VIDEO");
  const first = pictures.find((m) => m.role === "HERO") ?? pictures[0];
  const url = first ? photos.url(first.mediaId) : undefined;
  const { minor, more } = priceFrom(f);
  const name = text(f.name);
  return (
    <aside className="pf-preview" aria-label={t.preview}>
      <p className="small muted m-0">{t.preview}</p>
      <div className="pf-preview-card">
        <div className="pf-preview-pic">{url ? <img src={url} alt="" /> : kind === "cake" && f.anatomy ? <Slice anatomy={f.anatomy} size={190} /> : <span className="muted">{t.noPhotoYet}</span>}</div>
        <div className="pf-preview-text">
          <b data-empty={name ? undefined : true}>{name || t.previewName}</b>
          {text(f.subtitle) ? <span className="small muted">{text(f.subtitle)}</span> : null}
          <span className="num" data-empty={minor ? undefined : true}>
            {minor ? (more ? fmt(t.from, { price: money(minor, locale) }) : money(minor, locale)) : "₪ —"}
            {f.compareAtMinor && f.compareAtMinor > minor && minor ? <s className="muted small ms-2">{money(f.compareAtMinor, locale)}</s> : null}
          </span>
        </div>
      </div>
    </aside>
  );
}
