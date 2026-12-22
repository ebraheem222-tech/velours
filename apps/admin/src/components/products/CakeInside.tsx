"use client";

import { useState } from "react";
import { FLAVOURS, type CakeAnatomy } from "@velours/shared";
import { catalog } from "@/i18n/catalog";
import { productsT } from "@/i18n/products";
import { useT, useText } from "@/lib/locale";
import { anatomyOf, BASES, COAT_COLOURS, COATS, FILLINGS, PLAIN, recipeFlavours, recipeOf, SHAPES, TOPPINGS, type Part, type Recipe } from "@/lib/product-kinds";
import { SHAPE_NAMES } from "./names";
import { Chip, Chips, Fold } from "./parts";
import type { ProductForm } from "./useProductForm";

/** The cake cut open, drawn from its layers: what the choices make shows at once. */
export function Slice({ anatomy, size = 150 }: { anatomy: CakeAnatomy | null; size?: number }) {
  const layers = anatomy?.layers ?? [];
  const total = layers.reduce((s, l) => s + l.mm, 0) || 1;
  const height = Math.min(78, 26 + total * 0.62);
  const top = 92 - height;
  let y = 92;
  const coat = anatomy?.coating;
  const thick = coat && coat.kind !== "naked" ? 3.5 : 0;
  return (
    <svg viewBox="0 0 140 106" width={size} height={(size * 106) / 140} aria-hidden="true" className="pf-slice">
      <ellipse cx="70" cy="96" rx="62" ry="7" fill="#efe1e6" />
      {layers.length ? (
        <>
          {coat ? <rect x={20 - thick} y={top - thick} width={100 + 2 * thick} height={height + thick} rx="5" fill={coat.color} stroke="rgb(43 23 32 / .22)" /> : null}
          {layers.map((l, i) => {
            const h = (l.mm / total) * height;
            y -= h;
            return <rect key={i} x="20" y={y} width="100" height={h + 0.4} fill={l.color} />;
          })}
          {coat ? null : <rect x="20" y={top} width="100" height={height} rx="2" fill="none" stroke="rgb(43 23 32 / .22)" />}
          {(anatomy?.toppings ?? []).slice(0, 3).flatMap((k, j) =>
            Array.from({ length: 3 }, (_, i) => <circle key={`${k}${i}`} cx={34 + (i * 3 + j) * 9} cy={top - thick - 3} r="4" fill={TOPPING_COLOURS[k] ?? "#c0466f"} stroke="rgb(43 23 32 / .3)" />),
          )}
        </>
      ) : (
        <rect x="20" y="42" width="100" height="50" rx="5" fill="none" stroke="#d8c4cc" strokeWidth="2" strokeDasharray="5 5" />
      )}
    </svg>
  );
}
const TOPPING_COLOURS: Record<string, string> = { pistachios: "#93a94e", hazelnuts: "#a8743e", coconut: "#ffffff", curls: "#4a2a1c", macarons: "#e7b3b8", flowers: "#e98fae", "gold-leaf": "#d9a441", candles: "#e8b23c", berries: "#5b3468", cherries: "#7e1428" };

export function CakeInside({ form, onDetails }: { form: ProductForm; onDetails: () => void }) {
  const t = useT(productsT);
  const ct = useT(catalog);
  const text = useText();
  const { f, set, edit, bring } = form;
  const [r, setR] = useState<Recipe | null>(() => recipeOf(f.anatomy));

  const change = (next: Recipe, added?: { allergens: string[] }) => {
    const known = recipeFlavours(r ?? PLAIN) as string[];
    const wanted = recipeFlavours(next) as string[];
    setR(next);
    // Flavours follow what is inside: a sponge that was changed takes its flavour with it.
    edit((p) => {
      const left = p.flavours.filter((k) => !known.includes(k) || wanted.includes(k));
      return { ...p, anatomy: anatomyOf(next), flavours: [...new Set([...left, ...wanted.filter((k) => !known.includes(k))])].slice(0, 6) };
    });
    if (added) bring(added.allergens);
  };
  const flip = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  const parts = (list: readonly Part[], on: (p: Part) => boolean, tap: (p: Part) => void, full = false) =>
    list.map((p) => (
      <Chip key={p.key} on={on(p)} colour={p.color} disabled={full && !on(p)} onClick={() => tap(p)}>
        {text(p.name)}
      </Chip>
    ));

  return (
    <Fold title={t.insideTitle} hint={t.insideHint} open={Boolean(f.anatomy || f.flavours.length)}>
      {r ? (
        <div className="pf-inside">
          <div className="grid gap-4">
            <Chips label={t.base}>{parts(BASES, (p) => r.base === p.key, (p) => change({ ...r, base: r.base === p.key ? null : p.key }, r.base === p.key ? undefined : p))}</Chips>
            <Chips label={t.fillings}>{parts(FILLINGS, (p) => r.fillings.includes(p.key), (p) => change({ ...r, fillings: flip(r.fillings, p.key) }, r.fillings.includes(p.key) ? undefined : p), r.fillings.length >= 5)}</Chips>
            {r.base || r.fillings.length ? (
              <>
                <Chips label={t.coat}>{parts(COATS, (p) => r.coat === p.key, (p) => change(r.coat === p.key ? { ...r, coat: null } : { ...r, coat: p.key, coatColor: r.coat ? r.coatColor : p.color }, r.coat === p.key ? undefined : p))}</Chips>
                {r.coat && r.coat !== "naked" ? (
                  <Chips label={t.coatColour}>
                    {COAT_COLOURS.map((c) => (
                      <Chip key={c.color} on={r.coatColor.toLowerCase() === c.color.toLowerCase()} colour={c.color} onClick={() => change({ ...r, coatColor: c.color })}>
                        {text(c.name)}
                      </Chip>
                    ))}
                  </Chips>
                ) : null}
                <Chips label={t.toppings}>
                  {TOPPINGS.map((x) => (
                    <Chip key={x.key} on={r.toppings.includes(x.key)} disabled={!r.toppings.includes(x.key) && r.toppings.length >= 12} onClick={() => change({ ...r, toppings: flip(r.toppings, x.key) }, r.toppings.includes(x.key) ? undefined : x)}>
                      {text(x.name)}
                    </Chip>
                  ))}
                </Chips>
                <Chips label={t.shape}>
                  {SHAPES.map((s) => (
                    <Chip key={s} on={r.shape === s} onClick={() => change({ ...r, shape: s })}>
                      {text(SHAPE_NAMES[s]!)}
                    </Chip>
                  ))}
                </Chips>
              </>
            ) : null}
          </div>
          <div className="pf-inside-art">
            <Slice anatomy={f.anatomy} />
            {f.anatomy ? (
              <button type="button" className="link small" onClick={() => change(PLAIN)}>
                {t.clear}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="pf-inside">
          <div className="grid content-center gap-3">
            <p className="m-0">{t.insideByHand}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-small" onClick={onDetails}>
                {t.insideByHandEdit}
              </button>
              <button
                type="button"
                className="btn btn-small btn-ghost"
                onClick={() => {
                  setR(PLAIN);
                  set("anatomy", null);
                }}
              >
                {t.insideAgain}
              </button>
            </div>
          </div>
          <div className="pf-inside-art">
            <Slice anatomy={f.anatomy} />
          </div>
        </div>
      )}
      <div>
        <Chips label={ct.flavours}>
          {FLAVOURS.map((fl) => {
            const on = f.flavours.includes(fl.key);
            return (
              <Chip key={fl.key} on={on} colour={fl.palette.base} disabled={!on && f.flavours.length >= 6} onClick={() => set("flavours", flip(f.flavours, fl.key))}>
                {text(fl.name)}
              </Chip>
            );
          })}
        </Chips>
        <p className="hint m-0 mt-1.5">{t.flavoursHint}</p>
      </div>
    </Fold>
  );
}
