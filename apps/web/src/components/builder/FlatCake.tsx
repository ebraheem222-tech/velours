import type { CakePreviewSpec } from "@velours/shared";

/**
 * A flat drawing of the design for devices without 3D, and while the 3D preview loads. Same
 * proportions and colours as the 3D cake: tiers stacked from the chosen sizes.
 */
export function FlatCake({ pv, outline, label }: { pv: CakePreviewSpec; outline: string; label: string }) {
  const maxD = Math.max(...pv.tiers.map((t) => t.diameterCm), 15);
  const tierH = Math.min(52, 168 / Math.max(1, pv.tiers.length));
  const plateY = 236;
  const square = outline === "square";
  let y = plateY;
  const tiers = pv.tiers.map((t) => {
    const w = (t.diameterCm / maxD) * 220;
    y -= tierH;
    return { w, y };
  });
  const top = tiers[tiers.length - 1];
  const dots = pv.toppings.flatMap((tp, i) => Array.from({ length: Math.min(5, Math.max(1, Math.round(tp.count / 3))) }, (_, k) => ({ c: tp.color, i, k })));
  return (
    <svg viewBox="0 0 300 260" className="h-full w-full" role="img" aria-label={label}>
      <ellipse cx="150" cy={plateY + 4} rx="134" ry="9" fill="currentColor" opacity="0.12" />
      <rect x="20" y={plateY - 2} width="260" height="6" rx="3" fill={pv.decorColor} opacity="0.7" />
      {tiers.map(({ w, y: ty }, i) => (
        <g key={i}>
          <rect x={150 - w / 2} y={ty} width={w} height={tierH} rx={square ? 3 : 8} fill={pv.frostingColor} />
          {!square ? <ellipse cx="150" cy={ty} rx={w / 2} ry={Math.min(9, w * 0.06)} fill={pv.frostingColor} /> : null}
          {!square ? <ellipse cx="150" cy={ty} rx={w / 2} ry={Math.min(9, w * 0.06)} fill="#fff" opacity="0.18" /> : null}
          <rect x={150 - w / 2} y={ty + tierH - 5} width={w} height="5" fill={pv.decorColor} opacity="0.9" />
          <rect x={150 - w / 2} y={ty} width={w * 0.16} height={tierH} rx={square ? 3 : 8} fill="#000" opacity="0.06" />
        </g>
      ))}
      {top
        ? dots.map((d, n) => {
            const span = top.w * 0.8;
            const x = 150 - span / 2 + ((n + 0.5) / dots.length) * span;
            return <circle key={n} cx={x} cy={top.y - 4 - ((n * 7) % 5)} r="5" fill={d.c === "#ffffff" ? pv.decorColor : d.c} />;
          })
        : null}
      {top && pv.candles.count > 0
        ? Array.from({ length: pv.candles.count }, (_, i) => {
            const x = 150 + (i - (pv.candles.count - 1) / 2) * 18;
            return (
              <g key={i}>
                <rect x={x - 2} y={top.y - 34} width="4" height="26" rx="2" fill={pv.candles.model === "sparklers" ? "#BFC3C7" : "#E8C873"} />
                <ellipse cx={x} cy={top.y - 39} rx="3" ry="5" fill="#FFB547" />
              </g>
            );
          })
        : null}
      {pv.inscription && tiers[0] ? (
        <text x="150" y={tiers[0].y + tierH / 2 + 4} textAnchor="middle" fontSize="13" fill={pv.decorColor} style={{ fontFamily: "var(--ff-display)" }}>
          {pv.inscription.length > 24 ? `${pv.inscription.slice(0, 23)}…` : pv.inscription}
        </text>
      ) : null}
    </svg>
  );
}
