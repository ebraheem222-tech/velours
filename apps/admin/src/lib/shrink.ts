"use client";

/*
 * Photos straight from a phone's camera are far larger than the store ever shows: 5 to 15 MB, up to
 * 50 megapixels. They are made smaller here, before they are sent. That is quicker on a phone's
 * connection, and hosts that take only a few megabytes at once (Vercel: 4.5) accept them.
 */

/** The API keeps no picture wider or taller than this (apps/api/src/lib/images.ts). */
const LONGEST = 2400;
const LIGHT = 3 * 1024 * 1024;
const HEAVIEST = 4 * 1024 * 1024;
const PHOTO = /^image\/(jpeg|png|webp|avif|heic|heif|bmp|tiff)$/;

async function open(file: Blob): Promise<{ draw: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ("createImageBitmap" in window) {
    try {
      const b = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { draw: b, width: b.width, height: b.height, close: () => b.close() };
    } catch {
      // Safari opens some photos (HEIC) only as an ordinary picture.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { draw: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Whether any of it can be seen through, judged on a small copy. */
function seeThrough(source: CanvasImageSource): boolean {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return false;
  g.drawImage(source, 0, 0, 64, 64);
  const { data } = g.getImageData(0, 0, 64, 64);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}

const encode = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, quality));

/**
 * The photo as it should be sent. One that is small enough already goes as it is; one this browser
 * cannot open goes as it is too, and the server says what is wrong with it.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!PHOTO.test(file.type) && !/\.(jpe?g|png|webp|avif|hei[cf])$/i.test(file.name)) return file;
  let pic: Awaited<ReturnType<typeof open>>;
  try {
    pic = await open(file);
  } catch {
    return file;
  }
  try {
    const accepted = /^image\/(jpeg|png|webp|avif)$/.test(file.type);
    if (accepted && file.size <= LIGHT && Math.max(pic.width, pic.height) <= LONGEST) return file;
    const clear = file.type !== "image/jpeg" && seeThrough(pic.draw);
    let side = LONGEST;
    for (let tries = 0; tries < 4; tries++, side = Math.round(side * 0.8)) {
      const k = Math.min(1, side / Math.max(pic.width, pic.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(pic.width * k));
      c.height = Math.max(1, Math.round(pic.height * k));
      const g = c.getContext("2d");
      if (!g) return file;
      g.imageSmoothingQuality = "high";
      g.drawImage(pic.draw, 0, 0, c.width, c.height);
      // Safari answers a request for WebP with a PNG: both keep what can be seen through.
      const blob = await encode(c, clear ? "image/webp" : "image/jpeg", 0.9);
      c.width = c.height = 0;
      if (!blob) return file;
      if (blob.size > HEAVIEST) continue;
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.${ext}`, { type: blob.type });
    }
    return file;
  } finally {
    pic.close();
  }
}
