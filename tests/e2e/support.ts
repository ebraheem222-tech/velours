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
