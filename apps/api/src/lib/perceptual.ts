import type { Sharp } from "sharp";
import sharp from "sharp";
import { blockSsim, drawnPatches, luminance, type Likeness } from "@velours/shared/similarity";

/*
 * Seeing a picture the way a visitor does, to choose how much it can be compressed. An encoder's
 * quality setting is only a guess: a smooth cake on an empty background looks perfect at a far lower
 * setting than a cut face full of crumbs, which needs more. So each version is compared with the
 * picture it was made from by structural similarity (SSIM: do the brightness, contrast and texture of
 * every small patch still match?), and the smallest file that still looks the same is kept.
 *
 * Two numbers decide: the average over the picture, and its worst patches (the lowest one in a
 * hundred), so a smudge in one place cannot hide behind a large clean area. A see-through picture is
 * judged as it appears, on the light and on the dark page, and only where something is drawn: its
 * empty background would otherwise make every version look perfect.
 */

/** The page colours a see-through picture is judged on: the light store and the dark one. */
const PAGES: readonly (readonly [number, number, number])[] = [
  [255, 246, 248],
  [31, 7, 18],
];

/** A picture as the eye takes it in: brightness, on each page it can appear on. */
export interface Seen {
  width: number;
  height: number;
  /** Brightness per pixel, once per page colour (once only for a picture without see-through parts). */
  planes: Float32Array[];
  /** Per patch: whether anything is drawn there. Null when the whole picture is drawn. */
  drawn: Uint8Array | null;
}

export type { Likeness };

/**
 * What still counts as looking the same. Tuned on the store's own pictures by eye, side by side at
 * one and a half times their size: at these numbers crumbs, glaze and the pistachio dust on a brownie
 * look as they did at the old fixed setting; a step lower, fine grain starts to soften.
 */
export const LOOKS_THE_SAME: Likeness = { mean: 0.96, worst: 0.78 };

/** Takes in a picture: its pixels, laid on each page colour, as brightness. */
export async function see(picture: Sharp | Buffer, transparent: boolean): Promise<Seen> {
  const img = Buffer.isBuffer(picture) ? sharp(picture) : picture.clone();
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, data };
  const pages = transparent ? PAGES : PAGES.slice(0, 1);
  return { width: info.width, height: info.height, planes: pages.map((p) => luminance(raw, p)), drawn: transparent ? drawnPatches(raw) : null };
}

/** How alike two pictures of the same size look: SSIM (packages/shared/src/similarity.ts), the worse page counting. */
export function likeness(a: Seen, b: Seen): Likeness {
  if (a.width !== b.width || a.height !== b.height) return { mean: 0, worst: 0 };
  let result: Likeness = { mean: 1, worst: 1 };
  for (let k = 0; k < a.planes.length; k++) {
    const seen = blockSsim(a.planes[k]!, b.planes[Math.min(k, b.planes.length - 1)]!, a.width, a.height, a.drawn);
    result = { mean: Math.min(result.mean, seen.mean), worst: Math.min(result.worst, seen.worst) };
  }
  return result;
}

export interface Chosen {
  data: Buffer;
  quality: number;
  likeness: Likeness;
}

/**
 * The smallest version that still looks like `original`: a binary search over the encoder's quality
 * settings (lowest first), about four tries. When even the highest one is not alike enough, it is used.
 */
export async function smallestAlike(
  original: Seen,
  qualities: readonly number[],
  encode: (quality: number) => Promise<Buffer>,
  enough: Likeness = LOOKS_THE_SAME,
): Promise<Chosen> {
  const tried = new Map<number, Chosen>();
  const attempt = async (q: number) => {
    const known = tried.get(q);
    if (known) return known;
    const data = await encode(q);
    const result = { data, quality: q, likeness: likeness(original, await see(data, original.planes.length > 1)) };
    tried.set(q, result);
    return result;
  };
  let lo = 0;
  let hi = qualities.length - 1;
  let best: Chosen | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const got = await attempt(qualities[mid]!);
    if (got.likeness.mean >= enough.mean && got.likeness.worst >= enough.worst) {
      best = got;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  return best ?? attempt(qualities[qualities.length - 1]!);
}

/**
 * Quality settings tried, lowest first. Below the lowest, smooth gradients start to show bands; the
 * highest is the fixed setting every picture had before (AVIF 55, WebP 78), so none becomes larger.
 */
export const AVIF_QUALITIES = [40, 42, 44, 46, 48, 50, 52, 55] as const;
export const WEBP_QUALITIES = [50, 55, 60, 65, 70, 75, 78] as const;
