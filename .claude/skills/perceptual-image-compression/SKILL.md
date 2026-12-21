---
name: perceptual-image-compression
description: How the API chooses an AVIF and WebP quality for every picture size by comparing it with its source using block SSIM on luminance (see-through pictures judged on the light and dark page colours, only where drawn), with a binary search over quality lists, plus the AVIF versions of the storefront's own art and why stylesheet image-set() was dropped. Use when editing apps/api/src/lib/perceptual.ts, images.ts or scripts/art-avif.ts, changing quality lists or thresholds, adding a new image size or format, or when pictures look soft, banded or larger than expected.
---

# Pictures as small as they still look the same

An encoder's quality number is a guess. A smooth cake on an empty background looks perfect far lower
than a cut face full of crumbs. So each version is compared with the picture it was made from, the
way an eye compares them, and the lowest setting that still looks the same is kept.

## Mathematical foundations

**Luminance.** Each pixel becomes Y = 0.2126·R + 0.7152·G + 0.0722·B on the 0–255 encoded values
(luma, which is what SSIM was designed on). Colour errors that leave luma alone are not judged.

**Compositing.** A see-through pixel with alpha a over a page colour P is judged as
Y = a·Y_pixel + (1 − a)·Y_P, once on the light page (255, 246, 248) and once on the dark (31, 7, 18).
Edges that look clean on cream can fringe on plum; both must pass.

**SSIM per patch.** For two 8×8 patches x and y:
SSIM = ((2·μx·μy + C1)(2·σxy + C2)) / ((μx² + μy² + C1)(σx² + σy² + C2)), C1 = (0.01·255)²,
C2 = (0.03·255)². It compares brightness, contrast and structure; the constants keep flat dark areas
from dividing by almost nothing. Patches step by 4 px, so they overlap by half each way; the window is
uniform, not the 11×11 Gaussian of the original paper.

**Two numbers.** The mean over all counted patches, and the worst: the patch at index
⌊count / 100⌋ of the sorted scores (the worst 1 % set aside). A smudge in one place cannot hide behind
a large clean area. With two page colours, each number is the lower of the two.

**Only where drawn.** For a see-through picture a patch counts only if any pixel has alpha above 8.
Empty background is identical in every version, so counting it pushes every score towards 1 and every
picture towards the lowest quality.

**Thresholds.** `LOOKS_THE_SAME = { mean: 0.96, worst: 0.78 }`, set by eye on the store's own pictures,
side by side at one and a half times their size; a step lower, fine grain starts to soften.

**Binary search.** Over a list sorted lowest first, assuming likeness rises with quality (true in the
large, not strictly step by step): at most ⌊log₂ n⌋ + 1 encodes, 4 for the 9 AVIF settings and 3 for
the 7 WebP ones, plus one more when nothing passed and the top was never tried. Results are kept in a
`Map` so no quality is encoded twice. If even the top fails, the top is used.

## How this project does it

- `apps/api/src/lib/perceptual.ts`: `see(picture, transparent)` → `Seen` (planes of luma per page
  colour, and the `drawn` mask); `likeness(a, b)` → `{ mean, worst }`; `smallestAlike(original,
  qualities, encode, enough = LOOKS_THE_SAME)` → `{ data, quality, likeness }`.

```ts
export const LOOKS_THE_SAME: Likeness = { mean: 0.96, worst: 0.78 };
export const AVIF_QUALITIES = [40, 42, 44, 46, 48, 50, 52, 55] as const;
export const WEBP_QUALITIES = [50, 55, 60, 65, 70, 75, 78] as const;
```

- `apps/api/src/lib/images.ts`, `encode()`: widths `IMAGE_WIDTHS = [480, 960, 1600]` up to the source
  width; `transparent = Boolean(meta.hasAlpha) && !(await sharp(input).stats()).isOpaque`; per width:

```ts
const seen = await see(resized, transparent);
const [avif, webp] = await Promise.all([
  smallestAlike(seen, AVIF_QUALITIES, (quality) => resized.clone().avif({ quality, effort: 4 }).toBuffer()),
  // Lossy see-through edges: at 80 the outline looks the same and the file is a seventh smaller.
  smallestAlike(seen, WEBP_QUALITIES, (quality) => resized.clone().webp({ quality, alphaQuality: 80 }).toBuffer()),
]);
```

  Each variant records its `quality`. `IMAGE_ENCODER = "seen-2"` is part of demo picture addresses, so
  `npm run db:pictures` re-encodes them and browsers fetch the new files.
- The top of each list is the old fixed setting (AVIF 55, WebP 78, as in the committed encoder), so
  no file is encoded at a higher quality than before. (The first version ended at 56 and 80, one step
  above; corrected on 21 December 2026, with `IMAGE_ENCODER` raised to "seen-2".)
- `apps/api/src/scripts/art-avif.ts` (`npm run assets:avif`, `-- --check`): the podium (`podium-*` in
  `apps/web/src/styles/theatre`) and everything in `apps/web/src/art` get the smallest AVIF that still
  looks like its WebP, `effort: 9`, qualities `[40, 44, …, 84]`. The floor is 40: at 30 the podium's drip
  edges softened. `avif.json` per folder stores a SHA-256 prefix of each WebP, so only changed pictures
  are redone; a result not smaller than its WebP is flagged.
- Serving: `Art.tsx` and `Picture.tsx` use `<picture>` with `<source type="image/avif">` and the WebP
  as the `<img>`. Stage pictures named in stylesheets stay WebP only: this Next.js (16.5) leaves
  addresses inside `image-set()` unresolved and drops the fallback, which broke them when tried.

## Supported technologies

- sharp 0.35 (libvips): `.avif({ quality, effort })`, `.webp({ quality, alphaQuality })`,
  `.ensureAlpha().raw().toBuffer({ resolveWithObject: true })`, `.stats().isOpaque`, `.clone()`.
- Browsers: AVIF where supported through `<picture>`, WebP otherwise.
- three.js, R3F and WebGPU do not apply: this runs on the server. GPU texture formats (KTX2/Basis)
  could be judged the same way, but the store ships none; its cakes are procedural.

## Optimization strategies

- Encode the sizes and both formats in parallel (`Promise.all`); search, do not scan, the list.
- Reuse the `Seen` of the source for every candidate; only the candidate is decoded each time.
- Pick the floor of each list where gradients start to band, not by file size.
- Use lossy alpha for WebP (`alphaQuality: 80`); judge edges on both page colours.
- Change `IMAGE_ENCODER` whenever encoding changes, so cached addresses do not serve old files.

## Common mistakes

- Judging see-through pictures on black or on their empty background: every version passes.
- Using only the mean: a softened face of crumbs passes because the plate around it is clean.
- Comparing pictures of different sizes: `likeness` returns `{ mean: 0, worst: 0 }`.
- Lowering a threshold to save bytes without the side-by-side check at 1.5× on real pictures.
- A quality list not sorted lowest first: the binary search silently picks wrong.
- Naming AVIF inside `image-set()` in CSS: with this Next.js the address is not resolved.
- Making sizes for a customer's private reference photo: `processImage(…, { variants: false })`.

## Validation rules

1. `npm test`: `apps/api/test/perceptual.test.ts` (identical is identical; a blurred copy is not; a
   cut-out is judged where drawn; smooth gets a lower setting than crumbly, never above 55; every
   size gets a setting from its list; reference photos get no sizes).
2. Bytes: total the variants of the demo pictures before and after (`npm run db:pictures` on a copy).
3. Eye: the changed pictures side by side with the old ones at 1.5×, crumbs, glaze and the pistachio
   dust on a brownie included, on the light and the dark page.
4. After art changes, `npm run assets:avif -- --check` must exit 0 (it exits 1 when an AVIF is missing
   or was made from a different WebP than the one now in the folder).

## Benchmarks

- docs/TESTING.md, 21 December 2026 (second round): demo pictures 24 % smaller as AVIF (3.36 → 2.56 MB
  at 960 px) and 30 % smaller as WebP (6.85 → 4.79 MB); storefront art 1193 KB of WebP → 462 KB of AVIF; the phone's
  podium 18 → 7 KB.
- docs/INSTALL.md (no date given): AVIF −24 % and WebP −30 % on the demo pictures; encoding takes about
  two seconds a picture instead of under one; a brand-new store with demo pictures takes about three
  and a half minutes to prepare; art AVIF is "a third of the size" of its WebP.

## Example

A new derived picture (a 1200×630 share card) encoded the same way.

```ts
import sharp from "sharp";
import { see, smallestAlike, WEBP_QUALITIES } from "./perceptual";

/** A product's share card: the smallest WebP that still looks like the card it was made from. */
export async function shareCard(input: Buffer): Promise<{ data: Buffer; quality: number }> {
  const meta = await sharp(input).metadata();
  const transparent = Boolean(meta.hasAlpha) && !(await sharp(input).stats()).isOpaque;
  const card = sharp(input).rotate().resize({ width: 1200, height: 630, fit: "cover" });
  const seen = await see(card, transparent);
  const best = await smallestAlike(seen, WEBP_QUALITIES, (quality) => card.clone().webp({ quality, alphaQuality: 80 }).toBuffer());
  return { data: best.data, quality: best.quality };
}
```
