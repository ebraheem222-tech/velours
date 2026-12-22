"use client";

import { ALLERGEN_NAMES, type AllergenKey } from "@velours/shared";
import { Check, MoneyField } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";
import { newOption, type Group, type Option } from "@/lib/product-form";
import { freeKey, READY_GROUPS, writeOver, type Kind } from "@/lib/product-kinds";
import { Chip, Chips, focusSoon, Fold, OneText } from "./parts";
import type { ProductForm } from "./useProductForm";

/** What the customer picks when buying: a filling, a sauce, the wrapping. Ready questions, own answers. */
export function Choices({ form, kind }: { form: ProductForm; kind: Kind }) {
  const t = useT(productsT);
  const text = useText();
  const join = useJoin();
  const locale = useLocale();
  const { f, set, E, bring, errors } = form;
  const groups = f.optionGroups;
  const upd = (gi: number, patch: Partial<Group>) => set("optionGroups", groups.map((g, i) => (i === gi ? { ...g, ...patch } : g)));
  const add = (g: Group) => {
    set("optionGroups", [...groups, { ...g, key: freeKey(groups, g.key), options: g.options.map((o) => ({ ...o })) }]);
    // Customers read one list for the product: what an answer contains belongs in it.
    bring(g.options.flatMap((o) => o.allergens));
    focusSoon(".pf-group > .field > input", groups.length);
  };
  return (
    <Fold title={t.choices} hint={t.choicesHint} open={groups.length > 0} bad={Object.keys(errors).some((k) => k.startsWith("optionGroups"))}>
      <div className="pf-choices">
      <Chips label={t.choices} hideLabel>
        {READY_GROUPS[kind].map((g) => {
          const on = groups.some((x) => x.key === g.key);
          return (
            <Chip key={g.key} on={on} disabled={!on && groups.length >= 10} onClick={() => (on ? undefined : add(g))}>
              {on ? "" : "+ "}
              {text(g.name)}
            </Chip>
          );
        })}
        <Chip on={false} disabled={groups.length >= 10} onClick={() => add({ key: "choice", name: {}, kind: "SINGLE", required: true, options: [newOption(), newOption()] })}>
          + {t.ownQuestion}
        </Chip>
      </Chips>
      </div>
      {groups.map((g, gi) => {
        const updO = (oi: number, patch: Partial<Option>) => upd(gi, { options: g.options.map((o, i) => (i === oi ? { ...o, ...patch } : o)) });
        return (
          <div key={g.key} className="pf-group" data-group={gi} role="group" aria-label={text(g.name) || t.question}>
            <OneText label={t.question} value={g.name} maxLength={80} onChange={(name) => upd(gi, writeOver(kind, g, null, name, locale))} error={E(`optionGroups.${gi}.name`)} />
            <ul>
              {g.options.map((o, oi) => (
                <li key={o.id ?? oi} role="group" aria-label={text(o.name) || fmt(t.answer, { n: oi + 1 })}>
                  <OneText label={fmt(t.answer, { n: oi + 1 })} value={o.name} maxLength={80} onChange={(name) => {
                    const patch: Partial<Option> = writeOver(kind, g, oi, name, locale);
                    updO(oi, patch);
                    bring(patch.allergens ?? []);
                  }} error={E(`optionGroups.${gi}.options.${oi}.name`)} hint={o.allergens.length ? fmt(t.bringsAllergens, { list: join(...o.allergens.map((a) => text(ALLERGEN_NAMES[a as AllergenKey]))) }) : undefined} />
                  <MoneyField label={t.adds} value={o.priceMinor || null} nullable onChange={(x) => updO(oi, { priceMinor: x ?? 0 })} className="pf-money" />
                  <button type="button" className="pf-x" aria-label={fmt(t.removeAnswer, { n: oi + 1 })} disabled={g.options.length < 2} onClick={() => {
                    upd(gi, { options: g.options.filter((_, i) => i !== oi) });
                    focusSoon(`[data-group="${gi}"] .pf-x:not(:disabled)`, oi, `[data-group="${gi}"] .btn`);
                  }}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" className="btn btn-small" disabled={g.options.length >= 40} onClick={() => upd(gi, { options: [...g.options, newOption()] })}>
                {t.addAnswer}
              </button>
              <Check label={t.must} checked={g.required} onChange={(required) => upd(gi, { required })} />
              <Check label={t.several} checked={g.kind === "MULTI"} onChange={(on) => upd(gi, { kind: on ? "MULTI" : "SINGLE" })} />
              <button type="button" className="link small" onClick={() => {
                set("optionGroups", groups.filter((_, i) => i !== gi));
                focusSoon(".pf-group > .field > input", gi, ".pf-choices .pf-chip:not(:disabled)");
              }}>
                {t.removeQuestion}
              </button>
            </div>
          </div>
        );
      })}
    </Fold>
  );
}
