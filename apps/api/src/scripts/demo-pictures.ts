import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Services } from "../lib/context";
import { IMAGE_ENCODER, processImage, type ProcessedImage } from "../lib/images";

/*
 * The demo pictures (assets/renders) in the store's own storage. A picture's address contains a
 * fingerprint of its content and of the way it was encoded, because browsers keep pictures for a
 * year: a redrawn picture, or one encoded better, needs a new address to be seen.
 */

/** The picture already imported for `key`, whatever its fingerprint. */
export function findDemoPicture(svc: Services, key: string) {
  return svc.db.media.findFirst({ where: { OR: [{ storageKey: `${key}.webp` }, { storageKey: { startsWith: `${key}.` } }] } });
}

/** Many demo pictures are the same drawing under two names (a category and its product): encoded once. */
const encoded = new Map<string, Promise<ProcessedImage>>();

/** Processes a drawn picture, stores its versions and returns what its database row should say. */
export async function storeDemoPicture(svc: Services, file: string, key: string) {
  const source = readFileSync(file);
  const mark = fingerprintOf(source);
  const storageKey = `${key}.${mark}.webp`;
  const work = encoded.get(mark) ?? processImage(source);
  encoded.set(mark, work);
  const img = await work;
  await svc.storage.put(storageKey, img.original, "image/webp");
  const variants = [];
  for (const v of img.variants) {
    const vk = `${key}.${mark}-${v.width}.${v.format}`;
    await svc.storage.put(vk, v.data, `image/${v.format}`);
    variants.push({ format: v.format, width: v.width, key: vk, bytes: v.data.length });
  }
  return {
    storageKey,
    mime: "image/webp",
    bytes: img.original.length,
    width: img.width,
    height: img.height,
    variants: variants as never,
    blurDataUrl: img.blurDataUrl,
    transparent: img.transparent,
  };
}

const fingerprintOf = (source: Buffer) => createHash("sha256").update(IMAGE_ENCODER).update(source).digest("hex").slice(0, 10);

/** The fingerprint a drawn picture gets in its address: `npm run db:pictures` replaces pictures whose fingerprint changed. */
export const fingerprint = (file: string) => fingerprintOf(readFileSync(file));
