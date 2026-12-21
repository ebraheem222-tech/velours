#!/usr/bin/env node
/*
 * Draws the demo pictures from the store's own 3D cakes, so it ships with original artwork instead
 * of photographs it has no licence for. Each picture is path traced (see apps/web/src/app/render):
 * light is followed as it bounces between cream, fruit and the gold card, which takes a graphics
 * card and up to two minutes a picture.
 *
 *   npm run assets:render            render pictures that do not exist yet
 *   npm run assets:render -- --force render everything again
 *   npm run assets:render -- noir-velours fraisier   only these products
 *   npm run assets:render -- --art                   only the stage, glaze and ingredients of the design
 *   npm run assets:render -- --quick                 a rough version, for checking shapes
 *
 * Needs the API (port 4050) and the storefront in development mode (port 3050) running, and
 * Google Chrome installed. Writes transparent PNGs to assets/renders/ and small pictures of
 * ingredients to apps/web/src/art/. `npm run db:seed` then imports new pictures, and
 * `npm run db:pictures` replaces the demo pictures already in the store. See docs/ASSETS.md.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = process.env.WEB_URL ?? "http://localhost:3050";
const API = process.env.API_URL ?? "http://localhost:4050";
const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const quick = args.includes("--quick");
const SIZE = quick ? 600 : 1100;
const SAMPLES = quick ? 48 : 128;
/** Product categories whose picture is an arrangement: there is nothing to cut open. */
const ARRANGED = new Set(["cupcakes", "cookies", "macarons", "doughnuts", "brownies", "dessert-boxes", "gift-boxes", "celebration-packages"]);
const arranged = (p) => ARRANGED.has(p.category?.slug) || !p.anatomy;

const FLAVOURS = ["dark-chocolate", "milk-chocolate", "vanilla", "pistachio", "strawberry", "raspberry", "caramel", "coconut", "hazelnut", "coffee", "lemon", "red-velvet"];
const DESIGNS = ["rose", "ivory", "pistachio", "cocoa", "lilac"];
const PIECES = ["raspberry", "strawberry", "macaron", "blossom", "petal", "kernel", "leaf", "curl"];

/** One picture per category, taken from a product that represents it well. */
const CATEGORY_PICTURES = {
  "birthday-cakes": "confetti-birthday-cake",
  "wedding-cakes": "ivory-wedding-cake",
  "custom-cakes": "design-your-cake",
  "chocolate-cakes": "noir-velours",
  cheesecakes: "basque-cheesecake",
  cupcakes: "vanilla-raspberry-cupcakes",
  cookies: "brown-butter-cookies",
  macarons: "macarons-box",
  doughnuts: "pistachio-doughnuts",
  brownies: "tahini-halva-brownies",
  "french-pastries": "fraisier",
  "arabic-sweets": "baklava-assortment",
  "dessert-boxes": "tasting-box",
  "gift-boxes": "signature-gift-box",
  seasonal: "clementine-hazelnut",
  "celebration-packages": "birthday-party-package",
};

/** Scenes that are not products. */
const SCENES = [{ slug: "__wedding", file: "scenes/wedding.png", view: "whole", az: 42, el: 13 }];

async function products() {
  const out = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${API}/api/v1/products?pageSize=48&page=${page}`, { headers: { "x-locale": "en" } });
    if (!res.ok) throw new Error(`Could not list products (${res.status}). Is the API running on ${API}?`);
    const j = await res.json();
    out.push(...j.items);
    if (page >= j.pages) break;
  }
  return out;
}

async function shoot(page, slug, view, target, { size = SIZE, height = size, samples = SAMPLES, extra = "", quality = 84, finish = (img) => img } = {}) {
  if (!force && existsSync(target)) return false;
  mkdirSync(dirname(target), { recursive: true });
  // The development servers may be restarting after a change: wait a little and try again.
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto(`${WEB}/render/${encodeURIComponent(slug)}?view=${view}&w=${size}&h=${height}&trace=${samples}${extra}`, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1" || document.querySelector("[data-render-error]"), null, { timeout: 600_000 });
      const err = await page.$("[data-render-error]");
      if (err) throw new Error(`${slug}: ${await err.textContent()}`);
      const url = await page.evaluate(() => document.querySelector(".trace-out canvas").toDataURL("image/png"));
      const png = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
      if (target.endsWith(".webp")) await (await finish(sharp(png))).webp({ quality, alphaQuality: 88, effort: 6 }).toFile(target);
      else await sharp(png).png({ compressionLevel: 9 }).toFile(target);
      return true;
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, attempt * 10_000));
    }
  }
}

/**
 * Turns traced grey glaze into one that takes any colour: the page lays it over a flavour's colour
 * in "hard light", where middle grey leaves the colour as it is.
 */
async function neutral(img) {
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const tones = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250) tones.push(data[i]);
  const middle = tones.sort((a, b) => a - b)[Math.floor(tones.length / 2)] || 128;
  for (let i = 0; i < data.length; i += 4) {
    const v = data[i] <= middle ? (data[i] / middle) * 128 : 128 + ((data[i] - middle) / (255 - middle)) * 127;
    data[i] = data[i + 1] = data[i + 2] = Math.round(v);
  }
  return sharp(data, { raw: info });
}

/** The podium stands in a lit hall, not in a dark studio: its shadow on the floor is lighter. */
async function airy(img) {
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 246 && data[i] + data[i + 1] + data[i + 2] < 150) data[i + 3] = Math.round(data[i + 3] * 0.5);
  return sharp(data, { raw: info });
}

const artOnly = args.includes("--art");
const list = artOnly ? [] : (await products()).filter((p) => only.length === 0 || only.includes(p.slug));
// Vulkan compiles the light tracer in a second; Direct3D needs minutes.
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=vulkan", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-watchdog"] });
const page = await browser.newPage({ viewport: { width: SIZE + 40, height: SIZE + 40 }, deviceScaleFactor: 1 });
const render = (f) => resolve(ROOT, "assets/renders", f);
const art = (f) => resolve(ROOT, "apps/web/src/art", f);
let made = 0;
// Never leave a browser behind that keeps the graphics card busy.
for (const stop of ["SIGINT", "SIGTERM"]) process.on(stop, () => browser.close().finally(() => process.exit(1)));
try {
  if (only.length === 0) {
    const set = (f) => resolve(ROOT, "apps/web/src/styles/theatre", f);
    if (await shoot(page, "__prop-glaze-pour", "whole", set("glaze-pour.webp"), { size: 900, extra: "&front=1", finish: neutral })) made++;
    if (await shoot(page, "__prop-glaze-edge", "whole", set("glaze-edge.webp"), { size: 2400, height: 200, quality: 55, extra: "&front=1", finish: neutral })) made++;
    // Phones load only the middle half of its length.
    if (force || !existsSync(set("glaze-edge-s.webp"))) await sharp(set("glaze-edge.webp")).extract({ left: 600, top: 0, width: 1200, height: 200 }).webp({ quality: 40, alphaQuality: 70, effort: 6 }).toFile(set("glaze-edge-s.webp"));
    for (const t of ["light", "dark"]) {
      if (await shoot(page, `__prop-podium-${t}`, "whole", set(`podium-${t}.webp`), { size: 1300, extra: "&wide=1.35", finish: airy })) made++;
      if (force || !existsSync(set(`podium-${t}-s.webp`))) await sharp(set(`podium-${t}.webp`)).resize(760).webp({ quality: 80, alphaQuality: 85, effort: 6 }).toFile(set(`podium-${t}-s.webp`));
    }
    for (const d of DESIGNS) if (await shoot(page, `__design-${d}`, "section", art(`design-${d}.webp`), { size: 900 })) made++;
    for (const f of FLAVOURS) if (await shoot(page, `__flavour-${f}`, "whole", art(`flavour-${f}.webp`), { size: 560 })) made++;
    for (const f of PIECES) if (await shoot(page, `__piece-${f}`, "whole", art(`piece-${f}.webp`), { size: 400 })) made++;
  }
  for (const p of list) {
    // Whole cake for the main picture; cut open for the second one (shown on hover and in the gallery).
    const whole = render(`products/${p.slug}.png`);
    const section = render(`products/${p.slug}-section.png`);
    if (await shoot(page, p.slug, "whole", whole)) made++;
    if (arranged(p)) {
      if (force || !existsSync(section)) copyFileSync(whole, section);
    } else if (await shoot(page, p.slug, "section", section)) made++;
    process.stdout.write(".");
  }
  if (only.length === 0 && !artOnly) {
    for (const [cat, slug] of Object.entries(CATEGORY_PICTURES)) {
      mkdirSync(render("categories"), { recursive: true });
      if (force || !existsSync(render(`categories/${cat}.png`))) copyFileSync(render(`products/${slug}${cat === "wedding-cakes" ? "" : "-section"}.png`), render(`categories/${cat}.png`));
    }
    for (const s of SCENES) if (await shoot(page, s.slug, s.view, render(s.file), { extra: `&az=${s.az}&el=${s.el}` })) made++;
  }
} finally {
  await browser.close();
}
console.log(`\n${made} pictures written to assets/renders/ and apps/web/src/art/`);
// The stage and ingredient pictures also as AVIF, a third of the size (apps/api/src/scripts/art-avif.ts).
if (made > 0 && (artOnly || only.length === 0)) spawnSync("npm", ["run", "assets:avif"], { cwd: ROOT, stdio: "inherit", shell: true });
