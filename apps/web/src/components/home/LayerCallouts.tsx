import type { Locale } from "@velours/shared";
import { layerSpots } from "@/lib/slice";
import type { ProductCard } from "@/lib/types";
import { legendItems, MM } from "./LayerLegend";

/**
 * The layers of a cut cake, each joined to its name by a fine line. The points are worked out from
 * the picture's own camera (lib/slice.ts), so a line always ends on the layer it names. Placed over
 * the cake's picture; screen readers get the same list without the lines.
 */
export function LayerCallouts({ product, locale, title, className, showMm = false }: { product: ProductCard; locale: Locale; title: string; className?: string; showMm?: boolean }) {
  const spots = layerSpots(product);
  if (!spots || !product.anatomy) return null;
  const names = new Map(legendItems(product.anatomy, locale).map((i) => [i.key, i]));
  const rtl = locale !== "en";
  const items = spots.flatMap((s) => {
    const it = names.get(s.key);
    return it ? [{ ...it, at: rtl ? s.left : s.right }] : [];
  });
  // Names stand in an even column beside the cake, centred on the layers they belong to.
  const middle = items.reduce((sum, i) => sum + i.at[1], 0) / items.length;
  const gap = 8.6;
  const edge = rtl ? -4 : 104;
  const rows = items.map((it, i) => ({ ...it, y: middle + (i - (items.length - 1) / 2) * gap }));
  return (
    <figure className={`callouts ${className ?? ""}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {rows.map((r, i) => {
          const bend = rtl ? Math.min(r.at[0] - 4, 11) : Math.max(r.at[0] + 4, 89);
          return <path key={r.key} d={`M${r.at[0].toFixed(2)} ${r.at[1].toFixed(2)}L${bend.toFixed(2)} ${r.y.toFixed(2)}H${edge}`} style={{ ["--i" as string]: i }} />;
        })}
        {rows.map((r, i) => (
          <circle key={r.key} cx={r.at[0]} cy={r.at[1]} r={0.75} style={{ ["--i" as string]: i }} />
        ))}
      </svg>
      <figcaption className="sr-only">{title}</figcaption>
      <ol>
        {rows.map((r, i) => (
          <li key={r.key} style={{ top: `${r.y}%`, ["--i" as string]: i }}>
            {r.name}
            {showMm ? <span className="mm num">{`${r.mm} ${MM[locale]}`}</span> : null}
          </li>
        ))}
      </ol>
    </figure>
  );
}
