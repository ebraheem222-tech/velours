import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { gridGeometry, seeded } from "./geometry";

/*
 * The shapes of decorations: berries, piped cream, chocolate, flowers. Each one stands on y = 0 and
 * is about 1 wide from its middle to its edge; the cake scales it. Colours that belong to the shape
 * (a strawberry's seeds, a toasted ridge) are painted onto its corners.
 */

let detail = 1;
const cache = new Map<string, THREE.BufferGeometry>();

/** Finer shapes for pictures (2); the live 3D uses 1. Call before anything is drawn. */
export function setGarnishDetail(d: number): void {
  if (d !== detail) cache.clear();
  detail = d;
}

/** How fine shapes are drawn now. */
export const garnishDetail = () => detail;

const n = (x: number) => Math.round(x * detail);

function once(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = cache.get(key);
  if (hit) return hit;
  const g = make();
  g.computeBoundingSphere();
  cache.set(key, g);
  return g;
}

const C = (hex: string) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;

/** Gives every corner of a shape one colour, so differently coloured parts can be one mesh. */
function paint(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const count = g.attributes.position!.count;
  const c = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.set([color.r, color.g, color.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map((p) => (p.index ? p : indexed(p))))!;
}

function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
  return g;
}

/** Repeatable smooth noise on a sphere's direction, for irregular lumps. */
function lump(x: number, y: number, z: number, k: number): number {
  return 0.5 * Math.sin(x * 2.3 + k) * Math.cos(y * 2.9 - k * 1.3) + 0.3 * Math.sin(z * 4.1 + x * 1.7 + k * 2.1) + 0.2 * Math.cos(y * 6.1 + z * 3.3 + k);
}

/** A raspberry (or, darker, a blackberry): drupelets packed around a thimble shape. */
export function berryGeometry(): THREE.BufferGeometry {
  return once("berry", () => {
    const r = seeded(11);
    const parts: THREE.BufferGeometry[] = [];
    const rows = 7;
    for (let j = 0; j < rows; j++) {
      const t = j / (rows - 1);
      const y = 0.2 + t * 1.02;
      const ring = j === rows - 1 ? 0 : 0.76 * Math.sqrt(1 - (t * 0.98) ** 2.6) + 0.02;
      const count = j === rows - 1 ? 1 : Math.max(4, Math.round((TAU * ring) / 0.37));
      for (let i = 0; i < count; i++) {
        const a = ((i + (j % 2) * 0.5) / count) * TAU + r() * 0.12;
        const s = new THREE.SphereGeometry(0.235 * (0.92 + r() * 0.16), n(8), n(6));
        s.scale(1, 1.06, 1);
        s.translate(Math.cos(a) * ring, y + r() * 0.04, Math.sin(a) * ring);
        parts.push(paint(s, C("#ffffff").multiplyScalar(0.86 + r() * 0.14)));
      }
    }
    const core = new THREE.SphereGeometry(0.72, n(12), n(8));
    core.scale(1, 0.85, 1);
    core.translate(0, 0.62, 0);
    parts.push(paint(core, C("#b0a0a0")));
    return merge(parts);
  });
}

const STRAWBERRY_H = 2.15;
/** Half-width of a strawberry at height t (0 at the tip, 1 at the leaves). */
function strawberryWidth(t: number): number {
  return Math.sin(Math.PI * Math.min(1, t ** 0.62 * 0.8 + 0.0001)) ** 0.8 * (0.94 + 0.1 * t) * (t > 0.9 ? Math.sqrt(Math.max(0, 1 - ((t - 0.9) / 0.1) ** 2)) : 1);
}

function strawberrySeeds() {
  const out: { a: number; t: number }[] = [];
  for (let j = 0; j < 9; j++) {
    const t = 0.1 + (j / 9) * 0.82;
    const count = Math.max(4, Math.round(strawberryWidth(t) * 11));
    for (let i = 0; i < count; i++) out.push({ a: ((i + (j % 2) * 0.5) / count) * TAU, t });
  }
  return out;
}

function strawberrySkin(from: number, to: number, wrap: boolean): THREE.BufferGeometry[] {
  const seeds = strawberrySeeds();
  const red = C("#c3101f");
  const pale = C("#e9563f");
  const skin = gridGeometry(
    n(36),
    n(26),
    (u, v) => {
      const a = from + (to - from) * (1 - u);
      let w = strawberryWidth(v);
      for (const s of seeds) {
        let da = Math.abs(a - s.a) % TAU;
        if (da > Math.PI) da = TAU - da;
        const d2 = (da * w) ** 2 + ((v - s.t) * STRAWBERRY_H) ** 2;
        if (d2 < 0.05) w -= 0.045 * Math.exp(-d2 / 0.006);
      }
      return [Math.cos(a) * w, v * STRAWBERRY_H, Math.sin(a) * w * 0.94];
    },
    { wrap, color: (_, v) => mix(red, pale, step(0.82, 1, v) * 0.75) },
  );
  const achenes = seeds
    .filter((s) => wrap || (s.a > from + 0.1 && s.a < to - 0.1))
    .map((s) => {
      const w = strawberryWidth(s.t) - 0.02;
      const g = new THREE.SphereGeometry(0.037, n(5), n(4));
      g.scale(0.5, 1.5, 0.8);
      g.rotateY(-s.a);
      g.translate(Math.cos(s.a) * w, s.t * STRAWBERRY_H, Math.sin(s.a) * w * 0.94);
      return paint(g, C("#e3b04a"));
    });
  return [skin, ...achenes];
}

/** A whole strawberry with its leaves, tip down and centred on the origin, so it can be laid on its side. */
export function strawberryGeometry(): THREE.BufferGeometry {
  return once("strawberry", () => {
    const parts = strawberrySkin(0, TAU, true);
    for (let i = 0; i < 8; i++) {
      const leaf = gridGeometry(
        4,
        n(6),
        (u, v) => {
          const w = Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.08)) * 0.2;
          return [(u - 0.5) * 2 * w, 0.05 + 0.14 * Math.sin(v * 2.6) - 0.1 * Math.abs(u - 0.5), v * 0.92];
        },
        { color: (u, v) => mix(C("#4f8a2e"), C("#2f6422"), v * 0.6 + Math.abs(u - 0.5) * 0.5) },
      );
      leaf.rotateY((i / 8) * TAU + (i % 2) * 0.15);
      leaf.translate(0, STRAWBERRY_H * 0.955, 0);
      parts.push(leaf);
    }
    const stem = new THREE.CylinderGeometry(0.045, 0.06, 0.32, 6);
    stem.translate(0.03, STRAWBERRY_H + 0.16, 0);
    parts.push(paint(stem, C("#6f9a45")));
    return merge(parts).translate(0, -STRAWBERRY_H / 2, 0);
  });
}

/** Half a strawberry, its cut face towards +z. */
export function strawberryHalfGeometry(): THREE.BufferGeometry {
  return once("strawberry-half", () => {
    const parts = strawberrySkin(Math.PI, TAU, false);
    const rim = C("#b80f1c");
    const flesh = C("#e0373a");
    const pale = C("#f6a596");
    const heart = C("#fbe6da");
    const face = gridGeometry(
      n(40),
      n(52),
      (u, v) => [(u - 0.5) * 2 * strawberryWidth(v), v * STRAWBERRY_H, 0.03 * Math.sin(u * Math.PI) - 0.02 * Math.exp(-(((u - 0.5) / 0.05) ** 2)) * step(0.35, 0.6, v)],
      {
        color: (u, v) => {
          // From the skin inwards: red, flesh with fine pale threads, and a small white heart.
          const s = u - 0.5;
          const d = Math.abs(s) * 2;
          const reach = Math.hypot(s * 2.1, (v - 0.6) * 1.25);
          const threads = Math.max(0, Math.sin(Math.atan2(v - 0.6, s) * 22)) ** 4 * step(0.16, 0.3, reach) * step(0.9, 0.55, reach);
          const body = mix(mix(rim, flesh, step(1, 0.82, d)), pale, step(0.62, 0.12, reach) * 0.75 + threads * 0.4);
          return mix(body, heart, step(0.2, 0.07, Math.hypot(s * 2.6, (v - 0.62) * 0.8)));
        },
      },
    );
    return merge([...parts, face]).translate(0, -STRAWBERRY_H / 2, 0);
  });
}

/** A blueberry with its little crown. */
export function blueberryGeometry(): THREE.BufferGeometry {
  return once("blueberry", () =>
    gridGeometry(
      n(26),
      n(24),
      (u, v) => {
        const a = (1 - u) * TAU;
        const p = Math.PI * (1 - v);
        const crown = p < 0.62 ? Math.exp(-(((p - 0.36) / 0.1) ** 2)) * (0.1 + 0.07 * Math.cos(a * 5)) - step(0.36, 0.1, p) * 0.12 : 0;
        const s = Math.sin(p);
        return [Math.cos(a) * s, 0.9 + Math.cos(p) * 0.9 + crown, Math.sin(a) * s];
      },
      { wrap: true, color: (u, v) => mix(mix(C("#2a2d55"), C("#5c669c"), 0.5 + 0.5 * lump(Math.cos(u * TAU) * 2, v * 3, Math.sin(u * TAU) * 2, 4)), C("#171832"), step(0.86, 0.95, v)) },
    ),
  );
}

/** A glossy cherry on its stem. */
export function cherryGeometry(): THREE.BufferGeometry {
  return once("cherry", () =>
    paint(
      gridGeometry(
        n(28),
        n(20),
        (u, v) => {
          const a = (1 - u) * TAU;
          const p = Math.PI * (1 - v);
          const s = Math.sin(p) * (1 + 0.035 * Math.cos(a));
          return [Math.cos(a) * s, 0.92 + Math.cos(p) * 0.92 - 0.2 * Math.exp(-((p / 0.35) ** 2)), Math.sin(a) * s];
        },
        { wrap: true },
      ),
      C("#ffffff"),
    ),
  );
}

export function cherryStemGeometry(): THREE.BufferGeometry {
  return once("cherry-stem", () => {
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.55, 0), new THREE.Vector3(0.12, 2.2, 0.05), new THREE.Vector3(0.42, 2.9, 0.12), new THREE.Vector3(0.95, 3.4, 0.16)]);
    const g = new THREE.TubeGeometry(path, n(16), 0.045, n(6), false);
    const tip = new THREE.SphereGeometry(0.08, 8, 6);
    tip.translate(0.95, 3.4, 0.16);
    return merge([g, tip]);
  });
}

/** Cream piped through a star nozzle: ridges that turn as they rise to a soft tip. `toast` browns the ridges. */
export function kissGeometry(toast = false): THREE.BufferGeometry {
  return once(`kiss-${toast}`, () => {
    const lobes = 8;
    const ridge = (u: number, v: number) => Math.abs(Math.cos((lobes / 2) * (u * TAU + v * 2.4)));
    return gridGeometry(
      n(64),
      n(26),
      (u, v) => {
        const a = (1 - u) * TAU;
        const body = v < 0.16 ? 0.9 + 0.1 * Math.sin((v / 0.16) * (Math.PI / 2)) : Math.max(0, 1 - ((v - 0.16) / 0.84) ** 1.25) ** 0.95;
        const r = body * (0.78 + 0.22 * ridge(u, v) ** 0.8);
        const lean = 0.12 * Math.max(0, v - 0.7) ** 1.4;
        return [Math.cos(a) * r + lean, v ** 0.94 * 1.42, Math.sin(a) * r];
      },
      { wrap: true, color: toast ? (u, v) => mix(C("#fdf6ea"), C("#b5641f"), step(0.45, 1, ridge(u, v)) * (0.25 + 0.75 * step(0.2, 0.75, v)) * 0.85) : undefined },
    );
  });
}

/** A tall swirl of icing, as on a cupcake: a star-shaped rope wound into a cone. */
export function swirlGeometry(): THREE.BufferGeometry {
  return once("swirl", () => {
    const turns = 3.3;
    const along = n(150);
    return gridGeometry(n(42), along, (u, v) => {
      const a = v * turns * TAU;
      const rope = 0.46 * (1 - 0.72 * v) * (v > 0.94 ? Math.sqrt(Math.max(0, 1 - ((v - 0.94) / 0.06) ** 2)) : 1) * (v < 0.02 ? v / 0.02 : 1);
      const ring = 0.64 * (1 - v) ** 0.9;
      const y = 0.3 + v * 1.45;
      const b = u * TAU;
      const star = rope * (0.84 + 0.16 * Math.cos(b * 7 + a * 1.2));
      const out = ring + Math.cos(b) * star;
      return [Math.cos(a) * out, y + Math.sin(b) * star * 0.95, Math.sin(a) * out];
    }, { wrap: true });
  });
}

/** The two shells of a macaron, with their ruffled feet. */
export function macaronShellsGeometry(): THREE.BufferGeometry {
  return once("macaron-shells", () => {
    const shell = () =>
      gridGeometry(
        n(72),
        n(26),
        (u, v) => {
          const a = (1 - u) * TAU;
          const c = Math.cos(a);
          const s = Math.sin(a);
          if (v < 0.3) {
            // The foot: a frilly band of little bubbles.
            const t = v / 0.3;
            const frill = 0.035 * Math.sin(a * 37 + t * 9) * Math.sin(t * Math.PI) + 0.025 * Math.sin(a * 61 - t * 17) + 0.02 * lump(c * 4, t * 6, s * 4, 3);
            const r = 0.94 + 0.07 * Math.sin(t * Math.PI) + frill;
            return [c * r, t * 0.2, s * r];
          }
          const t = (v - 0.3) / 0.7;
          const r = t < 1 ? Math.cos((t * Math.PI) / 2) ** 0.62 : 0;
          return [c * r * 0.985, 0.2 + Math.sin((t * Math.PI) / 2) ** 1.05 * 0.42, s * r * 0.985];
        },
        { wrap: true },
      );
    const top = shell();
    top.translate(0, 0.84, 0);
    const bottom = shell();
    bottom.rotateX(Math.PI);
    bottom.translate(0, 0.62, 0);
    return merge([top, bottom]);
  });
}

export function macaronFillingGeometry(): THREE.BufferGeometry {
  return once("macaron-filling", () => {
    const g = gridGeometry(
      n(48),
      n(8),
      (u, v) => {
        const a = (1 - u) * TAU;
        const r = 0.88 + 0.06 * Math.sin(v * Math.PI) + 0.012 * Math.sin(a * 9);
        return [Math.cos(a) * r, 0.58 + v * 0.3, Math.sin(a) * r];
      },
      { wrap: true },
    );
    return g;
  });
}

/** A mint leaf, lying from the middle outwards along +z. */
export function leafGeometry(): THREE.BufferGeometry {
  return once("leaf", () =>
    gridGeometry(
      n(12),
      n(18),
      (u, v) => {
        const s = (u - 0.5) * 2;
        const w = Math.sin(Math.PI * Math.min(1, v ** 0.8 * 0.96 + 0.04)) ** 0.85 * 0.52 * (1 + 0.05 * Math.sin(v * 46) * Math.abs(s));
        const vein = 0.035 * Math.abs(Math.sin((v * 7 - Math.abs(s) * 2) * Math.PI));
        return [s * w, 0.06 + 0.26 * Math.abs(s) * w * 1.6 + 0.42 * v * v - 0.12 * v + vein * Math.abs(s), v * 1.9 - 0.2];
      },
      { color: (u, v) => mix(mix(C("#3f7d36"), C("#1f5426"), Math.abs(Math.sin((v * 7 - Math.abs(u - 0.5) * 4) * Math.PI)) * 0.7), C("#86b568"), step(0.1, 0, Math.abs(u - 0.5)) * 0.7) },
    ),
  );
}

/** A sugar blossom: five notched petals round a yellow heart. The petals take the cake's colour. */
export function blossomGeometry(): THREE.BufferGeometry {
  return once("blossom", () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 5; i++) {
        const k = ring === 0 ? 1 : 0.72;
        const p = gridGeometry(
          n(12),
          n(12),
          (u, v) => {
            const s = (u - 0.5) * 2;
            // Narrow where it is attached, round at the end, with a small notch.
            const w = (0.1 * (1 - v) + 0.54 * Math.max(0, 1 - Math.abs((v - 0.6) / (v > 0.6 ? 0.4 : 0.62)) ** 2.4) ** 0.5) * k;
            const tip = v * (1 - 0.07 * step(0.8, 1, v) * (1 - Math.abs(s)) ** 2);
            const frill = 0.05 * Math.sin(s * 7 + i) * v * v;
            return [s * w, (0.1 + ring * 0.12 + 0.55 * v ** 1.8 * (0.55 + ring * 0.5) + 0.2 * s * s * v + frill) * k, (0.08 + tip) * k];
          },
          { color: (_, v) => mix(C("#e0a9ae"), C("#ffffff"), step(0, 0.55, v)) },
        );
        p.rotateY(((i + ring * 0.5) / 5) * TAU);
        parts.push(p);
      }
    }
    const r = seeded(3);
    for (let i = 0; i < 16; i++) {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * 0.17;
      const s = new THREE.SphereGeometry(0.045, n(6), n(5));
      s.translate(Math.cos(a) * d, 0.3 + r() * 0.08, Math.sin(a) * d);
      parts.push(paint(s, C(i % 3 ? "#e9b23c" : "#f6d778")));
    }
    return merge(parts);
  });
}

/** A sugar rose: petals wrapped tightly in the middle, opening outwards. */
export function roseGeometry(): THREE.BufferGeometry {
  return once("rose", () => {
    const parts: THREE.BufferGeometry[] = [];
    const total = 17;
    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      const open = t ** 1.3;
      const r0 = 0.1 + 0.42 * t;
      const span = 1.7 - 0.5 * t;
      const tall = 0.78 - 0.22 * t;
      const p = gridGeometry(
        n(14),
        n(10),
        (u, v) => {
          const a = (u - 0.5) * span * (1 + 0.25 * v);
          const edge = 0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - (Math.abs(u - 0.5) * 1.98) ** 2.6));
          const rr = r0 * (0.55 + 0.45 * v) + open * 0.5 * v ** 2.2 + 0.05 * open * Math.sin(u * 9 + i) * v;
          return [Math.sin(a) * rr, 0.04 + tall * v * edge - open * 0.2 * v ** 5, Math.cos(a) * rr];
        },
        { color: (_, v) => mix(C("#d98f98"), C("#ffffff"), 0.25 + 0.75 * step(0.1, 0.9, v)) },
      );
      p.rotateY(i * 2.4);
      parts.push(p);
    }
    return merge(parts);
  });
}

/** A crumpled flake of gold leaf. */
export function flakeGeometry(): THREE.BufferGeometry {
  return once("flake", () =>
    gridGeometry(
      n(22),
      n(9),
      (u, v) => {
        const a = (1 - u) * TAU;
        const r = v * (0.75 + 0.3 * Math.sin(a * 3 + 1) * Math.cos(a * 2) + 0.16 * Math.sin(a * 9));
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r * 0.78;
        return [x, 0.1 + 0.16 * Math.sin(x * 5.3 + z * 2) * Math.cos(z * 6.1) + 0.14 * v * v, z];
      },
      { wrap: true },
    ),
  );
}

/** A thin roll of chocolate. */
export function curlGeometry(): THREE.BufferGeometry {
  return once("curl", () => {
    const roll = (inner: boolean) =>
      gridGeometry(n(40), n(10), (u, v) => {
        const a = u * TAU * 2.2;
        const r = 0.14 + 0.055 * (u * 2.2) + (inner ? -0.022 : 0) + 0.006 * Math.sin(v * 13 + u * 5);
        return [(v - 0.5) * 3.1 * (1 - 0.03 * Math.sin(u * 8)), 0.3 + Math.sin(a) * r, Math.cos(a) * r];
      });
    return merge([roll(false), roll(true)]);
  });
}

/** A tall, thin fan of chocolate with a curling edge. */
export function sailGeometry(): THREE.BufferGeometry {
  return once("sail", () => {
    const side = (off: number) =>
      gridGeometry(n(40), n(20), (u, v) => {
        const a = (u - 0.5) * 2.3;
        const h = v * (0.65 + 0.75 * Math.sin(Math.PI * (u * 0.75 + 0.12)) ** 1.5);
        const r = 1.05 + 0.2 * Math.sin(u * 6 + 0.6) * v + 0.16 * v * v + off;
        return [Math.sin(a) * r, h * 1.15, Math.cos(a) * r - 1.05];
      });
    return merge([side(0), side(-0.018)]);
  });
}

/** A thin feather of chocolate, standing on its quill. */
export function featherGeometry(): THREE.BufferGeometry {
  return once("feather", () =>
    gridGeometry(n(26), n(60), (u, v) => {
      const s = (u - 0.5) * 2;
      const w = Math.sin(Math.PI * Math.min(1, v ** 0.75 * 0.93 + 0.03)) ** 0.75 * 0.44;
      const barbs = 0.016 * Math.sin((v * 34 - Math.abs(s) * 5) * Math.PI) * Math.abs(s);
      const split = Math.abs(s) > 0.7 && Math.sin(v * 41 + s * 3) > 0.93 ? 0.8 : 1;
      return [s * w * split + 0.3 * v * v, v * 2.7 * (1 - 0.06 * v) - 0.05, 0.2 * s * s * w - 0.55 * v ** 2 + barbs + 0.03 * Math.exp(-((s / 0.12) ** 2))];
    }),
  );
}

/** An irregular piece: a chopped nut, a crumb, a shard of crunch. */
export function chipGeometry(k: 0 | 1 | 2): THREE.BufferGeometry {
  return once(`chip-${k}`, () => {
    const g = new THREE.IcosahedronGeometry(1, detail > 1 ? 2 : 1);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const m = 0.78 + 0.34 * lump(x * 1.6, y * 1.6, z * 1.6, 2 + k * 3.7);
      // A couple of knife cuts give flat faces.
      const cut = Math.min(1, 0.62 / Math.max(0.01, Math.abs(x * 0.7 + y * 0.5 + (k - 1) * z * 0.5)));
      p.setXYZ(i, x * m * cut, (y * m * cut + 0.55) * 0.85, z * m * cut);
    }
    g.computeVertexNormals();
    return indexed(g);
  });
}

/** Half a pistachio kernel: green, with its purple skin on the back. */
export function kernelGeometry(): THREE.BufferGeometry {
  return once("kernel", () =>
    gridGeometry(
      n(20),
      n(14),
      (u, v) => {
        const a = u * TAU;
        const p = Math.PI * (1 - v);
        return [Math.cos(p) * 1.15, 0.5 + Math.cos(a) * Math.sin(p) * 0.52, Math.sin(a) * Math.sin(p) * 0.6];
      },
      {
        wrap: true,
        // The papery skin clings to one side in streaks that run the length of the kernel.
        color: (u, v) => {
          const streaks = 0.5 + 0.5 * Math.sin(u * TAU * 9 + 2 * Math.sin(v * 5 + u * 7));
          const skin = step(0.2, 0.9, 0.5 + 0.5 * Math.cos(u * TAU)) * (0.45 + 0.55 * streaks) + 0.35 * step(0.86, 1, Math.abs(v - 0.5) * 2);
          return mix(mix(C("#a9bd58"), C("#8ba340"), streaks * 0.5), C("#7d4a55"), skin * 0.72);
        },
      },
    ),
  );
}

/** A roasted hazelnut or, darker and shinier, a glazed chestnut: a round nut with its pale scar. */
export function nutGeometry(chestnut = false): THREE.BufferGeometry {
  return once(`nut-${chestnut}`, () =>
    gridGeometry(
      n(28),
      n(20),
      (u, v) => {
        const a = (1 - u) * TAU;
        const p = Math.PI * (1 - v);
        const s = Math.sin(p);
        const groove = chestnut ? 1 : 1 + 0.012 * Math.sin(a * 14);
        return [Math.cos(a) * s * groove * (chestnut ? 1.08 : 1), 0.95 + Math.cos(p) * (p < 1 ? 1.12 - 0.12 * p : 0.95), Math.sin(a) * s * groove * (chestnut ? 0.82 : 1)];
      },
      { wrap: true, color: (u, v) => mix(mix(C(chestnut ? "#5a2613" : "#9a5f30"), C(chestnut ? "#7c3a1c" : "#c08650"), 0.5 + 0.22 * Math.sin(u * TAU * 14 + Math.sin(v * 9)) + 0.4 * lump(Math.cos(u * TAU) * 2, v * 5, Math.sin(u * TAU) * 2, 3)), C("#dcbd8d"), step(0.2, 0.13, v)) },
    ),
  );
}

/** A curled shaving of coconut. */
export function shavingGeometry(): THREE.BufferGeometry {
  return once("shaving", () =>
    gridGeometry(n(5), n(14), (u, v) => {
      const a = (v - 0.5) * 2.4;
      const w = (u - 0.5) * 0.34 * (1 - 0.5 * Math.abs(v - 0.5));
      return [Math.sin(a) * 0.85, 0.12 + 0.75 - Math.cos(a) * 0.75 + Math.abs(w) * 0.3, w + 0.2 * Math.sin(v * 5)];
    }),
  );
}

const CITRUS = {
  orange: { rind: "#e0600c", flesh: "#f58a1a", deep: "#e8640a", pith: "#fbe0b2" },
  lime: { rind: "#4f8f22", flesh: "#b4cf52", deep: "#8db23a", pith: "#eef3cf" },
  lemon: { rind: "#f2c21a", flesh: "#f9df62", deep: "#f0c63a", pith: "#fff6d2" },
};

/** A slice of citrus: rind, pith and ten segments. */
export function citrusGeometry(kind: keyof typeof CITRUS): THREE.BufferGeometry {
  return once(`citrus-${kind}`, () => {
    const [rind, flesh, deep, pith] = [C(CITRUS[kind].rind), C(CITRUS[kind].flesh), C(CITRUS[kind].deep), C(CITRUS[kind].pith)];
    const T = 0.16;
    const face = (up: boolean) =>
      gridGeometry(
        n(110),
        n(26),
        (u, v) => {
          const a = (up ? 1 - u : u) * TAU;
          const r = 0.985 * (1 - v) + 1e-4;
          const seg = Math.abs(Math.sin(a * 5));
          const puff = r < 0.84 && r > 0.08 ? 0.03 * step(0, 0.5, seg) : 0;
          return [Math.cos(a) * r, up ? T + puff : 0 - puff, Math.sin(a) * r];
        },
        {
          wrap: true,
          color: (u, v) => {
            const r = 1 - v;
            if (r > 0.95) return rind;
            if (r > 0.86) return mix(pith, rind, step(0.91, 0.95, r) * 0.5);
            const seg = Math.abs(Math.sin(u * TAU * 5)) * r;
            const cell = mix(flesh, deep, 0.5 + 0.5 * Math.sin(u * TAU * 70 + Math.sin(r * 22) * 3));
            return mix(pith, cell, step(0.05, 0.13, seg) * step(0.06, 0.12, r));
          },
        },
      );
    const side = paint(
      gridGeometry(n(80), n(6), (u, v) => {
        const a = (1 - u) * TAU;
        const r = 0.985 + 0.035 * Math.sin(v * Math.PI);
        return [Math.cos(a) * r, v * T, Math.sin(a) * r];
      }, { wrap: true }),
      rind,
    );
    return merge([face(true), face(false), side]);
  });
}

/** Half a fig, cut face up. */
export function figGeometry(): THREE.BufferGeometry {
  return once("fig", () => {
    const skin = gridGeometry(
      n(28),
      n(12),
      (u, v) => {
        const a = (1 - u) * TAU;
        const p = (v * Math.PI) / 2;
        const stretch = 1 + 0.45 * Math.max(0, Math.cos(a)) ** 3 * Math.sin(p);
        return [Math.cos(a) * Math.sin(p) * stretch, 0.8 - Math.cos(p) * 0.8, Math.sin(a) * Math.sin(p) * 0.92];
      },
      { wrap: true, color: (u, v) => mix(C("#3f1f3a"), C("#7a4a66"), 0.5 + 0.5 * Math.sin(u * TAU * 16 + v * 3)) },
    );
    const face = gridGeometry(
      n(60),
      n(16),
      (u, v) => {
        const a = (1 - u) * TAU;
        const r = 1 - v;
        const stretch = 1 + 0.45 * Math.max(0, Math.cos(a)) ** 3;
        return [Math.cos(a) * r * stretch, 0.8 + 0.025 * Math.sin(a * 23) * Math.sin(r * 19) * step(0.8, 0.6, r), Math.sin(a) * r * 0.92];
      },
      {
        wrap: true,
        color: (u, v) => {
          const r = 1 - v;
          if (r > 0.94) return C("#5a2d4a");
          if (r > 0.78) return mix(C("#f2dcc8"), C("#e9a8a0"), step(0.88, 0.78, r));
          return mix(C("#b5213c"), C("#f0b48c"), step(0.4, 0.95, 0.5 + 0.5 * Math.sin(u * TAU * 23) * Math.sin(r * 30)));
        },
      },
    );
    return merge([skin, face]);
  });
}

/** A birthday candle with a twisted stripe, and its wick. */
export function candleGeometry(): THREE.BufferGeometry {
  return once("candle", () => {
    const body = gridGeometry(
      n(20),
      n(60),
      (u, v) => {
        const a = (1 - u) * TAU;
        const r = v > 0.985 ? (1 - v) / 0.015 : 1;
        return [Math.cos(a) * r, v * 15, Math.sin(a) * r];
      },
      { wrap: true, color: (u, v) => mix(C("#ffffff"), C("#e58aa0"), step(0.42, 0.58, 0.5 + 0.5 * Math.sin((u * 2 + v * 7) * TAU))) },
    );
    const wick = new THREE.CylinderGeometry(0.12, 0.12, 1.2, 6);
    wick.translate(0, 15.5, 0);
    return merge([body, paint(wick, C("#3a2a22"))]);
  });
}

export function flameGeometry(): THREE.BufferGeometry {
  return once("flame", () =>
    gridGeometry(n(16), n(14), (u, v) => {
      const a = (1 - u) * TAU;
      const r = Math.sin(Math.PI * v ** 0.62) * 0.95;
      return [Math.cos(a) * r, 16 + v * 4.4, Math.sin(a) * r];
    }, { wrap: true }),
  );
}

/** A broken piece of amber caramel, standing on its edge. */
export function shardGeometry(): THREE.BufferGeometry {
  return once("shard", () => {
    const s = new THREE.Shape();
    s.moveTo(-0.7, 0);
    s.lineTo(0.75, 0);
    s.lineTo(0.95, 0.9);
    s.lineTo(0.3, 2.7);
    s.lineTo(-0.15, 2.1);
    s.lineTo(-0.85, 1.7);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
    return indexed(g);
  });
}

/** A roasted coffee bean, its crease on top. */
export function beanGeometry(): THREE.BufferGeometry {
  return once("bean", () =>
    gridGeometry(
      n(48),
      n(30),
      (u, v) => {
        const a = (1 - u) * TAU;
        const p = Math.PI * (1 - v);
        const x = Math.sin(p) * Math.cos(a);
        const z = Math.sin(p) * Math.sin(a) * 0.7;
        const y = Math.cos(p);
        const crease = y > 0 ? 0.2 * Math.exp(-(((z + 0.06 * Math.sin(x * 3)) / 0.055) ** 2)) * Math.max(0, 1 - Math.abs(x) ** 6) : 0;
        return [x, 0.42 + (y > 0 ? y * 0.32 : y * 0.42) - crease, z];
      },
      { wrap: true, color: (u, v) => mix(C("#3d2012"), C("#57301b"), 0.5 + 0.5 * lump(u * 6, v * 5, u * 3, 2)) },
    ),
  );
}

/** A broken corner of a chocolate bar: two squares by two, each with a bevelled face. */
export function barGeometry(): THREE.BufferGeometry {
  return once("bar", () => {
    const parts: THREE.BufferGeometry[] = [];
    const slab = new THREE.Shape();
    slab.moveTo(-1, -1);
    slab.lineTo(1, -1);
    slab.lineTo(1, 0.94);
    slab.lineTo(0.55, 1.02);
    slab.lineTo(0.2, 0.93);
    slab.lineTo(-0.3, 1.04);
    slab.lineTo(-0.7, 0.96);
    slab.lineTo(-1, 1);
    const g = new THREE.ExtrudeGeometry(slab, { depth: 0.2, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2);
    parts.push(indexed(g));
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
      const face = gridGeometry(16, 5, (u, v) => {
        // A pillow with straight sides: from the base up the bevel to a flat top.
        const a = (1 - u) * TAU + Math.PI / 4;
        const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        const r = [0.46, 0.45, 0.36, 0.34, 0.001, 0.0001][Math.round(v * 5)]!;
        const y = [0, 0.02, 0.13, 0.14, 0.14, 0.14][Math.round(v * 5)]!;
        return [x + Math.cos(a) * k * r, 0.21 + y, z + Math.sin(a) * k * r];
      }, { wrap: true });
      parts.push(toFlat(face));
    }
    return merge(parts);
  });
}

/** Gives every face its own direction, for shapes with crisp edges. */
function toFlat(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  return indexed(f);
}

/** A soft cube with rounded edges: caramels, pieces of sponge. */
export function cubeGeometry(round = 0.16): THREE.BufferGeometry {
  return once(`cube-${round}`, () => {
    const g = new THREE.BoxGeometry(2, 2, 2, n(12), n(12), n(12));
    const p = g.attributes.position!;
    const N = g.attributes.normal!;
    const q = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i);
      c.copy(q).clampScalar(-1 + round, 1 - round);
      q.sub(c).normalize();
      N.setXYZ(i, q.x, q.y, q.z);
      c.addScaledVector(q, round);
      p.setXYZ(i, c.x, c.y + 1, c.z);
    }
    return g;
  });
}

/** A dried vanilla pod, curved, with its hooked end. */
export function podGeometry(): THREE.BufferGeometry {
  return once("pod", () => {
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(-3, 0.16, 0.5), new THREE.Vector3(-1.6, 0.14, 0.05), new THREE.Vector3(0, 0.12, -0.1), new THREE.Vector3(1.7, 0.14, 0.12), new THREE.Vector3(2.8, 0.2, 0.62), new THREE.Vector3(3.05, 0.3, 1)]);
    const along = n(90);
    const pts = path.getSpacedPoints(along);
    return gridGeometry(n(14), along, (u, v) => {
      const at = pts[Math.round(v * along)]!;
      const a = u * TAU;
      const r = 0.115 * Math.min(1, v * 14 + 0.2, (1 - v) * 12 + 0.25) * (1 + 0.1 * Math.sin(a * 5 + v * 4));
      return [at.x, at.y + Math.sin(a) * r * 0.8, at.z + Math.cos(a) * r];
    }, { wrap: true });
  });
}

/** A smooth ball resting on y = 0 (pearls, truffles, seeds of pomegranate). */
export function ballGeometry(): THREE.BufferGeometry {
  return once("ball", () => {
    const g = new THREE.SphereGeometry(1, n(18), n(12));
    g.translate(0, 1, 0);
    return g;
  });
}

/** A chocolate truffle: not quite round, as rolled by hand. */
export function truffleGeometry(): THREE.BufferGeometry {
  return once("truffle", () => {
    const g = new THREE.SphereGeometry(1, n(26), n(18));
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const m = 1 + 0.06 * lump(p.getX(i) * 1.4, p.getY(i) * 1.4, p.getZ(i) * 1.4, 5);
      p.setXYZ(i, p.getX(i) * m, (p.getY(i) * m + 0.96) * 0.97, p.getZ(i) * m);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** A sugar strand, lying down. */
export function strandGeometry(): THREE.BufferGeometry {
  return once("strand", () => {
    const g = new THREE.CapsuleGeometry(0.28, 1.4, n(3), n(7));
    g.rotateX(Math.PI / 2);
    g.translate(0, 0.28, 0);
    return g.index ? g : indexed(g);
  });
}

/** A rose petal fallen on the cake. */
export function petalGeometry(): THREE.BufferGeometry {
  return once("petal", () =>
    gridGeometry(
      n(12),
      n(12),
      (u, v) => {
        const s = (u - 0.5) * 2;
        const w = Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.06)) ** 0.7 * 0.8;
        return [s * w, 0.04 + 0.4 * s * s * w + 0.5 * (v - 0.35) ** 2 + 0.05 * Math.sin(s * 5), (v - 0.5) * 1.8];
      },
      { color: (_, v) => mix(C("#f6d3d6"), C("#ffffff"), v) },
    ),
  );
}
