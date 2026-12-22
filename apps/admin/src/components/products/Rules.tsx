"use client";

import { useState } from "react";
import { ALLERGEN_NAMES, ALLERGENS, countText, type AllergenKey } from "@velours/shared";
import { Check, NumberField } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { date } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";
import { COMMON_ALLERGENS, NOTICE, SERVED, servedKeys, servedText, type Kind } from "@/lib/product-kinds";
import { Card, Chip, Chips } from "./parts";
import type { ProductForm } from "./useProductForm";

const flip = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);

/** Hot, cold, to bake at home, spicy: said on the product's page. */
export function Served({ form }: { form: ProductForm }) {
  const t = useT(productsT);
  const text = useText();
  const { f, set } = form;
  const keys = servedKeys(f.servingsText);
  return (
    <Card title={t.served} optional>
      {keys ? (
        <Chips label={t.served} hideLabel>
          {SERVED.map((s) => (
            <Chip key={s.key} on={keys.includes(s.key)} onClick={() => set("servingsText", servedText(flip(keys, s.key)))}>
              {text(s.text)}
            </Chip>
          ))}
        </Chips>
      ) : (
        <p className="m-0 flex flex-wrap items-center gap-3">
          <span>{fmt(t.servedByHand, { text: text(f.servingsText) })}</span>
          <button type="button" className="link small" onClick={() => set("servingsText", null)}>
            {t.clear}
          </button>
        </p>
      )}
    </Card>
  );
}

/** Notice, how many there are, and writing on a cake. */
export function Ordering({ form, kind }: { form: ProductForm; kind: Kind }) {
  const t = useT(productsT);
  const text = useText();
  const locale = useLocale();
  const { f, set, setSizes, E } = form;
  const hours: number[] = (NOTICE as readonly number[]).includes(f.leadTimeHours) ? [...NOTICE] : [...NOTICE, f.leadTimeHours].sort((a, b) => a - b);
  return (
    <Card title={t.order}>
      <Chips label={t.notice}>
        {hours.map((h) => (
          <Chip key={h} on={f.leadTimeHours === h} onClick={() => set("leadTimeHours", h)}>
            {t.noticeOf[h] ?? (h >= 48 && h % 24 === 0 ? countText(h / 24, "days", locale) : countText(h, "hours", locale))}
          </Chip>
        ))}
      </Chips>
      <Chips label={t.stock}>
        <Chip on={f.stockMode === "MADE_TO_ORDER"} onClick={() => set("stockMode", "MADE_TO_ORDER")}>
          {t.toOrder}
        </Chip>
        <Chip on={f.stockMode === "STOCKED"} onClick={() => set("stockMode", "STOCKED")}>
          {t.counted}
        </Chip>
      </Chips>
      {f.stockMode !== "STOCKED" ? null : f.variants.some((v) => v.isActive) ? (
        <div role="group" aria-label={t.stockNow} className="grid gap-2">
          <p className="field-label m-0">{t.stockNow}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {f.variants.map((v, i) => (
              <NumberField key={v.id ?? i} label={text(v.name) || t.ownSizeName} value={v.stockQty} nullable min={0} onChange={(n) => setSizes(f.variants.map((x, k) => (k === i ? { ...x, stockQty: n } : x)))} error={E(`variants.${i}.stockQty`)} className="pf-count" />
            ))}
          </div>
        </div>
      ) : (
        <NumberField label={t.stockNow} value={f.stockQty} nullable min={0} onChange={(v) => set("stockQty", v)} error={E("stockQty")} className="pf-narrow" />
      )}
      {kind === "cake" ? <Check label={t.writing} checked={f.allowInscription} onChange={(v) => set("allowInscription", v)} /> : null}
    </Card>
  );
}

export function Allergens({ form }: { form: ProductForm }) {
  const t = useT(productsT);
  const text = useText();
  const locale = useLocale();
  const { f, set, brought, loaded, insideById } = form;
  const rare = ALLERGENS.filter((a) => !COMMON_ALLERGENS.includes(a));
  const [all, setAll] = useState(() => [...f.allergens, ...f.mayContain].some((a) => (rare as string[]).includes(a)));
  const [traces, setTraces] = useState(f.mayContain.length > 0);
  // One that came along with a choice is always shown, also after it was taken off again.
  const wide = all || [...f.allergens, ...f.mayContain, ...brought].some((a) => (rare as string[]).includes(a));
  const list = wide ? ALLERGENS : COMMON_ALLERGENS;
  const chips = (key: "allergens" | "mayContain") =>
    list.map((a: AllergenKey) => (
      <Chip key={a} on={f[key].includes(a)} onClick={() => set(key, flip(f[key], a))}>
        {text(ALLERGEN_NAMES[a])}
      </Chip>
    ));
  const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
  // Something new in a gift that nobody has checked: the gift's list is not known to be right any more.
  const unknown = f.bundleItems.some((b) => insideById[b.productId]?.allergensConfirmed === false && !loaded?.bundleItems.some((x) => x.productId === b.productId));
  const still = !unknown && loaded?.allergensConfirmedAt && same(loaded.allergens, f.allergens) && same(loaded.mayContain, f.mayContain);
  return (
    <Card title={t.allergens} hint={t.allergensHint}>
      <Chips label={t.allergens} hideLabel>
        {chips("allergens")}
        {wide ? null : (
          <button type="button" className="link small px-1" onClick={() => setAll(true)}>
            {t.moreAllergens}
          </button>
        )}
      </Chips>
      {brought.some((a) => f.allergens.includes(a) || f.mayContain.includes(a)) ? <p className="notice notice-info m-0 small">{t.allergensAdded}</p> : null}
      {traces || f.mayContain.length || brought.some((a) => !f.allergens.includes(a)) ? (
        <Chips label={t.traces}>{chips("mayContain")}</Chips>
      ) : (
        <button type="button" className="link small justify-self-start" onClick={() => setTraces(true)}>
          + {t.traces}
        </button>
      )}
      {still ? <p className="small muted m-0">{fmt(t.checkedOn, { date: date(loaded!.allergensConfirmedAt, locale) })}</p> : <Check label={t.checked} hint={t.checkedHint} checked={f.confirmAllergens} onChange={(v) => set("confirmAllergens", v)} />}
    </Card>
  );
}
