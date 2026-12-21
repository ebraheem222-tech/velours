// Draws the satin of the Rose themes: the tied-back side drape and the swag over the stage, each in
// full size and in a small version (-s) for phones and the collections. Every pixel is a small piece of cloth: its height
// in the fold gives its slope, and the slope decides how much light it returns.
// Run: node scripts/draw-drapes.mjs  (writes apps/web/src/styles/theatre/*.webp)
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../apps/web/src/styles/theatre");
mkdirSync(OUT, { recursive: true });

/** From the deepest fold to the brightest sheen. */
const CLOTHS = {
  rose: ["#99305A", "#CB628A", "#EE97B2", "#FBC4D2", "#FFF1F5"],
  noir: ["#16030A", "#3D0B21", "#711A3E", "#A82F5C", "#F087A8"],
};
const CORD = { rose: ["#8A1440", "#D94A78"], noir: ["#C2416F", "#FFC2D3"] };

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function ramp(stops, t) {
  const p = clamp(t) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  return stops[i].map((c, k) => mix(c, stops[i + 1][k], p - i));
}
/** Soft repeatable noise, so no two folds are the same. */
function noise(seed) {
  const r = Array.from({ length: 256 }, (_, i) => {
    const s = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  });
  return (x) => {
    const i = Math.floor(x);
    const t = x - i;
    return mix(r[i & 255], r[(i + 1) & 255], t * t * (3 - 2 * t)) * 2 - 1;
  };
}

/**
 * Draws one picture. `cloth(x, y)` returns { z: height of the fold in px, a: coverage, shade } for
 * a pixel; the light comes from the front, a little above and from the stage side.
 */
async function draw(name, w, h, cloth, { light = [0.5, -0.45, 0.75], gain = 1, repeats = false } = {}) {
  const z = new Float32Array(w * h);
  const a = new Float32Array(w * h);
  const s = new Float32Array(w * h);
  const c = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = cloth(x + 0.5, y + 0.5);
      const i = y * w + x;
      z[i] = p.z;
      a[i] = p.a;
      s[i] = p.shade ?? 1;
      c[i] = p.cord ?? 0;
    }
  const L = Math.hypot(...light);
  const [lx, ly, lz] = light.map((v) => v / L);
  const H = [lx, ly, lz + 1];
  const HL = Math.hypot(...H);
  for (const [key, hex] of Object.entries(CLOTHS)) {
    const stops = hex.map(rgb);
    const rope = CORD[key].map(rgb);
    const px = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (a[i] <= 0) continue;
        const dx = (z[y * w + (repeats ? (x + 1) % w : Math.min(w - 1, x + 1))] - z[y * w + (repeats ? (x + w - 1) % w : Math.max(0, x - 1))]) / 2;
        const dy = (z[Math.min(h - 1, y + 1) * w + x] - z[Math.max(0, y - 1) * w + x]) / 2;
        const n = Math.hypot(dx, dy, 1);
        const [nx, ny, nz] = [-dx / n, -dy / n, 1 / n];
        const diffuse = Math.max(0, nx * lx + ny * ly + nz * lz);
        const spec = Math.max(0, (nx * H[0] + ny * H[1] + nz * H[2]) / HL);
        // Satin: a broad, bright sheen on top of soft shading; the valleys stay deep.
        let t = (0.1 + 0.56 * diffuse ** 1.25 + 0.34 * spec ** 16) * gain * s[i];
        const grain = (((x * 73856093) ^ (y * 19349663)) & 255) / 255 - 0.5;
        t += grain * 0.012;
        const col = c[i] > 0 ? ramp(rope, clamp(t * 1.1)) : ramp(stops, t);
        for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.round(clamp(col[k] / 255) * 255);
        px[i * 4 + 3] = Math.round(clamp(a[i]) * 255);
      }
    for (const [suffix, width] of [["", w], ["-s", Math.round(w * 0.48)]]) {
      const file = `${name}-${key}${suffix}.webp`;
      const info = await sharp(px, { raw: { width: w, height: h, channels: 4 } }).resize({ width }).webp({ quality: suffix ? 58 : 74, alphaQuality: suffix ? 70 : 82, effort: 6 }).toFile(join(OUT, file));
      console.log(file, `${info.width}x${info.height}`, `${(info.size / 1024).toFixed(1)} KB`);
    }
  }
}

// ——— The side drape: hangs from the top corner and is held back by a cord ———
{
  const [w, h] = [620, 1180];
  const TIE = 0.6;
  const n1 = noise(3);
  const n2 = noise(8);
  const FOLDS = 7.5;
  const edge = (v) => {
    if (v < TIE) return mix(0.97, 0.27, (v / TIE) ** 2.1 * 0.35 + smooth(0.05, 1, v / TIE) * 0.65);
    const t = (v - TIE) / (1 - TIE);
    return mix(0.27, 0.47, 1 - (1 - t) ** 2.2);
  };
  await draw(
    "drape",
    w,
    h,
    (x, y) => {
      const v = y / h;
      const X = edge(v) * w + Math.sin(v * 21) * 2.2;
      const u = x / X;
      if (u > 1.02) return { z: 0, a: 0 };
      const pinch = Math.exp(-(((v - TIE) / 0.06) ** 2));
      const warp = u + n1(u * 4.2 + 1) * 0.06 + n2(v * 3 + u * 2) * 0.018;
      const ph = warp * FOLDS * Math.PI * 2;
      // Rounded crests and tight valleys, like heavy satin; narrower folds are also shallower.
      const crest = Math.sign(Math.sin(ph)) * Math.abs(Math.sin(ph)) ** 0.72;
      const fold = (X / FOLDS) * 0.2;
      let z = crest * fold * (1 - 0.35 * pinch);
      z += Math.sin(ph * 2.03 + v * 5) * fold * 0.12;
      const cord = Math.abs(v - TIE - 0.012 * Math.sin(u * 3.1)) < 0.011 ? 1 : 0;
      if (cord) z = Math.sqrt(Math.max(0, 1 - ((v - TIE - 0.012 * Math.sin(u * 3.1)) / 0.0115) ** 2)) * 10 + Math.sin((x + y) * 0.55) * 1.4;
      // Darker near the wall and under the swag; brighter where the stage light reaches.
      const reach = mix(0.6, 1.1, smooth(0, 0.95, u)) * mix(0.72, 1, smooth(0, 0.2, v)) * mix(1, 0.8, smooth(0.8, 1, v));
      const held = 1 - 0.3 * Math.exp(-(((v - TIE - 0.035) / 0.02) ** 2));
      return { z, a: clamp((1 - u) * X * 0.8), shade: reach * held, cord };
    },
    { light: [0.55, -0.35, 0.8], gain: 1.08 },
  );
}

// ——— One swag, repeated along the top; its two half tails meet the next one's ———
{
  const [w, h] = [560, 250];
  const n1 = noise(21);
  const TAIL = 0.11;
  await draw(
    "swag",
    w,
    h,
    (x, y) => {
      const c = (x / w) * 2 - 1;
      const side = 1 - Math.abs(c);
      // The tail: a narrow pleated piece in front of the joint.
      const tailY = h * mix(0.98, 0.6, (side / TAIL) ** 0.8) + Math.abs(Math.sin((side / TAIL) * Math.PI * 2)) * 6;
      const inTail = side < TAIL && y < tailY;
      if (inTail) {
        const q = side / TAIL;
        const ph = q * Math.PI * 3 + Math.PI / 2;
        return { z: Math.sin(ph) * 6 + 12 - smooth(0.7, 1, q) * 9, a: clamp((tailY - y) * 0.8), shade: mix(0.72, 1.02, smooth(0, h * 0.75, y)) * mix(1, 0.82, smooth(0.75, 1, q)) };
      }
      // The swag: folds that hang between the two joints, deepest in the middle.
      const hang = (1 - c * c) ** 0.72;
      const bottom = h * (0.2 + 0.56 * hang);
      if (y > bottom + 1) return { z: 0, a: 0 };
      const t = y / bottom;
      const ph = (t ** 0.86 + n1(t * 5 + c * 0.8) * 0.03) * 4.6 * Math.PI * 2;
      const amp = (bottom / 4.6) * 0.21;
      const z = Math.sign(Math.sin(ph)) * Math.abs(Math.sin(ph)) ** 0.75 * amp;
      const beside = smooth(TAIL, TAIL + 0.12, side);
      return { z, a: clamp((bottom - y) * 0.8), shade: mix(0.58, 1.08, smooth(0, 0.85, t)) * mix(0.62, 1, beside) };
    },
    { light: [0.15, -0.5, 0.8], gain: 1.1, repeats: true },
  );
}

// The same pictures as AVIF, a third of the size (apps/api/src/scripts/art-avif.ts).
spawnSync("npm", ["run", "assets:avif"], { cwd: join(dirname(fileURLToPath(import.meta.url)), ".."), stdio: "inherit", shell: true });
