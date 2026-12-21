/*
 * How alike two pictures look. Used to keep optimisations honest: the API picks the smallest version
 * of an upload that still looks like it (apps/api/src/lib/perceptual.ts), and the graphics lab
 * (scripts/bench-3d.mts) checks that a faster way of drawing a scene still looks the same. No
 * dependencies: every function works on raw pixels.
 *
 * - Structural similarity (SSIM) compares brightness, contrast and texture patch by patch; its
 *   average and its worst patches (the lowest one in a hundred) are reported, so a smudge in one
 *   place cannot hide behind a large clean area.
 * - PSNR is the plain signal-to-noise ratio of the difference: easy to compare, blind to structure.
 * - Edge preservation compares where the outlines are (Sobel gradients): it catches silhouettes
 *   that went soft or jagged, which a lower geometry detail or render size would cause.
 * - Colour difference is the mean ΔE (CIE 1976, in Lab): about 2.3 is the smallest step most people
 *   notice side by side.
 * - Temporal stability compares how much each sequence changes from one frame to the next: flicker
 *   and shimmering show up as extra change.
 */

/** Pixels as RGBA, 8 bits per channel, row by row. */
export interface RawImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface Likeness {
  /** Average similarity, 1 for identical. */
  mean: number;
  /** The worst patches: the lowest similarity once the worst one in a hundred is set aside. */
  worst: number;
}

/** Patch size and step, in pixels. */
export const SSIM_PATCH = 8;
export const SSIM_STEP = 4;

export const patchesAcross = (n: number) => (n < SSIM_PATCH ? 0 : Math.floor((n - SSIM_PATCH) / SSIM_STEP) + 1);

/** Brightness (Rec. 709 weights on the stored values), laid on `page` where the picture is see-through. */
export function luminance(img: RawImage, page: readonly [number, number, number] = [255, 255, 255]): Float32Array {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  const back = 0.2126 * page[0] + 0.7152 * page[1] + 0.0722 * page[2];
  const d = img.data;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = d[p + 3]! / 255;
    out[i] = a * (0.2126 * d[p]! + 0.7152 * d[p + 1]! + 0.0722 * d[p + 2]!) + (1 - a) * back;
  }
  return out;
}

/** Per patch: whether anything is drawn there (alpha above `threshold`). */
export function drawnPatches(img: RawImage, threshold = 8): Uint8Array {
  const nx = patchesAcross(img.width);
  const ny = patchesAcross(img.height);
  const drawn = new Uint8Array(nx * ny);
  for (let by = 0; by < ny; by++)
    for (let bx = 0; bx < nx; bx++) {
      let any = 0;
      for (let j = 0; j < SSIM_PATCH && !any; j++) {
        let p = ((by * SSIM_STEP + j) * img.width + bx * SSIM_STEP) * 4 + 3;
        for (let k = 0; k < SSIM_PATCH; k++, p += 4)
          if (img.data[p]! > threshold) {
            any = 1;
            break;
          }
      }
      drawn[by * nx + bx] = any;
    }
  return drawn;
}

/**
 * SSIM over 8×8 patches stepped by 4, uniform weights, constants C1 = (0.01·255)², C2 = (0.03·255)².
 * `mask` limits it to patches marked 1 (see `drawnPatches`).
 */
export function blockSsim(a: Float32Array, b: Float32Array, width: number, height: number, mask: Uint8Array | null = null): Likeness {
  const nx = patchesAcross(width);
  const ny = patchesAcross(height);
  if (nx === 0 || ny === 0) return { mean: 1, worst: 1 };
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const N = SSIM_PATCH * SSIM_PATCH;
  const scores = new Float32Array(nx * ny);
  let count = 0;
  for (let by = 0; by < ny; by++)
    for (let bx = 0; bx < nx; bx++) {
      if (mask && !mask[by * nx + bx]) continue;
      let sa = 0;
      let sb = 0;
      let saa = 0;
      let sbb = 0;
      let sab = 0;
      for (let j = 0; j < SSIM_PATCH; j++) {
        let i = (by * SSIM_STEP + j) * width + bx * SSIM_STEP;
        for (let m = 0; m < SSIM_PATCH; m++, i++) {
          const x = a[i]!;
          const y = b[i]!;
          sa += x;
          sb += y;
          saa += x * x;
          sbb += y * y;
          sab += x * y;
        }
      }
      const ma = sa / N;
      const mb = sb / N;
      const va = saa / N - ma * ma;
      const vb = sbb / N - mb * mb;
      const cov = sab / N - ma * mb;
      scores[count++] = ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
    }
  if (count === 0) return { mean: 1, worst: 1 };
  const used = scores.subarray(0, count).sort();
  let sum = 0;
  for (let i = 0; i < count; i++) sum += used[i]!;
  return { mean: sum / count, worst: used[Math.floor(count / 100)]! };
}

/** Peak signal-to-noise ratio over RGB, in decibels (Infinity for identical pictures). */
export function psnr(a: RawImage, b: RawImage): number {
  let sum = 0;
  let n = 0;
  for (let p = 0; p < a.data.length; p += 4)
    for (let k = 0; k < 3; k++) {
      const d = a.data[p + k]! - b.data[p + k]!;
      sum += d * d;
      n++;
    }
  if (sum === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / (sum / n));
}

/** Sobel gradient magnitude of a brightness plane. */
export function gradients(l: Float32Array, width: number, height: number): Float32Array {
  const g = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx = -l[i - width - 1]! - 2 * l[i - 1]! - l[i + width - 1]! + l[i - width + 1]! + 2 * l[i + 1]! + l[i + width + 1]!;
      const gy = -l[i - width - 1]! - 2 * l[i - width]! - l[i - width + 1]! + l[i + width - 1]! + 2 * l[i + width]! + l[i + width + 1]!;
      g[i] = Math.hypot(gx, gy);
    }
  return g;
}

/**
 * How well the outlines of `a` survive in `b`: the correlation of their gradient magnitudes, 1 when
 * every edge is where it was and as strong.
 */
export function edgePreservation(a: Float32Array, b: Float32Array, width: number, height: number): number {
  const ga = gradients(a, width, height);
  const gb = gradients(b, width, height);
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < ga.length; i++) {
    sa += ga[i]!;
    sb += gb[i]!;
  }
  const ma = sa / ga.length;
  const mb = sb / gb.length;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < ga.length; i++) {
    const x = ga[i]! - ma;
    const y = gb[i]! - mb;
    cov += x * y;
    va += x * x;
    vb += y * y;
  }
  if (va === 0 && vb === 0) return 1;
  if (va === 0 || vb === 0) return 0;
  return cov / Math.sqrt(va * vb);
}

const srgbToLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const LINEAR = Array.from({ length: 256 }, (_, i) => srgbToLinear(i));
const labF = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

/** CIE Lab of an sRGB colour (D65 white). */
export function toLab(r: number, g: number, b: number): [number, number, number] {
  const R = LINEAR[r]!;
  const G = LINEAR[g]!;
  const B = LINEAR[b]!;
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const fx = labF(x);
  const fy = labF(y);
  const fz = labF(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Mean and 99th percentile ΔE (CIE 1976) between two pictures of the same size, every `stride`th pixel. */
export function colourDifference(a: RawImage, b: RawImage, stride = 2): { mean: number; p99: number } {
  const diffs: number[] = [];
  for (let y = 0; y < a.height; y += stride)
    for (let x = 0; x < a.width; x += stride) {
      const p = (y * a.width + x) * 4;
      const [l1, a1, b1] = toLab(a.data[p]!, a.data[p + 1]!, a.data[p + 2]!);
      const [l2, a2, b2] = toLab(b.data[p]!, b.data[p + 1]!, b.data[p + 2]!);
      diffs.push(Math.hypot(l1 - l2, a1 - a2, b1 - b2));
    }
  if (diffs.length === 0) return { mean: 0, p99: 0 };
  diffs.sort((p, q) => p - q);
  return { mean: diffs.reduce((s, v) => s + v, 0) / diffs.length, p99: diffs[Math.floor(diffs.length * 0.99)]! };
}

/** Mean absolute brightness change from each frame to the next. */
export function frameToFrameChange(frames: Float32Array[]): number {
  if (frames.length < 2) return 0;
  let sum = 0;
  for (let f = 1; f < frames.length; f++) {
    const a = frames[f - 1]!;
    const b = frames[f]!;
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!);
    sum += s / a.length;
  }
  return sum / (frames.length - 1);
}

/**
 * Whether sequence `b` is as steady as `a`: the ratio of their frame-to-frame change (1 the same,
 * above 1 more flicker or shimmer in `b`). Both sequences must show the same motion.
 */
export function temporalStability(a: Float32Array[], b: Float32Array[]): number {
  const ca = frameToFrameChange(a);
  const cb = frameToFrameChange(b);
  if (ca === 0) return cb === 0 ? 1 : Infinity;
  return cb / ca;
}

export interface VisualReport {
  ssim: Likeness;
  psnr: number;
  edges: number;
  colour: { mean: number; p99: number };
}

/** What may change before an optimisation is turned down. Set per scene and per effect. */
export interface VisualThresholds {
  ssimMean: number;
  ssimWorst: number;
  edges: number;
  colourMean: number;
}

/** A strict default for 3D scenes: below these numbers a difference is hard to see side by side. */
export const SCENE_THRESHOLDS: VisualThresholds = { ssimMean: 0.97, ssimWorst: 0.85, edges: 0.95, colourMean: 2.3 };

/** Compares two pictures of the same size on every measure. */
export function compareImages(a: RawImage, b: RawImage): VisualReport {
  if (a.width !== b.width || a.height !== b.height) throw new Error("compareImages: the pictures differ in size");
  const la = luminance(a);
  const lb = luminance(b);
  return {
    ssim: blockSsim(la, lb, a.width, a.height),
    psnr: psnr(a, b),
    edges: edgePreservation(la, lb, a.width, a.height),
    colour: colourDifference(a, b),
  };
}

/** The measures a report fails, by name; empty when the change is acceptable. */
export function failures(report: VisualReport, limits: VisualThresholds = SCENE_THRESHOLDS): string[] {
  const out: string[] = [];
  if (report.ssim.mean < limits.ssimMean) out.push(`ssim ${report.ssim.mean.toFixed(4)} < ${limits.ssimMean}`);
  if (report.ssim.worst < limits.ssimWorst) out.push(`worst patches ${report.ssim.worst.toFixed(3)} < ${limits.ssimWorst}`);
  if (report.edges < limits.edges) out.push(`edges ${report.edges.toFixed(3)} < ${limits.edges}`);
  if (report.colour.mean > limits.colourMean) out.push(`ΔE ${report.colour.mean.toFixed(2)} > ${limits.colourMean}`);
  return out;
}
