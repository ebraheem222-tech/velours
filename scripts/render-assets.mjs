#!/usr/bin/env node
/*
 * Draws the demo product pictures from the 3D cakes, so the store ships with original artwork
 * instead of photographs it has no licence for.
 *
 *   npm run assets:render            render pictures that do not exist yet
 *   npm run assets:render -- --force render everything again
 *   npm run assets:render -- noir-velours fraisier   only these products
 *
 * Needs the API (port 4050) and the storefront in development mode (port 3050) running, and
 * Google Chrome installed. Writes transparent PNGs to assets/renders/; `npm run db:seed` then
 * imports them. See docs/ASSETS.md.
 */
import { existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = process.env.WEB_URL ?? "http://localhost:3050";
const API = process.env.API_URL ?? "http://localhost:4050";
const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const SIZE = 1200;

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
const SCENES = [{ slug: "__wedding", file: "scenes/wedding.png", view: "whole", az: 55, el: 14 }];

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

async function shoot(page, slug, view, file, extra = "") {
  const target = resolve(ROOT, "assets/renders", file);
  if (!force && existsSync(target)) return false;
  mkdirSync(dirname(target), { recursive: true });
  await page.goto(`${WEB}/render/${encodeURIComponent(slug)}?view=${view}&w=${SIZE}&h=${SIZE}${extra}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1", null, { timeout: 60_000 });
  const err = await page.$("[data-render-error]");
  if (err) throw new Error(`${slug}: ${await err.textContent()}`);
  await page.locator(".render-stage canvas").screenshot({ path: target, omitBackground: true });
  return true;
}

const list = (await products()).filter((p) => only.length === 0 || only.includes(p.slug));
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=default", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: SIZE + 40, height: SIZE + 40 }, deviceScaleFactor: 1 });
let made = 0;
for (const p of list) {
  // Whole cake for the main picture; cut open for the second one (shown on hover and in the gallery).
  if (await shoot(page, p.slug, "whole", `products/${p.slug}.png`)) made++;
  if (await shoot(page, p.slug, "section", `products/${p.slug}-section.png`)) made++;
  process.stdout.write(".");
}
if (only.length === 0) {
  for (const [cat, slug] of Object.entries(CATEGORY_PICTURES)) if (await shoot(page, slug, "section", `categories/${cat}.png`, "&az=36")) made++;
  for (const s of SCENES) if (await shoot(page, s.slug, s.view, s.file, `&az=${s.az}&el=${s.el}`)) made++;
}
await browser.close();
console.log(`\n${made} pictures written to assets/renders/`);
