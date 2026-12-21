import sharp from "sharp";
import { badRequest } from "./errors";
import { AVIF_QUALITIES, see, smallestAlike, WEBP_QUALITIES } from "./perceptual";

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
  const atom = buf.subarray(4, 8).toString("latin1");
  const brand = buf.subarray(8, 12).toString("latin1");
  if (atom === "ftyp") {
    if (brand === "avif" || brand === "avis") return { kind: "image", mime: "image/avif" };
    // HEIC photos (iPhone) share the box layout but are pictures that browsers cannot show.
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return null;
    // MP4 in all its brands, and the phones' QuickTime (.mov), M4V and 3GP: one container family,
    // which browsers play as MP4 when the picture inside is H.264, HEVC (where supported) or AV1.
    return { kind: "video", mime: "video/mp4" };
  }
  // Older QuickTime files start with their movie or data box instead of a file type box.
  if (/^(moov|mdat|wide|free|skip|pnot)$/.test(atom)) return { kind: "video", mime: "video/mp4" };
  // WebM, and Matroska (.mkv) which is the same container.
  if (hex.startsWith("1a45dfa3")) return { kind: "video", mime: "video/webm" };
  if (buf.subarray(0, 4).toString("latin1") === "glTF") return { kind: "model", mime: "model/gltf-binary" };
  return null;
}

/** A video in a format no browser plays (AVI, Windows Media, Flash): the uploader is told to export it as MP4. */
export function unplayableVideo(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "AVI ") return true;
  const hex = buf.subarray(0, 16).toString("hex");
  // Windows Media, Flash video, MPEG program stream, MPEG transport stream (a sync byte every 188 bytes).
  return (
    hex.startsWith("3026b2758e66cf11") ||
    buf.subarray(0, 3).toString("latin1") === "FLV" ||
    hex.startsWith("000001ba") ||
    (buf.length > 188 && buf[0] === 0x47 && buf[188] === 0x47)
  );
}

export const IMAGE_WIDTHS = [480, 960, 1600] as const;
export const MAX_IMAGE_PIXELS = 40_000_000;
/**
 * Part of every demo picture's address (scripts/demo-pictures.ts): a new way of encoding gives the
 * pictures new addresses, so `npm run db:pictures` encodes them again and browsers fetch the new files.
 */
export const IMAGE_ENCODER = "seen-2";

export interface ProcessedImage {
  width: number;
  height: number;
  original: Buffer;
  /** Each size as AVIF and as WebP, with the quality setting it was encoded at. */
  variants: { format: "avif" | "webp"; width: number; data: Buffer; quality: number }[];
  blurDataUrl: string;
  /** The picture has see-through areas (a cut-out on a transparent background). */
  transparent: boolean;
}

/**
 * Decodes and re-encodes an uploaded picture. A file it cannot read is a 400 for the uploader, never a 500.
 * With `variants: false` only the cleaned original is made: for a photo that staff see and the store never shows.
 */
export async function processImage(input: Buffer, { variants = true }: { variants?: boolean } = {}): Promise<ProcessedImage> {
  try {
    return await encode(input, variants);
  } catch (err) {
    if (err instanceof Error && /pixel limit/i.test(err.message)) throw badRequest("too_many_pixels", "This image is too large (40 megapixels at most)");
    throw badRequest("image_unreadable", "This image could not be read. Save it again as JPEG or PNG and try again.");
  }
}

async function encode(input: Buffer, withVariants: boolean): Promise<ProcessedImage> {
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
  const transparent = Boolean(meta.hasAlpha) && !(await sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS }).stats()).isOpaque;
  // Each size is compared with what it was made from and gets the lowest quality setting that still
  // looks the same (lib/perceptual.ts): a smooth picture becomes much smaller, a detailed one keeps its
  // detail. The highest setting tried is the one every picture had before, so none becomes larger.
  const widths = withVariants ? IMAGE_WIDTHS.filter((w) => w <= width || w === IMAGE_WIDTHS[0]).map((w) => Math.min(w, width)) : [];
  const sizes = await Promise.all(
    widths.map(async (w) => {
      const resized = sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS }).rotate().resize({ width: w });
      const seen = await see(resized, transparent);
      const [avif, webp] = await Promise.all([
        smallestAlike(seen, AVIF_QUALITIES, (quality) => resized.clone().avif({ quality, effort: 4 }).toBuffer()),
        // Lossy see-through edges: at 80 the outline looks the same and the file is a seventh smaller.
        smallestAlike(seen, WEBP_QUALITIES, (quality) => resized.clone().webp({ quality, alphaQuality: 80 }).toBuffer()),
      ]);
      return [
        { format: "avif" as const, width: w, data: avif.data, quality: avif.quality },
        { format: "webp" as const, width: w, data: webp.data, quality: webp.quality },
      ];
    }),
  );
  const tiny = await sharp(input).rotate().resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  return { width, height, original, variants: sizes.flat(), blurDataUrl: `data:image/webp;base64,${tiny.toString("base64")}`, transparent };
}
