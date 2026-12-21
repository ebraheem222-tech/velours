import { LAYER_NAMES, pickText, type CakeAnatomy, type Locale } from "@velours/shared";

/**
 * The cake's layers named from top to bottom, as on a cut slice. Colours are the recipe's art
 * direction colours. Used next to the cut-open cake in the hero and the signature section.
 */
export const MM: Record<Locale, string> = { en: "mm", ar: "مم", he: "מ״מ" };

export function legendItems(anatomy: CakeAnatomy, locale: Locale) {
  const items: { key: string; name: string; color: string; mm: number }[] = [];
  if (anatomy.coating) {
    const c = anatomy.coating;
    items.push({ key: "coating", name: c.name ? pickText(c.name, locale) : pickText(LAYER_NAMES[c.kind], locale), color: c.color, mm: c.mm });
  }
  [...anatomy.layers].reverse().forEach((l, i) => {
    items.push({ key: `l${i}`, name: l.name ? pickText(l.name, locale) : pickText(LAYER_NAMES[l.kind], locale), color: l.color, mm: l.mm });
  });
  return items;
}

export function LayerLegend({ anatomy, locale, title, className, showMm = false }: { anatomy: CakeAnatomy; locale: Locale; title?: string; className?: string; showMm?: boolean }) {
  const items = legendItems(anatomy, locale);
  if (items.length === 0) return null;
  return (
    <figure className={`legend ${className ?? ""}`}>
      {title ? <figcaption className="legend-title">{title}</figcaption> : null}
      <ol className="legend-list">
        {items.map((it) => (
          <li key={it.key} className="legend-item">
            <span className="legend-swatch" style={{ background: it.color }} aria-hidden="true" />
            <span className="legend-name">{it.name}</span>
            {showMm ? <span className="legend-mm num">{`${it.mm} ${MM[locale]}`}</span> : null}
          </li>
        ))}
      </ol>
    </figure>
  );
}
