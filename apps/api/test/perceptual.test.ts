import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processImage } from "../src/lib/images";
import { AVIF_QUALITIES, likeness, see, smallestAlike, WEBP_QUALITIES } from "../src/lib/perceptual";

/** A soft gradient: compresses well, so a low quality setting already looks the same. */
async function smooth(size = 480) {
  const data = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 3;
      data[i] = 200 + Math.round((x / size) * 40);
      data[i + 1] = 150 + Math.round((y / size) * 40);
      data[i + 2] = 170;
    }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

/** Crumbs everywhere: fine detail that a low quality setting smears. */
async function crumbly(size = 480) {
  const data = Buffer.alloc(size * size * 3);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < data.length; i += 3) {
    const v = 90 + Math.round(rnd() * 120);
    data[i] = v;
    data[i + 1] = Math.round(v * 0.7);
    data[i + 2] = Math.round(v * 0.5);
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

describe("seeing pictures", () => {
  it("finds a picture identical to itself, and a blurred copy less alike", async () => {
    const png = await crumbly(160);
    const original = await see(png, false);
    expect(likeness(original, await see(png, false))).toEqual({ mean: 1, worst: 1 });
    const blurred = await see(await sharp(png).blur(2).png().toBuffer(), false);
    const l = likeness(original, blurred);
    expect(l.mean).toBeLessThan(0.9);
    expect(l.worst).toBeLessThan(l.mean);
  });

  it("judges a cut-out only where something is drawn, not on its empty background", async () => {
    // A small crumbly square in the middle of a large transparent picture.
    const inner = await sharp(await crumbly(64)).ensureAlpha().png().toBuffer();
    const cutout = await sharp({ create: { width: 320, height: 320, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: inner, left: 128, top: 128 }])
      .png()
      .toBuffer();
    const smeared = await sharp(cutout).blur(1.5).png().toBuffer();
    const l = likeness(await see(cutout, true), await see(smeared, true));
    // Counted over the whole picture the empty background would make it look almost perfect.
    expect(l.mean).toBeLessThan(0.9);
  });

  it("compresses a smooth picture harder than a detailed one, and never above the old setting", async () => {
    const pick = async (png: Buffer) => {
      const img = sharp(png);
      return smallestAlike(await see(img, false), AVIF_QUALITIES, (quality) => sharp(png).avif({ quality, effort: 2 }).toBuffer());
    };
    const soft = await pick(await smooth());
    const detailed = await pick(await crumbly());
    expect(soft.quality).toBe(AVIF_QUALITIES[0]);
    expect(detailed.quality).toBeGreaterThan(soft.quality);
    expect(detailed.quality).toBeLessThanOrEqual(55);
  });
});

describe("processing an upload", () => {
  it("encodes every size at the lowest setting that looks the same, at most the old fixed one", async () => {
    const img = await processImage(await smooth(1000));
    expect(img.variants.map((v) => `${v.format} ${v.width}`)).toEqual(["avif 480", "webp 480", "avif 960", "webp 960"]);
    for (const v of img.variants) {
      const list: readonly number[] = v.format === "avif" ? AVIF_QUALITIES : WEBP_QUALITIES;
      expect(list).toContain(v.quality);
    }
    // A smooth picture: the lowest setting of each list already looks the same.
    expect(img.variants.find((v) => v.format === "avif" && v.width === 960)!.quality).toBe(AVIF_QUALITIES[0]);
  });

  it("makes only the cleaned original when no sizes are needed (a customer's reference photo)", async () => {
    const img = await processImage(await smooth(600), { variants: false });
    expect(img.variants).toEqual([]);
    expect(img.original.length).toBeGreaterThan(0);
  });
});
