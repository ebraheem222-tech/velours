"use client";

import { useState } from "react";
import { MoneyField, NumberField } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { productsT } from "@/i18n/products";
import { fmt, useT, useText } from "@/lib/locale";
import { newVariant, type Variant } from "@/lib/product-form";
import { amountName, amountOf, fillPrices, isAutoName, READY, toggleAmount, typedAmount, WAYS, type Kind, type Way } from "@/lib/product-kinds";
import { Card, Chip, Chips, focusSoon, OneText } from "./parts";
import type { ProductForm } from "./useProductForm";

/** How it is sold and for how much: one price, or a row for every size that was tapped. */
export function Sizes({ form, kind }: { form: ProductForm; kind: Kind }) {
  const t = useT(productsT);
  const ct = useT(catalog);
  const text = useText();
  const { f, set, E, way, setWay, setSizes: change } = form;
  const [renaming, setRenaming] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const other = way === "one" ? null : typedAmount(way, typed);
  const counted = f.stockMode === "STOCKED";

  const go = (to: Way) => {
    setWay(to);
    setRenaming(null);
    setTyped("");
  };
  const toggle = (n: number) => {
    if (way === "one") return;
    change(toggleAmount(way, f.variants, n));
    setRenaming(null);
  };
  const upd = (i: number, patch: Partial<Variant>) =>
    change(
      f.variants.map((v, k) => {
        if (k !== i) return v;
        const next = { ...v, ...patch };
        // A name made here follows the number of people it serves.
        return way !== "one" && "servings" in patch && isAutoName(way, v) ? { ...next, name: amountName(way, amountOf(way, v)!, next.servings) } : next;
      }),
    );
  const addOther = () => {
    if (way === "one" || !other || f.variants.length >= 20) return;
    if (!f.variants.some((v) => amountOf(way, v) === other)) toggle(other);
    setTyped("");
  };

  const compareAt = <MoneyField label={<>{t.compareAt} <span className="pf-optional">{t.optional}</span></>} value={f.compareAtMinor} nullable onChange={(v) => set("compareAtMinor", v || null)} error={E("compareAtMinor")} />;
  const priced = f.variants.filter((v) => v.priceMinor > 0).length;
  const canFill = way !== "one" && priced > 0 && fillPrices(way, f.variants).some((v, i) => v.priceMinor !== f.variants[i]!.priceMinor);
  return (
    <Card title={t.price}>
      <Chips label={t.wayLabel}>
        {WAYS[kind].map((w) => (
          <Chip key={w} on={way === w} onClick={() => go(w)}>
            {t.way[w]}
          </Chip>
        ))}
      </Chips>
      {way === "one" ? (
        <div className="pf-two">
          <MoneyField label={t.price} value={f.basePriceMinor || null} nullable onChange={(v) => set("basePriceMinor", v ?? 0)} error={E("basePriceMinor")} />
          {compareAt}
        </div>
      ) : (
        <>
          <Chips label={t.pick[way]}>
            {READY[way].map((n) => (
              <Chip key={n} on={f.variants.some((v) => amountOf(way, v) === n)} disabled={f.variants.length >= 20 && !f.variants.some((v) => amountOf(way, v) === n)} onClick={() => toggle(n)} label={text(amountName(way, n))}>
                {way === "sizes" || way === "boxes" || way === "trays" ? <span className="num">{n}</span> : text(amountName(way, n))}
              </Chip>
            ))}
            {way !== "sml" ? (
              <span className="pf-other">
                <input
                  className="input num"
                  type="number"
                  inputMode={way === "weight" ? "decimal" : "numeric"}
                  dir="ltr"
                  min={0}
                  step="any"
                  value={typed}
                  placeholder={t.other}
                  aria-label={`${t.other}: ${t.otherAmount[way]}`}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    addOther();
                  }}
                />
                {other ? (
                  <button type="button" className="btn btn-small" onClick={addOther}>
                    + {text(amountName(way, other))}
                  </button>
                ) : (
                  <span className="small muted">{t.otherAmount[way]}</span>
                )}
              </span>
            ) : null}
          </Chips>
          {f.variants.length ? (
            <ul className="pf-sizes" data-bad={E("variants") ? true : undefined}>
              {f.variants.map((v, i) => {
                const name = text(v.name);
                const byHand = !isAutoName(way, v);
                const openName = renaming === i || !Object.values(v.name).some((x) => x?.trim()) || Boolean(E(`variants.${i}.name`));
                return (
                  <li key={v.id ?? `${amountOf(way, v) ?? "own"}-${i}`} role="group" aria-label={name || t.ownSizeName}>
                    <div className="pf-size-name">
                      {openName ? (
                        <OneText label={t.ownSizeName} value={v.name} maxLength={80} autoFocus onChange={(x) => {
                          setRenaming(i);
                          upd(i, { name: x });
                        }} error={E(`variants.${i}.name`)} />
                      ) : (
                        <>
                          <b>{name}</b>{" "}
                          {!v.isActive ? <span className="tag">{ct.status.DRAFT}</span> : null}
                          {byHand ? (
                            <button type="button" className="link small" onClick={() => setRenaming(i)}>
                              {t.rename}
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                    {way === "sizes" ? <NumberField label={t.serves} value={v.servings} nullable min={1} onChange={(x) => upd(i, { servings: x })} className="pf-narrow" /> : null}
                    <MoneyField label={t.price} value={v.priceMinor || null} nullable onChange={(x) => upd(i, { priceMinor: x ?? 0 })} error={E(`variants.${i}.priceMinor`)} className="pf-money" />
                    {counted ? <NumberField label={t.left} value={v.stockQty} nullable min={0} onChange={(x) => upd(i, { stockQty: x })} error={E(`variants.${i}.stockQty`)} className="pf-narrow" /> : null}
                    <button
                      type="button"
                      className="pf-x"
                      aria-label={fmt(t.removeSize, { name: name || t.ownSizeName })}
                      onClick={() => {
                        setRenaming(null);
                        change(f.variants.filter((_, k) => k !== i));
                        focusSoon(".pf-sizes .pf-x", i, ".pf-chips [aria-pressed=true]");
                      }}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="hint m-0" data-bad={E("basePriceMinor") ? true : undefined}>
              {t.noSizes}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {canFill ? (
              <>
                <button type="button" className="btn btn-small" onClick={() => change(fillPrices(way, f.variants))}>
                  {t.fillRest}
                </button>
                <span className="hint">{t.fillRestHint}</span>
              </>
            ) : null}
            <button
              type="button"
              className="link small"
              disabled={f.variants.length >= 20}
              onClick={() => {
                change([...f.variants, newVariant()]);
                setRenaming(f.variants.length);
              }}
            >
              {t.ownSize}
            </button>
          </div>
          {/* A discount set in every detail counts for sizes as well: it is seen here, and can be taken off. */}
          {f.compareAtMinor ? <div className="pf-two">{compareAt}</div> : null}
        </>
      )}
    </Card>
  );
}
