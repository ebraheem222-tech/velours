"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import type { CutPlan } from "@/lib/slice";
import { perform, type Act, type Cues, type Show } from "@/lib/turn";

/**
 * What moves while one of a product's pictures gives way to the next (lib/turn.ts moves it): the knife,
 * the piece on its server, or the glaze. It lies over the pictures, only for as long as it takes.
 */
export function Turn({ act, to, choice, plan, piece, rest, cues, onEnd }: {
  act: Act;
  /** The picture this turn leads to, and the one that is chosen by now. */
  to: string;
  choice: string;
  plan: CutPlan | null;
  /** What the cut-out piece shows, and what is written on the cake beside it. */
  piece: ReactNode;
  rest: ReactNode;
  cues: Cues;
  onEnd: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const show = useRef<Show | null>(null);
  const now = useRef({ cues, onEnd });
  useEffect(() => {
    now.current = { cues, onEnd };
  });
  // One turn from beginning to end: it does not start over if the page is refreshed meanwhile.
  const what = useRef({ act, to, plan });
  useEffect(() => {
    if (!root.current) return;
    const s = perform(what.current, root.current, {
      wanted: () => now.current.cues.wanted(),
      loaded: (view) => now.current.cues.loaded(view),
      swap: (view) => now.current.cues.swap(view),
      drawn: (view) => now.current.cues.drawn(view),
    });
    show.current = s;
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      now.current.onEnd();
    };
    void s.finished.then(end);
    // Nobody is there to see the rest: the next picture is simply there when they come back.
    const away = () => {
      if (!document.hidden || over) return;
      s.stop();
      now.current.cues.swap(now.current.cues.wanted());
      end();
    };
    document.addEventListener("visibilitychange", away);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", away);
      s.stop();
    };
  }, []);
  const chosen = useRef(to);
  useEffect(() => {
    if (choice === chosen.current) return;
    chosen.current = choice;
    show.current?.hurry();
  }, [choice]);

  return (
    <div ref={root} className="turn" data-act={act} aria-hidden="true">
      {act !== "pour" && plan ? <Cutting plan={plan} piece={piece} rest={rest} withKnife={act === "cut"} /> : <Glaze />}
    </div>
  );
}

const box = { viewBox: "0 0 100 100", preserveAspectRatio: "none" } as const;

function Cutting({ plan, piece, rest, withKnife }: { plan: CutPlan; piece: ReactNode; rest: ReactNode; withKnife: boolean }) {
  const id = `turn-${useId().replace(/:/g, "")}`;
  const about = { transformOrigin: `${plan.foot[0]}% ${plan.foot[1]}%` };
  return (
    <>
      {rest ? (
        <div className="turn-rest" style={{ clipPath: plan.rest }}>
          {rest}
        </div>
      ) : null}
      <svg className="turn-art turn-seams" {...box}>
        {plan.cuts.map((c, i) => (
          <g key={i}>
            <path className="turn-seam" d={c.seam} pathLength={1} />
          </g>
        ))}
      </svg>
      <div className="turn-way" style={about}>
        <svg className="turn-art turn-server" {...box} style={about}>
          <defs>
            <linearGradient id={`${id}s`} x1="0" x2="1" y1="0" y2=".35">
              <stop offset="0" stopColor="#f7f3f1" />
              <stop offset=".35" stopColor="#b9b2b1" />
              <stop offset=".55" stopColor="#fff" />
              <stop offset="1" stopColor="#8f8787" />
            </linearGradient>
          </defs>
          <path d={plan.server.blade} fill={`url(#${id}s)`} stroke="#fff" strokeWidth=".35" />
          <path d={plan.server.neck} fill={`url(#${id}s)`} stroke="#8f8787" strokeWidth=".15" />
          <path d={plan.server.handle} className="turn-grip" />
          <path d={plan.server.gleam} className="turn-gleam" />
          <path d={plan.server.collar} className="turn-bolster" />
        </svg>
        <div className="turn-piece" style={{ clipPath: plan.outline }}>
          {piece}
        </div>
      </div>
      {withKnife ? (
        <svg className="turn-art" {...box}>
          <defs>
            {plan.cuts.map((c, i) => (
              <g key={i}>
                <clipPath id={`${id}c${i}`}>
                  <path d={c.seen} clipRule="evenodd" />
                </clipPath>
                <linearGradient id={`${id}b${i}`} gradientUnits="userSpaceOnUse" x1={c.shine[0][0]} y1={c.shine[0][1]} x2={c.shine[1][0]} y2={c.shine[1][1]}>
                  <stop offset="0" stopColor="#8d8788" />
                  <stop offset=".16" stopColor="#d9d4d3" />
                  <stop offset=".42" stopColor="#fdfcfb" />
                  <stop offset=".6" stopColor="#c3bdbd" />
                  <stop offset="1" stopColor="#e9e5e4" />
                </linearGradient>
              </g>
            ))}
          </defs>
          {plan.cuts.map((c, i) => (
            <g key={i} clipPath={`url(#${id}c${i})`}>
              <g className="turn-knife">
                <path d={c.blade} fill={`url(#${id}b${i})`} stroke="#6f6768" strokeWidth=".18" strokeLinejoin="round" />
                <path d={c.bevel} fill="#fff" opacity=".75" />
                <path d={c.handle} className="turn-grip" />
                <path d={c.gleam} className="turn-gleam" />
                <path d={c.bolster} className="turn-bolster" />
              </g>
            </g>
          ))}
          {CRUMBS.map(([along, side, size], i) => {
            const [top, rim] = plan.cuts[side]!.edge;
            return (
              <g key={i} transform={`translate(${r(top[0] + (rim[0] - top[0]) * along)} ${r(top[1] + (rim[1] - top[1]) * along)})`}>
                <path className="turn-crumb" data-side={side} d={`M${-size} ${-size * 0.3}L${-size * 0.2} ${-size}L${size} ${-size * 0.5}L${size * 0.7} ${size * 0.7}L${-size * 0.5} ${size * 0.8}Z`} fill={plan.crumbs[i % plan.crumbs.length]} />
              </g>
            );
          })}
        </svg>
      ) : null}
    </>
  );
}

/** Where crumbs jump up: how far along the cut, which of the two, and their size. */
const CRUMBS = [
  [0.28, 0, 0.7],
  [0.45, 0, 1],
  [0.6, 0, 0.6],
  [0.74, 0, 0.9],
  [0.9, 0, 0.65],
  [0.32, 1, 0.9],
  [0.48, 1, 0.6],
  [0.62, 1, 1],
  [0.78, 1, 0.7],
  [0.92, 1, 0.85],
] as const;

/* ——— Glaze ———
   A sheet of glaze in units of the picture's width: below, an edge with fingers running ahead of it;
   above, where it has run off, soft waves and a few drops that come after it. Two coats, the deeper one
   first and last. */

type Run = readonly [x: number, width: number, length: number];
const CREST = 30;
const FINGERS = 40;
const COATS: { name: string; body: number; over: number; fingers: Run[]; waves: Run[]; drops: Run[] }[] = [
  {
    name: "back",
    body: 128,
    over: 12,
    fingers: [[8, 8, 27], [20, 6, 16], [31.5, 7.5, 34], [43, 5.5, 20], [54.5, 8, 30], [66, 6, 37], [77, 7.5, 18], [88, 6.5, 31], [99, 7, 14]],
    waves: [[10, 11, 8], [33, 8, 4], [55, 12, 10], [88, 11, 9]],
    drops: [[21, 2.8, 9], [42, 2.2, 5], [70, 3.4, 13], [80, 2.2, 7]],
  },
  {
    name: "front",
    body: 112,
    over: 6,
    fingers: [[3, 6.5, 18], [14, 8.5, 31], [25.5, 5.5, 12], [36.5, 8, 25], [48, 6, 36], [59.5, 9, 16], [71, 5.5, 28], [82, 8.5, 21], [94, 7, 34]],
    waves: [[-2, 9, 6], [24, 10, 7], [44, 7, 3], [71, 13, 9], [101, 8, 4]],
    drops: [[10, 3, 12], [34, 3.6, 10], [52, 2.6, 15], [87, 3.2, 12]],
  },
];

/** Where the light lies on the sheet: soft tall patches, bright or deep. */
const LIGHT: [x: number, y: number, rx: number, ry: number, kind: "hi" | "lo" | "white"][] = [
  [12, 0.62, 7, 0.4, "hi"],
  [22, 0.4, 6, 0.34, "lo"],
  [38, 0.7, 8, 0.32, "hi"],
  [36, 0.3, 2.6, 0.26, "white"],
  [55, 0.45, 8, 0.4, "lo"],
  [66, 0.6, 6, 0.4, "hi"],
  [70, 0.66, 2, 0.2, "white"],
  [84, 0.35, 8, 0.34, "hi"],
  [94, 0.68, 6, 0.3, "lo"],
];

/** Sugar strewn on the front coat: place, turn and tone. */
const STREWN = [8, 19, 33, 45, 57, 68, 80, 91, 13, 27, 40, 63, 74, 87, 5, 22, 51, 60, 71, 84, 95, 36].map((x, i) => ({ x, y: 0.08 + ((i * 0.37) % 0.86), turn: (i * 67) % 180, tone: i % 3 }));

const r = (v: number) => Math.round(v * 100) / 100;

/** A soft line through points (Catmull-Rom), as the rest of an SVG path after its first point. */
function soft(points: [number, number][]): string {
  let out = "";
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(points.length - 1, i + 2)]!];
    out += `C${r(p1[0] + (p2[0] - p0[0]) / 6)} ${r(p1[1] + (p2[1] - p0[1]) / 6)} ${r(p2[0] - (p3[0] - p1[0]) / 6)} ${r(p2[1] - (p3[1] - p1[1]) / 6)} ${r(p2[0])} ${r(p2[1])}`;
  }
  return out;
}

const hill = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2));
const xs = Array.from({ length: 70 }, (_, i) => -2 + i * 1.507);

/** A finger of glaze: straight, a little thinner below its root, and a heavy drop at the end. Then its lit and its shaded side. */
function finger([, w, len]: Run): { body: string; shade: string; light: string } {
  const h = w / 2;
  const thin = h * 0.68;
  const drop = `${r(len - h * 1.8)}`;
  return {
    body: `M${-h} -9C${-h} ${r(len * 0.12)} ${r(-thin)} ${r(len * 0.22)} ${r(-thin)} ${r(len * 0.55)}C${r(-thin)} ${r(len * 0.76)} ${-h} ${drop} ${-h} ${r(len - h)}C${-h} ${r(len - h * 0.42)} ${r(-h * 0.56)} ${len} 0 ${len}C${r(h * 0.56)} ${len} ${h} ${r(len - h * 0.42)} ${h} ${r(len - h)}C${h} ${drop} ${r(thin)} ${r(len * 0.76)} ${r(thin)} ${r(len * 0.55)}C${r(thin)} ${r(len * 0.22)} ${h} ${r(len * 0.12)} ${h} -9Z`,
    shade: `M${r(thin)} ${r(len * 0.18)}C${r(thin)} ${r(len * 0.76)} ${h} ${drop} ${h} ${r(len - h)}C${h} ${r(len - h * 0.42)} ${r(h * 0.56)} ${len} 0 ${len}C${r(-h * 0.5)} ${len} ${r(-h * 0.85)} ${r(len - h * 0.3)} ${r(-h * 0.95)} ${r(len - h * 0.75)}C${r(-h * 0.5)} ${r(len - h * 0.2)} ${r(h * 0.42)} ${r(len - h * 0.3)} ${r(h * 0.45)} ${r(len - h)}C${r(h * 0.48)} ${drop} ${r(thin * 0.45)} ${r(len * 0.7)} ${r(thin)} ${r(len * 0.18)}Z`,
    light: `M${r(-thin * 0.5)} ${r(len * 0.1)}C${r(-thin * 0.7)} ${r(len * 0.4)} ${r(-thin * 0.72)} ${r(len * 0.6)} ${r(-h * 0.62)} ${r(len - h * 1.25)}C${r(-thin * 0.36)} ${r(len * 0.62)} ${r(-thin * 0.36)} ${r(len * 0.4)} ${r(-thin * 0.5)} ${r(len * 0.1)}Z`,
  };
}

function Glaze() {
  const id = `glaze-${useId().replace(/:/g, "")}`;
  return (
    <>
      {COATS.map((coat) => {
        const all = CREST + coat.body + FINGERS;
        const foot = CREST + coat.body;
        const low = xs.map((x): [number, number] => [r(x), r(foot + coat.fingers.reduce((sum, [at, w]) => sum + w * 0.62 * hill(x, at, w * 0.66), 0))]);
        const high = xs.map((x): [number, number] => [r(x), r(CREST + 2 + Math.sin(x / 8) * 1.4 - coat.waves.reduce((sum, [at, w, up]) => sum + up * hill(x, at, w), 0))]);
        const share = (y: number) => String(r((y / all) * 100));
        const edge = `M${low[0]!.join(" ")}${soft(low)}`;
        const back = [...high].reverse();
        return (
          <svg
            key={coat.name}
            className={`turn-coat turn-coat-${coat.name}`}
            viewBox={`0 0 100 ${all}`}
            style={{ "--tall": all / 100 } as CSSProperties}
            data-above={share(-foot - 7)}
            data-over={share(-CREST - coat.over)}
            data-below={share(102)}
          >
            <defs>
              {(["hi", "lo", "white"] as const).map((kind) => (
                <radialGradient key={kind} id={`${id}${coat.name}${kind}`}>
                  <stop offset="0" className={`turn-${kind}`} />
                  <stop offset="1" className={`turn-${kind}`} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
            {coat.drops.map(([x, w, len], i) => (
              <g key={i} transform={`translate(${x} ${CREST - 4})`}>
                <g className="turn-drop" data-len={len + 12}>
                  <path className="turn-body" d={`M0 ${-w * 2.6}C${r(w * 0.2)} ${r(-w * 1.2)} ${r(w * 0.62)} ${r(-w * 0.7)} ${r(w * 0.62)} 0A${r(w * 0.62)} ${r(w * 0.62)} 0 0 1 ${r(-w * 0.62)} 0C${r(-w * 0.62)} ${r(-w * 0.7)} ${r(-w * 0.2)} ${r(-w * 1.2)} 0 ${-w * 2.6}Z`} />
                  <ellipse className="turn-glint" cx={r(-w * 0.2)} cy={r(-w * 0.1)} rx={r(w * 0.13)} ry={r(w * 0.24)} />
                </g>
              </g>
            ))}
            {coat.fingers.map((f, i) => {
              const { body, shade, light } = finger(f);
              return (
                <g key={i} transform={`translate(${f[0]} ${r(foot + f[1] * 0.45)})`}>
                  <g className="turn-finger" data-len={f[2]}>
                    <path d={body} className="turn-body" />
                    <path d={shade} className="turn-shade" />
                    <path d={light} className="turn-gloss" />
                    <ellipse cx={r(-f[1] * 0.2)} cy={r(f[2] - f[1] * 0.56)} rx={r(f[1] * 0.1)} ry={r(f[1] * 0.18)} className="turn-glint" />
                  </g>
                </g>
              );
            })}
            <path className="turn-body" d={`${edge}L${back[0]!.join(" ")}${soft(back)}Z`} />
            {LIGHT.map(([x, y, rx, ry, kind], i) => (
              <ellipse key={i} cx={coat.name === "front" ? x : 100 - x} cy={r(CREST + 8 + (coat.body - 14) * y)} rx={rx} ry={r(Math.min(ry, y - 0.02, 0.98 - y) * coat.body)} fill={`url(#${id}${coat.name}${kind})`} className={`turn-light-${kind}`} />
            ))}
            <path d={`M${high[0]!.join(" ")}${soft(high)}`} className="turn-rim" transform="translate(0 .9)" />
            {coat.name === "front" ? STREWN.map((s, i) => <rect key={i} x="-1.4" y="-.42" width="2.8" height=".84" rx=".42" className="turn-strewn" data-tone={s.tone} transform={`translate(${s.x} ${r(CREST + 10 + s.y * (coat.body - 14))}) rotate(${s.turn})`} />) : null}
          </svg>
        );
      })}
      <span className="turn-wait">
        <span className="spinner" />
      </span>
    </>
  );
}
