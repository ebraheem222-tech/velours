import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The owner's sign-in for the admin tests: E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD, or else the file
 * the first seed writes (.data/owner-login.txt). The password is only typed into the sign-in form.
 */
export function ownerLogin(): { email: string; password: string } {
  if (process.env.E2E_OWNER_EMAIL && process.env.E2E_OWNER_PASSWORD) {
    return { email: process.env.E2E_OWNER_EMAIL, password: process.env.E2E_OWNER_PASSWORD };
  }
  const file = resolve(process.cwd(), ".data/owner-login.txt");
  if (!existsSync(file)) throw new Error("Set E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD, or run the seed so .data/owner-login.txt exists.");
  const text = readFileSync(file, "utf8");
  return { email: /email:\s*(\S+)/.exec(text)![1]!, password: /password:\s*(\S+)/.exec(text)![1]! };
}

/** Signs the owner in to the admin, at the page asked for. */
export async function signIn(page: Page, path = "/admin", language: "ar" | "he" | "en" = "ar") {
  const { email, password } = ownerLogin();
  await page.context().addCookies([{ name: "vl_admin_lang", value: language, url: process.env.E2E_BASE_URL ?? "http://localhost:3050" }]);
  await page.goto(path);
  await page.fill("#l-email", email);
  await page.fill("#l-pass", password);
  await page.click("form button[type=submit]");
  await expect(page.locator(".topbar")).toBeVisible();
}

/** A product anyone can buy straight away (no required choices, in stock). */
export async function simpleProduct(request: APIRequestContext) {
  const list = await (await request.get("/api/v1/products?pageSize=48")).json();
  for (const card of list.items) {
    if (card.type !== "STANDARD") continue;
    const { product } = await (await request.get(`/api/v1/products/${card.slug}`)).json();
    if (product.optionGroups.some((g: { required: boolean }) => g.required)) continue;
    if (product.stockMode === "STOCKED" && !product.variants.some((v: { inStock: boolean }) => v.inStock)) continue;
    return { slug: product.slug as string, name: product.name.en as string };
  }
  throw new Error("no simple product in the catalogue");
}

/** A guest's unpaid pickup order, placed through the API: a new store has none of its own. */
export async function placeOrder(request: APIRequestContext) {
  const { slug } = await simpleProduct(request);
  const { product } = await (await request.get(`/api/v1/products/${slug}`)).json();
  const variant = product.variants.find((v: { isDefault: boolean; inStock: boolean }) => v.isDefault && v.inStock) ?? product.variants[0];
  const origin = new URL((await request.get("/")).url()).origin;
  const headers = { "X-Velours": "1", Origin: origin };
  const added = await request.post("/api/v1/cart/items", { headers, data: { productId: product.id, variantId: variant?.id ?? null, quantity: 1, options: {} } });
  expect(added.status(), await added.text()).toBe(201);
  const { days } = await (await request.get("/api/v1/checkout/availability?fulfillment=PICKUP&days=35")).json();
  const day = days.find((d: { open: boolean; slots: { available: boolean }[] }) => d.open && d.slots.some((s) => s.available));
  const placed = await request.post("/api/v1/checkout", {
    headers: { ...headers, "Idempotency-Key": `e2e-${uniq()}${uniq()}` },
    data: {
      name: "E2E Admin",
      email: `e2e-${uniq()}@velours.test`,
      phone: "050-1234567",
      paymentProvider: "sandbox",
      acceptTerms: true,
      locale: "en",
      fulfillment: "PICKUP",
      date: day.day,
      slot: day.slots.find((s: { available: boolean }) => s.available).key,
    },
  });
  expect(placed.status(), await placed.text()).toBe(201);
}

/** Collects what goes wrong on a page: script errors, failed requests and console errors. */
export function watchErrors(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`script error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text().slice(0, 300)}`);
  });
  page.on("response", (r) => {
    // 401 from "who is signed in?" is how a guest is told they are a guest.
    if (r.status() >= 500 || (r.status() >= 400 && r.status() !== 401 && r.status() !== 404)) problems.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return problems;
}

/**
 * Nothing on the page is wider than the screen (no sideways scrolling). Compared with the page's own
 * box, not window.innerWidth: a phone zooms out to fit an over-wide page, which widens innerWidth too.
 */
export async function expectNoSidewaysScroll(page: Page) {
  const screen = page.viewportSize()!.width;
  const { scroll, client, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth, inner: window.innerWidth }));
  expect(scroll, `${page.url()} is wider than the screen`).toBeLessThanOrEqual(client + 1);
  expect(inner, `${page.url()} made the phone zoom out`).toBeLessThanOrEqual(screen + 1);
}

export const uniq = () => Math.random().toString(36).slice(2, 8);

/**
 * Scrolls the homepage down a screen at a time until every section has arrived (they are fetched as
 * the visitor comes near them), then back to the top.
 */
export async function revealHome(page: Page) {
  for (let i = 0; i < 80; i++) {
    // In the page itself: a section may arrive between finding its place and scrolling to it.
    const left = await page.evaluate(() => {
      const next = document.querySelector(".defer");
      next?.scrollIntoView({ block: "center", behavior: "instant" });
      return document.querySelectorAll(".defer").length;
    });
    if (left === 0) break;
    await page.waitForTimeout(300);
  }
  await expect(page.locator(".defer")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}
