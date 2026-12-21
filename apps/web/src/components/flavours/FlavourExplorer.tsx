"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ALLERGENS, ALLERGEN_NAMES, FLAVOUR_PAIRS, FLAVOUR_TEXTURE_NAMES, FLAVOURS, isFlavour, pickText, type AllergenKey, type CardStyle, type Flavour, type FlavourKey } from "@velours/shared";
import { fmt } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";
import type { ProductCard as Card } from "@/lib/types";
import { FlavourArt } from "../FlavourArt";
import { ProductCard } from "../store/ProductCard";

export type FlavourWithProducts = Flavour & { products: Card[] };

/**
 * Twelve flavours as an index. Choosing one recolours the specimen panel with the flavour's palette,
 * moves its ingredient the way that flavour moves, and lists the cakes made with it.
 */
export function FlavourExplorer({ flavours, variant }: { flavours: FlavourWithProducts[]; variant: CardStyle }) {
  const { m, locale } = useStore();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const fromUrl = sp.get("f") ?? "";
  const current: FlavourKey = isFlavour(fromUrl) ? fromUrl : "dark-chocolate";
  const f = flavours.find((x) => x.key === current) ?? flavours[0]!;
  const [without, setWithout] = useState<AllergenKey[]>([]);
  // The flavour the page opens with is shown at once; a chosen one arrives with a little movement.
  const [chosen, setChosen] = useState(false);
  const choose = (k: FlavourKey) => {
    setChosen(true);
    router.replace(`${path}?f=${k}`, { scroll: false });
  };
  const t = (x: Parameters<typeof pickText>[0]) => pickText(x, locale);

  // Leaving an allergen out only keeps cakes whose allergen list the kitchen has confirmed.
  const products = useMemo(
    () => (without.length ? f.products.filter((p) => p.allergensConfirmed && p.allergens && !p.allergens.some((a) => without.includes(a as AllergenKey))) : f.products),
    [f.products, without],
  );

  return (
    <div className="flavour-explorer">
      <div className="wrap flavour-grid">
        <nav className="flavour-index" aria-label={m.flavours.title}>
          <ol role="tablist" aria-orientation="vertical">
            {FLAVOURS.map((x) => (
              <li key={x.key} role="presentation">
                <button
                  type="button"
                  role="tab"
                  id={`tab-${x.key}`}
                  aria-selected={x.key === f.key}
                  aria-controls="flavour-panel"
                  className="flavour-tab"
                  onClick={() => choose(x.key)}
                  style={{ "--fl": x.palette.base } as React.CSSProperties}
                >
                  <span className="flavour-dot" aria-hidden="true" />
                  <span className="display">{t(x.name)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <section
          id="flavour-panel"
          role="tabpanel"
          aria-labelledby={`tab-${f.key}`}
          className="flavour-panel"
          data-motion={f.motion}
          data-texture={f.texture}
          style={
            {
              "--f-deep": f.palette.deep,
              "--f-base": f.palette.base,
              "--f-light": f.palette.light,
              "--f-accent": f.palette.accent,
            } as React.CSSProperties
          }
        >
          <div className="flavour-stage" aria-hidden="true" key={f.key} data-first={chosen ? undefined : "true"}>
            <span className="flavour-motion">
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} style={{ "--i": i } as React.CSSProperties} />
              ))}
            </span>
            <FlavourArt flavour={f.key} className="flavour-art" priority />
          </div>
          <div className="flavour-copy">
            <h2 className="display flavour-name">{t(f.name)}</h2>
            <p className="flavour-note">{t(f.note)}</p>
            <dl className="flavour-facts">
              <div>
                <dt>{m.flavours.texture}</dt>
                <dd>{t(FLAVOUR_TEXTURE_NAMES[f.texture])}</dd>
              </div>
              <div>
                <dt>{m.flavours.pairs}</dt>
                <dd className="flex flex-wrap gap-2">
                  {FLAVOUR_PAIRS[f.key].map((k) => {
                    const x = FLAVOURS.find((y) => y.key === k)!;
                    return (
                      <button key={k} type="button" className="flavour-pair" onClick={() => choose(k)} style={{ "--fl": x.palette.base } as React.CSSProperties}>
                        <span className="flavour-dot" aria-hidden="true" />
                        {t(x.name)}
                      </button>
                    );
                  })}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <section className="wrap flavour-cakes" aria-labelledby="h-fcakes">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 id="h-fcakes" className="display t-2">
            {fmt(m.flavours.cakesWith, { flavour: t(f.name) })}
          </h2>
          <fieldset className="flavour-filter">
            <legend className="label mb-2">{m.shop.allergenFree}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {ALLERGENS.slice(0, 7).map((a) => (
                <label key={a} className="check small">
                  <input type="checkbox" checked={without.includes(a)} onChange={() => setWithout((w) => (w.includes(a) ? w.filter((x) => x !== a) : [...w, a]))} />
                  <span>{t(ALLERGEN_NAMES[a])}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <p className="small muted mt-3">{m.flavours.filterNote}</p>
        {products.length ? (
          <ul className="product-grid grid-4 mt-8">
            {products.map((p) => (
              <li key={p.id}>
                <ProductCard product={p} locale={locale} m={m} variant={variant} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-state mt-8 muted">{without.length ? m.shop.none : m.flavours.none}</p>
        )}
      </section>
    </div>
  );
}
