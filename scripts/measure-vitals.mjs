// npm run measure -- [out.json] [runs]
// Measures the Core Web Vitals (LCP, CLS, INP, plus FCP, TTFB and JavaScript size) of a running
// store in Google Chrome, with the browser's own performance APIs. Measure a production build
// (npm run build && npm start), never the development servers. Phones get Lighthouse-like
// slowdowns: 4x slower processor, 150 ms round trips, 1.6 Mbit/s download.
// BASE=https://staging.example.com measures another address; ONLY=/en/cart measures one page.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3050";
const out = process.argv[2] ?? "web-vitals.json";
const RUNS = Number(process.argv[3] ?? 3);

const PROFILES = {
  mobile: {
    context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true },
    cpu: 4,
    net: { offline: false, latency: 150, downloadThroughput: (1638.4 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
  },
  desktop: {
    context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    cpu: 1,
    net: { offline: false, latency: 40, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8 },
  },
};

// What to press on each page to measure responsiveness (INP). Each is tried; missing ones are skipped.
const ONLY = process.env.ONLY;
const ALL_PAGES = [
  { path: "/en", press: ["button[aria-label^='Bag']", "Escape", "header button:has-text('Cakes')", "header button[aria-label='Menu']", "Escape"] },
  { path: "/ar", press: ["header button[aria-label^='الحقيبة'], header button[aria-label^='السلة']", "Escape"] },
  { path: "/he", press: [] },
  { path: "/en/shop", press: ["main button >> nth=0", "Escape"] },
  { path: "/en/p/noir-velours", press: ["main button:has-text('Add to bag') >> nth=0"] },
  { path: "/en/build", press: ["label.opt:has(input[name='cb-size']) >> nth=3", "label.opt:has(input[name='cb-size']) >> nth=1", "label.opt-chip:has(input[name='cb-tiers']) >> nth=1"] },
  { path: "/en/flavours", press: ["main button >> nth=1", "main button >> nth=2"] },
  { path: "/en/cart", press: [] },
  { path: "/en/cart", fill: true, press: ["main button[aria-label*='more'], main button:has-text('+') >> nth=0"] },
];

const PAGES = ONLY ? ALL_PAGES.filter((p) => p.path === ONLY) : ALL_PAGES;

const INIT = `
  window.__v = { lcp: 0, lcpEl: "", cls: 0, inp: 0, n: 0 };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__v.lcp = e.renderTime || e.loadTime || e.startTime; window.__v.lcpEl = e.element ? (e.element.tagName + (e.element.className && typeof e.element.className === "string" ? "." + e.element.className.split(" ")[0] : "")) : (e.url || ""); } })
      .observe({ type: "largest-contentful-paint", buffered: true });
    let sv = 0, se = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) {
      if (e.hadRecentInput) continue;
      const first = se[0], last = se[se.length - 1];
      if (se.length && e.startTime - last.startTime < 1000 && e.startTime - first.startTime < 5000) { sv += e.value; se.push(e); } else { sv = e.value; se = [e]; }
      window.__v.cls = Math.max(window.__v.cls, sv);
    } }).observe({ type: "layout-shift", buffered: true });
    const ids = new Map();
    new PerformanceObserver((l) => { for (const e of l.getEntries()) {
      if (!e.interactionId) continue;
      ids.set(e.interactionId, Math.max(ids.get(e.interactionId) || 0, e.duration));
      window.__v.inp = Math.max(...ids.values()); window.__v.n = ids.size;
    } }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  } catch (err) { window.__v.err = String(err); }
`;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};

const browser = await chromium.launch({ channel: "chrome" });
const results = [];
// Warm the server once per page (a live server has its caches filled).
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  for (const pg of PAGES) await p.goto(BASE + pg.path, { waitUntil: "load" }).catch(() => {});
  await ctx.close();
}
for (const [name, prof] of Object.entries(PROFILES)) {
  for (const pg of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ ...prof.context, locale: "en-GB", timezoneId: "Asia/Jerusalem" });
      await ctx.addInitScript(INIT);
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", prof.net);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu });
      if (pg.fill) {
        // A cake in the bag first (same request the product page makes), still on the slow network.
        const { product } = await (await page.request.get(BASE + "/api/v1/products/noir-velours")).json();
        const v = product.variants.find((x) => x.isDefault) ?? product.variants[0];
        const r = await page.request.post(BASE + "/api/v1/cart/items", { headers: { "X-Velours": "1", Origin: BASE }, data: { productId: product.id, variantId: v?.id ?? null, quantity: 1, options: {} } });
        if (r.status() !== 201) throw new Error("could not fill the bag: " + r.status());
      }
      await page.goto(BASE + pg.path, { waitUntil: "load", timeout: 120000 });
      await page.waitForTimeout(3500);
      const load = await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const fcp = performance.getEntriesByName("first-contentful-paint")[0];
        const js = performance.getEntriesByType("resource").filter((r) => r.initiatorType === "script" || /\.js(\?|$)/.test(r.name)).reduce((s, r) => s + (r.transferSize || 0), 0);
        return { ttfb: nav ? nav.responseStart : null, fcp: fcp ? fcp.startTime : null, lcp: window.__v.lcp, lcpEl: window.__v.lcpEl, cls: window.__v.cls, jsKB: Math.round(js / 1024) };
      });
      // Interactions, then let the next frame paint.
      const pressed = [];
      for (const sel of pg.press) {
        try {
          if (sel === "Escape") {
            await page.keyboard.press("Escape");
          } else {
            const loc = page.locator(sel).first();
            if (!(await loc.count()) || !(await loc.isVisible())) continue;
            await loc.click({ timeout: 5000 });
            pressed.push(sel);
          }
          await page.waitForTimeout(900);
        } catch {
          /* skip what is not on this screen size */
        }
      }
      await page.waitForTimeout(600);
      const after = await page.evaluate(() => ({ inp: window.__v.inp, n: window.__v.n, cls: window.__v.cls }));
      runs.push({ ...load, inp: after.inp, interactions: after.n, pressed: pressed.length, clsAfter: after.cls });
      await ctx.close();
    }
    const row = {
      profile: name,
      path: pg.path + (pg.fill ? " (1 item)" : ""),
      ttfb: Math.round(median(runs.map((r) => r.ttfb))),
      fcp: Math.round(median(runs.map((r) => r.fcp))),
      lcp: Math.round(median(runs.map((r) => r.lcp))),
      lcpEl: runs[0].lcpEl,
      cls: Number(median(runs.map((r) => r.clsAfter)).toFixed(3)),
      inp: Math.round(median(runs.map((r) => r.inp))),
      interactions: runs[0].interactions,
      pressed: runs[0].pressed,
      jsKB: runs[0].jsKB,
      all: runs.map((r) => ({ lcp: Math.round(r.lcp), cls: Number(r.clsAfter.toFixed(3)), inp: Math.round(r.inp) })),
    };
    results.push(row);
    console.log(`${name.padEnd(7)} ${row.path.padEnd(20)} LCP ${String(row.lcp).padStart(5)} ms  CLS ${row.cls.toFixed(3)}  INP ${String(row.inp).padStart(4)} ms (${row.interactions} taps)  FCP ${row.fcp}  TTFB ${row.ttfb}  JS ${row.jsKB} KB  [${row.lcpEl}]`);
  }
}
await browser.close();
writeFileSync(out, JSON.stringify(results, null, 2));
