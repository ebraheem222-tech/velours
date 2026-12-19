import type { CakeAnatomy } from "@velours/shared";

/**
 * A flat drawing of a cake with a quarter cut away, drawn from its recipe layers. Used wherever a
 * product has no photograph yet, in the bag and in the order summary. It is decorative: the
 * surrounding text names the product.
 */

const TOPPING_COLORS: Record<string, string[]> = {
  "gold-leaf": ["#D9B45F", "#F3D98B"],
  raspberries: ["#B0213A", "#D23B55"],
  berries: ["#2E2A5A", "#B0213A", "#5A2343"],
  strawberries: ["#C8202F", "#E0414E"],
  pistachios: ["#8FA34F", "#B3C46D"],
  hazelnuts: ["#8A5A32", "#A9743F"],
  coconut: ["#FFFFFF", "#F2EEE6"],
  sprinkles: ["#E8607B", "#F4C542", "#6CC1D6", "#FFFFFF"],
  crumbs: ["#8E1F2C", "#A62B37"],
  "sugar-flowers": ["#F7E6EA", "#FFFFFF", "#E9B5C2"],
  flowers: ["#F3D4DA", "#FFFFFF", "#C9D6A3"],
  halva: ["#E2D3B4", "#CDBA92"],
  clementine: ["#E9781E", "#F39B3D"],
  cocoa: ["#4A2A1C"],
};

function rand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.max(0, Math.min(255, Math.round(c + (amount > 0 ? (255 - c) * amount : c * amount)))));
  return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export function CakeIllustration({ anatomy, className, seed = 7, title }: { anatomy: CakeAnatomy; className?: string; seed?: number; title?: string }) {
  const shape = anatomy.shape ?? "round";
  const layers = anatomy.layers.length > 0 ? anatomy.layers : [{ kind: "sponge" as const, color: "#E8CF9C", mm: 40 }];
  const coating = anatomy.coating;
  const total = layers.reduce((s, l) => s + l.mm, 0) + (coating?.mm ?? 0);
  const piece = shape === "piece";
  const W = piece ? 110 : shape === "loaf" ? 170 : 150;
  const x0 = 100 - W / 2;
  const x1 = 100 + W / 2;
  const cx = 100;
  const flat = shape === "square" || shape === "loaf";
  const ry = flat ? 9 : W * 0.15;
  const H = Math.max(shape === "tart" ? 26 : 40, Math.min(shape === "tart" ? 40 : 112, total * (shape === "tart" ? 0.9 : 1.55)));
  const by = 168 - ry;
  const ty = by - H;
  const dome = shape === "dome";
  const domeH = dome ? H * 0.55 : 0;
  const bodyTop = ty + domeH;
  const coatColor = coating?.color ?? layers[layers.length - 1]!.color;
  const topColor = shade(coatColor, coating?.kind === "glaze" ? 0.12 : 0.18);
  const r = rand(seed + layers.length * 31 + Math.round(total));

  // Cut face: layers from the bottom up between bodyTop and by (the coating band sits on top).
  const coatBand = coating && coating.kind !== "naked" ? Math.max(2, (coating.mm / total) * H) : 0;
  const scale = (H - domeH - coatBand) / Math.max(1, layers.reduce((s, l) => s + l.mm, 0));
  let y = by;
  const bands = layers.map((l) => {
    const h = l.mm * scale;
    y -= h;
    return { y, h, color: l.color, kind: l.kind };
  });

  const toppings = anatomy.toppings ?? [];
  const dots: { x: number; y: number; r: number; c: string; leaf?: boolean }[] = [];
  for (const t of toppings) {
    const colors = TOPPING_COLORS[t];
    if (!colors || t === "cocoa" || t === "caramel-drip" || t === "candles") continue;
    const count = t === "sprinkles" ? 26 : t === "gold-leaf" ? 5 : t === "coconut" ? 14 : 7;
    for (let i = 0; i < count; i++) {
      // On the remaining three quarters of the top: avoid the front-right quarter.
      const a = Math.PI * (0.55 + r() * 1.9);
      const rr = 0.25 + r() * 0.65;
      const px = cx + Math.cos(a) * (W / 2) * rr * 0.92;
      const py = (dome ? ty + 6 : ty) + Math.sin(a) * ry * rr * 0.92 - (t === "sprinkles" ? 0 : 2);
      dots.push({ x: px, y: py, r: t === "sprinkles" ? 1.2 : t === "gold-leaf" ? 3.4 : 4.2, c: colors[i % colors.length]!, leaf: t === "gold-leaf" });
    }
  }
  dots.sort((a, b) => a.y - b.y);
  const gid = `g${seed}${Math.round(total)}`;

  return (
    <svg viewBox="0 0 200 200" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <defs>
        <linearGradient id={`${gid}-body`} x1="0" x2="1">
          <stop offset="0" stopColor={shade(coatColor, -0.35)} />
          <stop offset="0.45" stopColor={shade(coatColor, 0.06)} />
          <stop offset="1" stopColor={shade(coatColor, -0.12)} />
        </linearGradient>
        <radialGradient id={`${gid}-shadow`}>
          <stop offset="0" stopColor="#000" stopOpacity="0.28" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={cx} cy={by + 4} rx={W / 2 + 18} ry={ry + 8} fill={`url(#${gid}-shadow)`} />
      {/* Front-left body (the outside of the cake). */}
      <path
        d={`M${x0},${bodyTop} L${x0},${by} A${W / 2},${ry} 0 0 0 ${cx},${by + ry} L${cx},${bodyTop + ry} A${W / 2},${ry} 0 0 1 ${x0},${bodyTop} Z`}
        fill={`url(#${gid}-body)`}
      />
      {/* Cut face: the layers. */}
      <g>
        {bands.map((b, i) => (
          <rect key={i} x={cx} y={b.y} width={W / 2} height={b.h + 0.4} fill={b.color} />
        ))}
        {bands.map((b, i) =>
          b.kind === "sponge" || b.kind === "biscuit" || b.kind === "crust" ? (
            <g key={`t${i}`} opacity="0.22">
              {Array.from({ length: 9 }).map((_, k) => (
                <circle key={k} cx={cx + 6 + ((k * 37) % (W / 2 - 10))} cy={b.y + 2 + ((k * 13) % Math.max(2, b.h - 3))} r={0.9} fill={shade(b.color, -0.5)} />
              ))}
            </g>
          ) : null,
        )}
        {coatBand > 0 ? <rect x={cx} y={bodyTop} width={W / 2} height={coatBand} fill={coatColor} /> : null}
        {coating && coating.kind !== "naked" ? <rect x={x1 - 2.2} y={bodyTop} width={2.2} height={by - bodyTop} fill={coatColor} /> : null}
        <rect x={cx} y={bodyTop} width={1} height={by - bodyTop} fill="#000" opacity="0.12" />
      </g>
      {/* Top: three quarters of the ellipse (the front-right quarter is the missing slice). */}
      {dome ? (
        <>
          <path d={`M${x0},${bodyTop} C${x0},${ty - 4} ${x1},${ty - 4} ${x1},${bodyTop} L${cx},${bodyTop} Z`} fill={shade(coatColor, 0.08)} />
          <path d={`M${x0},${bodyTop} C${x0},${ty - 4} ${cx},${ty - 6} ${cx},${ty - 2} L${cx},${bodyTop + ry} A${W / 2},${ry} 0 0 1 ${x0},${bodyTop} Z`} fill={`url(#${gid}-body)`} />
          <path d={`M${cx},${bodyTop} L${cx},${ty} C${cx + W * 0.28},${ty} ${x1},${ty + domeH * 0.4} ${x1},${bodyTop} Z`} fill={layers[layers.length - 1]!.color} />
        </>
      ) : (
        <path
          d={`M${x0},${ty} A${W / 2},${ry} 0 0 1 ${x1},${ty} L${cx},${ty} L${cx},${ty + ry} A${W / 2},${ry} 0 0 1 ${x0},${ty} Z`}
          fill={toppings.includes("cocoa") ? shade(coatColor, -0.2) : topColor}
        />
      )}
      {coating?.kind === "glaze" && !dome ? (
        <path d={`M${x0 + 10},${ty - 2} A${W / 2 - 10},${ry - 4} 0 0 1 ${cx - 8},${ty - ry + 3}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="2" fill="none" />
      ) : null}
      {toppings.includes("caramel-drip") ? (
        <path
          d={`M${x0},${ty} ${Array.from({ length: 7 })
            .map((_, i) => {
              const px = x0 + ((i + 0.5) * (W / 2)) / 7;
              const len = 8 + ((i * 7) % 14);
              return `L${px - 3},${ty + 2} Q${px - 3},${ty + len} ${px},${ty + len} Q${px + 3},${ty + len} ${px + 3},${ty + 2}`;
            })
            .join(" ")} L${cx},${ty + ry - 1} A${W / 2},${ry} 0 0 1 ${x0},${ty} Z`}
          fill="#B36A2B"
        />
      ) : null}
      {dots.map((d, i) =>
        d.leaf ? (
          <path key={i} d={`M${d.x},${d.y - d.r} L${d.x + d.r},${d.y} L${d.x},${d.y + d.r * 0.6} L${d.x - d.r * 0.8},${d.y} Z`} fill={d.c} />
        ) : (
          <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={d.c} />
        ),
      )}
      {toppings.includes("candles")
        ? [0.3, 0.5, 0.7].map((f, i) => (
            <g key={i}>
              <rect x={x0 + W * f - 1.5} y={ty - 26 + i * 3} width={3} height={22} rx={1} fill={["#F2C1CB", "#BFE0EA", "#F6E3A1"][i]} />
              <ellipse cx={x0 + W * f} cy={ty - 30 + i * 3} rx={2.2} ry={4} fill="#F7B733" />
            </g>
          ))
        : null}
    </svg>
  );
}

/** A slim band of the layer colours, bottom layer at the bottom (or at the start when horizontal). */
export function LayerStrip({ anatomy, vertical = true, className }: { anatomy: CakeAnatomy; vertical?: boolean; className?: string }) {
  const layers = [...anatomy.layers];
  if (anatomy.coating && anatomy.coating.kind !== "naked") layers.push(anatomy.coating);
  const total = layers.reduce((s, l) => s + Math.max(l.mm, 2), 0);
  return (
    <span className={`flex overflow-hidden ${vertical ? "flex-col-reverse" : "flex-row"} ${className ?? ""}`} aria-hidden="true">
      {layers.map((l, i) => (
        <span key={i} style={{ background: l.color, flexGrow: Math.max(l.mm, 2) / total }} className="block min-h-px min-w-px" />
      ))}
    </span>
  );
}
