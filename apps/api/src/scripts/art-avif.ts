import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { see, smallestAlike } from "../lib/perceptual";
import { repoRoot } from "../lib/root";

/**
 * AVIF versions of the storefront's own pictures (the podium in apps/web/src/styles/theatre, the
 * ingredients and designs in apps/web/src/art): npm run assets:avif. Each is the smallest AVIF that
 * still looks like the WebP it is made from (lib/perceptual.ts). Browsers that read AVIF take it,
 * the others the WebP. scripts/render-assets.mjs and scripts/draw-drapes.mjs run this after drawing.
 *
 *   npm run assets:avif             make missing and outdated versions
 *   npm run assets:avif -- --check  only report; exits with 1 when one is missing or outdated
 *
 * avif.json in each folder remembers which WebP every AVIF was made from.
 */
const ROOT = repoRoot(import.meta.url);
/**
 * Folders, and which of their pictures. The other stage pictures are named in stylesheets, where this
 * version of Next.js cannot offer two formats (it leaves the addresses inside image-set() unresolved).
 */
const FOLDERS: [string, RegExp][] = [
  ["apps/web/src/styles/theatre", /^podium-/],
  ["apps/web/src/art", /./],
];
/** Qualities tried, lowest first: below 40 the edges of smooth stage pictures start to soften. */
const QUALITIES = [40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84] as const;

const check = process.argv.includes("--check");
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
let made = 0;
let outdated = 0;
let webpBytes = 0;
let avifBytes = 0;

for (const [folder, wanted] of FOLDERS) {
  const dir = resolve(ROOT, folder);
  const manifestFile = join(dir, "avif.json");
  const manifest: Record<string, string> = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {};
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".webp") && wanted.test(f)).sort()) {
    const webp = readFileSync(join(dir, name));
    const avifFile = join(dir, name.replace(/\.webp$/, ".avif"));
    const mark = createHash("sha256").update(webp).digest("hex").slice(0, 16);
    webpBytes += webp.length;
    if (manifest[name] === mark && existsSync(avifFile)) {
      avifBytes += readFileSync(avifFile).length;
      continue;
    }
    if (check) {
      outdated++;
      console.log(`  missing or outdated: ${folder}/${name.replace(/\.webp$/, ".avif")}`);
      continue;
    }
    const transparent = !(await sharp(webp).stats()).isOpaque;
    const best = await smallestAlike(await see(sharp(webp), transparent), QUALITIES, (quality) => sharp(webp).avif({ quality, effort: 9 }).toBuffer());
    writeFileSync(avifFile, best.data);
    manifest[name] = mark;
    avifBytes += best.data.length;
    made++;
    const note = best.data.length >= webp.length ? "  (not smaller: check this picture)" : "";
    console.log(`  ${folder}/${name}: ${kb(webp.length)} WebP → ${kb(best.data.length)} AVIF at quality ${best.quality}${note}`);
  }
  if (!check) writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
}

if (check) {
  console.log(outdated ? `  ${outdated} AVIF versions missing or outdated: run npm run assets:avif` : "  AVIF versions up to date");
  process.exit(outdated ? 1 : 0);
}
console.log(`  AVIF: ${made} made. All pictures: ${kb(webpBytes)} as WebP, ${kb(avifBytes)} as AVIF`);
