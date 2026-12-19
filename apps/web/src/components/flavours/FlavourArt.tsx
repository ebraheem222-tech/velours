import type { Flavour } from "@velours/shared";

/**
 * Ingredient drawings for the twelve flavours, drawn for this store. Each uses its flavour's own
 * palette (deep, base, light, accent), so a new palette in the shared data recolours the art.
 */
export function FlavourArt({ flavour, className, title }: { flavour: Flavour; className?: string; title?: string }) {
  const { deep, base, light, accent } = flavour.palette;
  const p = { deep, base, light, accent };
  return (
    <svg viewBox="0 0 200 200" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <radialGradient id={`sh-${flavour.key}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="176" rx="62" ry="7" fill={deep} opacity="0.18" />
      {ART[flavour.art]?.(p, `url(#sh-${flavour.key})`) ?? <circle cx="100" cy="100" r="60" fill={base} />}
    </svg>
  );
}

type P = { deep: string; base: string; light: string; accent: string };

const ART: Record<string, (p: P, shine: string) => React.ReactNode> = {
  "cocoa-pod": (p, shine) => (
    <g>
      <g transform="rotate(-24 100 92)">
        <path d="M100 22c34 0 50 34 50 70s-16 72-50 72-50-36-50-72 16-70 50-70z" fill={p.base} />
        {[-30, -15, 0, 15, 30].map((x) => (
          <path key={x} d={`M${100 + x} 28c${x * 0.4} 30 ${x * 0.4} 100 0 130`} fill="none" stroke={p.deep} strokeWidth="2.2" opacity="0.55" />
        ))}
        <path d="M100 22c34 0 50 34 50 70s-16 72-50 72-50-36-50-72 16-70 50-70z" fill={shine} />
        <path d="M96 22c-2-8 2-14 8-16" stroke={p.deep} strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>
      {[
        [142, 158, 20],
        [160, 140, -30],
        [52, 160, 60],
      ].map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <ellipse rx="12" ry="7.5" fill={p.light} />
          <path d="M-10 0h20" stroke={p.deep} strokeWidth="1.3" opacity="0.6" />
        </g>
      ))}
    </g>
  ),
  "chocolate-bar": (p, shine) => (
    <g transform="rotate(-12 100 100)">
      <path d="M44 48h112v104H70l-26-26z" fill={p.deep} />
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3].map((c) => {
          const x = 50 + c * 26.5;
          const y = 54 + r * 32.5;
          if (r === 2 && c === 0) return null;
          return <rect key={`${r}${c}`} x={x} y={y} width="21" height="27" rx="2" fill={p.base} />;
        }),
      )}
      <path d="M50 119l18 0 0 27z" fill={p.base} opacity="0.85" />
      <path d="M44 48h112v104H70l-26-26z" fill={shine} />
      <path d="M36 140l14 6-6 12-12-4z" fill={p.base} />
      <path d="M24 156l9 3-4 8-8-3z" fill={p.light} />
    </g>
  ),
  "vanilla-pod": (p) => (
    <g>
      <path d="M40 160C70 120 110 70 168 36" stroke={p.deep} strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M52 168C86 132 122 88 172 58" stroke={p.base} strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M44 160C74 122 112 74 166 40" stroke={p.light} strokeWidth="1.4" fill="none" opacity="0.5" />
      <g transform="translate(70 70)">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} rx="9" ry="22" transform={`rotate(${a}) translate(0 -18)`} fill={p.light} stroke={p.accent} strokeWidth="0.8" />
        ))}
        <circle r="7" fill={p.accent} />
      </g>
    </g>
  ),
  pistachio: (p, shine) => (
    <g>
      {[
        [72, 112, -28, 1.1],
        [128, 102, 22, 1],
        [104, 150, -6, 0.85],
      ].map(([x, y, r, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
          <path d="M0-38c20 0 30 18 30 38S20 38 0 38-30 20-30 0-20-38 0-38z" fill={p.light} />
          <path d="M0-30c12 4 18 16 18 30s-6 26-18 30c-12-4-18-16-18-30S-12-26 0-30z" fill={p.base} />
          <path d="M0-30c6 2 9 8 9 14" stroke={p.accent} strokeWidth="4" fill="none" opacity="0.8" />
          <path d="M0-38c20 0 30 18 30 38S20 38 0 38-30 20-30 0-20-38 0-38z" fill={shine} />
        </g>
      ))}
    </g>
  ),
  strawberry: (p, shine) => (
    <g>
      <path d="M100 168c-30-14-58-50-54-84 3-22 24-30 54-30s51 8 54 30c4 34-24 70-54 84z" fill={p.base} />
      {Array.from({ length: 22 }, (_, i) => {
        const row = Math.floor(i / 5);
        const x = 66 + (i % 5) * 17 + (row % 2) * 8;
        const y = 78 + row * 20;
        return <ellipse key={i} cx={x} cy={y} rx="1.8" ry="3" fill={p.light} opacity={y > 150 ? 0 : 0.9} />;
      })}
      <path d="M100 168c-30-14-58-50-54-84 3-22 24-30 54-30s51 8 54 30c4 34-24 70-54 84z" fill={shine} />
      <path d="M100 58c-18-2-34-10-40-20 14 2 26 2 34 8-4-10-2-20 6-26 4 10 6 18 4 26 10-8 22-10 36-8-8 12-22 18-40 20z" fill={p.accent} />
    </g>
  ),
  raspberry: (p, shine) => (
    <g>
      {Array.from({ length: 30 }, (_, i) => {
        const row = Math.floor(i / 6);
        const cols = 6 - Math.max(0, row - 2);
        const c = i % 6;
        if (c >= cols) return null;
        const x = 100 + (c - (cols - 1) / 2) * 17;
        const y = 66 + row * 18;
        return (
          <g key={i}>
            <circle cx={x} cy={y} r="10" fill={p.base} />
            <circle cx={x - 3} cy={y - 3} r="3" fill="#fff" opacity="0.35" />
          </g>
        );
      })}
      <path d="M58 60h84c0 0-20 110-42 110S58 60 58 60z" fill={shine} opacity="0.4" />
      <path d="M100 56c-10-8-24-10-36-8 8-10 22-12 34-6-2-10 2-18 10-22 2 10 0 18-4 24 12-4 24 0 32 8-14 2-26 2-36 4z" fill={p.accent} />
    </g>
  ),
  "caramel-drop": (p, shine) => (
    <g>
      <path d="M100 26c22 34 48 62 48 92a48 48 0 01-96 0c0-30 26-58 48-92z" fill={p.base} />
      <path d="M78 120c2 18 12 28 26 30" stroke={p.light} strokeWidth="5" fill="none" strokeLinecap="round" opacity="0.7" />
      <path d="M100 26c22 34 48 62 48 92a48 48 0 01-96 0c0-30 26-58 48-92z" fill={shine} />
      {[
        [40, 150, 14],
        [156, 156, 10],
        [148, 54, 8],
      ].map(([x, y, s], i) => (
        <rect key={i} x={x! - s! / 2} y={y! - s! / 2} width={s} height={s} rx="2" fill={p.light} stroke={p.accent} strokeWidth="1" transform={`rotate(${i * 20 - 15} ${x} ${y})`} />
      ))}
    </g>
  ),
  coconut: (p, shine) => (
    <g>
      <path d="M30 104a70 70 0 01140 0z" fill={p.deep} />
      <path d="M38 104a62 58 0 01124 0z" fill={p.light} />
      <path d="M50 104a50 44 0 01100 0z" fill="#fff" opacity="0.5" />
      <ellipse cx="100" cy="104" rx="70" ry="10" fill={p.base} />
      <ellipse cx="100" cy="104" rx="58" ry="7" fill={p.light} />
      <path d="M30 104a70 70 0 01140 0z" fill={shine} opacity="0.5" />
      {[
        [56, 150, 30],
        [92, 162, -20],
        [134, 148, 60],
        [150, 168, 10],
      ].map(([x, y, r], i) => (
        <path key={i} d="M-9-2c6-3 13-2 18 1-6 3-12 3-18-1z" transform={`translate(${x} ${y}) rotate(${r}) scale(1.4)`} fill={p.light} stroke={p.base} strokeWidth="0.6" />
      ))}
    </g>
  ),
  hazelnut: (p, shine) => (
    <g>
      {[
        [80, 112, -14, 1],
        [132, 128, 16, 0.8],
      ].map(([x, y, r, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
          <path d="M0-30c26 0 40 20 40 42S22 50 0 50-40 34-40 12-26-30 0-30z" fill={p.base} />
          <path d="M-24 34c10 10 38 10 48 0" stroke={p.light} strokeWidth="3" fill="none" opacity="0.6" />
          <path d="M0-30c26 0 40 20 40 42S22 50 0 50-40 34-40 12-26-30 0-30z" fill={shine} />
          <path d="M-36-12c8-24 24-34 36-34s28 10 36 34c-10-8-22-10-36-10s-26 2-36 10z" fill={p.accent} />
          <path d="M-30-14l8-18M-10-20l2-22M10-20l6-20M28-14l8-16" stroke={p.deep} strokeWidth="1.4" opacity="0.5" />
        </g>
      ))}
    </g>
  ),
  "coffee-bean": (p, shine) => (
    <g>
      {[
        [80, 92, -30, 1.15],
        [126, 128, 24, 1],
        [70, 150, 70, 0.7],
      ].map(([x, y, r, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
          <ellipse rx="26" ry="36" fill={p.base} />
          <path d="M2-32c-10 14 10 22 0 32s-12 20-2 32" stroke={p.deep} strokeWidth="4" fill="none" strokeLinecap="round" />
          <ellipse rx="26" ry="36" fill={shine} />
        </g>
      ))}
    </g>
  ),
  lemon: (p, shine) => (
    <g>
      <path d="M44 96c0-30 26-50 56-50 26 0 46 14 54 34 6 2 10 8 8 14-2 4-6 6-10 6-6 26-28 44-56 44-30 0-52-18-52-48z" fill={p.base} transform="rotate(-10 100 100)" />
      <path d="M44 96c0-30 26-50 56-50 26 0 46 14 54 34" fill="none" stroke={p.light} strokeWidth="3" opacity="0.6" transform="rotate(-10 100 100)" />
      <path d="M44 96c0-30 26-50 56-50 26 0 46 14 54 34 6 2 10 8 8 14-2 4-6 6-10 6-6 26-28 44-56 44-30 0-52-18-52-48z" fill={shine} transform="rotate(-10 100 100)" />
      <g transform="translate(140 148)">
        <circle r="30" fill={p.light} />
        <circle r="26" fill={p.accent} opacity="0.35" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M0 0L-7-23A24 24 0 0 1 7-23z" transform={`rotate(${i * 45})`} fill={p.base} opacity="0.75" />
        ))}
        <circle r="3" fill={p.light} />
      </g>
      <path d="M118 44c6-10 18-14 28-10-6 8-16 12-28 10z" fill={p.accent} />
    </g>
  ),
  velvet: (p, shine) => (
    <g>
      <path d="M40 150V92l120-36v58z" fill={p.base} />
      <path d="M40 150l120-36v20L40 170z" fill={p.deep} />
      <path d="M40 120l120-36v8L40 128z" fill={p.light} />
      <path d="M40 92l120-36v6L40 98z" fill={p.light} />
      <path d="M40 150V92l120-36v58z" fill={shine} opacity="0.5" />
      {Array.from({ length: 16 }, (_, i) => (
        <circle key={i} cx={48 + ((i * 37) % 104)} cy={104 + ((i * 23) % 40) - (i * 37 % 104) * 0.3} r="1.6" fill={p.deep} opacity="0.5" />
      ))}
      <path d="M40 92c20-10 60-26 120-36-2-6-8-10-16-10-24 4-60 14-90 26-8 4-14 10-14 20z" fill={p.light} />
      <circle cx="132" cy="46" r="8" fill={p.accent} />
    </g>
  ),
};
