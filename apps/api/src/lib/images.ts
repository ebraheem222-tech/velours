import sharp from "sharp";
import { badRequest } from "./errors";

/**
 * Upload checks and image processing. Files are recognised by their first bytes (never by the
 * name or the browser's claim), images are decoded and re-encoded (which strips metadata such as
 * GPS position and anything hidden in the file), and responsive AVIF and WebP versions are made.
 */
export type Sniffed = { kind: "image"; mime: string } | { kind: "video"; mime: string } | { kind: "model"; mime: string } | null;

export function sniff(buf: Buffer): Sniffed {
  if (buf.length < 12) return null;
  const hex = buf.subarray(0, 12).toString("hex");
  if (hex.startsWith("ffd8ff")) return { kind: "image", mime: "image/jpeg" };
  if (hex.startsWith("89504e470d0a1a0a")) return { kind: "image", mime: "image/png" };
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP")
    return { kind: "image", mime: "image/webp" };
  const box = buf.subarray(4, 12).toString("latin1");
  if (box === "ftypavif" || box === "ftypavis") return { kind: "image", mime: "image/avif" };
  if (box.startsWith("ftyp") && /^(ftypisom|ftypmp42|ftypmp41|ftypM4V |ftypiso5|ftypiso6|ftypdash)/.test(box))
    return { kind: "video", mime: "video/mp4" };
  if (hex.startsWith("1a45dfa3")) return { kind: "video", mime: "video/webm" };
  if (buf.subarray(0, 4).toString("latin1") === "glTF") return { kind: "model", mime: "model/gltf-binary" };
  return null;
}

export const IMAGE_WIDTHS = [480, 960, 1600] as const;
export const MAX_IMAGE_PIXELS = 40_000_000;

export interface ProcessedImage {
  width: number;
  height: number;
  original: Buffer;
  variants: { format: "avif" | "webp"; width: number; data: Buffer }[];
  blurDataUrl: string;
  /** The picture has see-through areas (a cut-out on a transparent background). */
  transparent: boolean;
}

/** Decodes and re-encodes an uploaded picture. A file it cannot read is a 400 for the uploader, never a 500. */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  try {
    return await encode(input);
  } catch (err) {
    if (err instanceof Error && /pixel limit/i.test(err.message)) throw badRequest("too_many_pixels", "This image is too large (40 megapixels at most)");
    throw badRequest("image_unreadable", "This image could not be read. Save it again as JPEG or PNG and try again.");
  }
}

async function encode(input: Buffer): Promise<ProcessedImage> {
  const img = sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" }).rotate();
  const meta = await img.metadata();
  if (!meta.width || !meta.height) throw new Error("not an image");
  const width = meta.width;
  const height = meta.height;
  // Re-encoded original, capped at 2400 px, without metadata.
  const original = await sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS })
    .rotate()
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();
  const variants: ProcessedImage["variants"] = [];
  for (const w of IMAGE_WIDTHS) {
    if (w > width && w !== IMAGE_WIDTHS[0]) continue;
    const resized = sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS }).rotate().resize({ width: Math.min(w, width) });
    variants.push({ format: "avif", width: Math.min(w, width), data: await resized.clone().avif({ quality: 55, effort: 4 }).toBuffer() });
    variants.push({ format: "webp", width: Math.min(w, width), data: await resized.clone().webp({ quality: 78 }).toBuffer() });
  }
  const tiny = await sharp(input).rotate().resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  const transparent = Boolean(meta.hasAlpha) && !(await sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS }).stats()).isOpaque;
  return { width, height, original, variants, blurDataUrl: `data:image/webp;base64,${tiny.toString("base64")}`, transparent };
}
