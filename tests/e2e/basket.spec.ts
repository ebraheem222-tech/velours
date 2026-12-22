import { expect, test, type Page } from "@playwright/test";
import { simpleProduct, watchErrors } from "./support";

// Something put in the bag: its cake flies from its picture into the small basket (lib/basket.ts,
// components/cart/MiniBasket.tsx), which stands in the bag's panel and in the quick view.

interface Seen {
  /** Where the flying picture was at every picture of the screen. */
  way: { x: number; top: number; bottom: number; size: number }[];
}

/** Follows every flight from the start. Everything moves at a quarter of its speed, so that a slow machine that misses pictures of the screen still sees where the cake ends. */
async function watchFlights(page: Page) {
  const browser = await page.context().newCDPSession(page);
  await browser.send("Animation.enable");
  await browser.send("Animation.setPlaybackRate", { playbackRate: 0.25 });
  await page.addInitScript(() => {
    const seen: Seen = ((window as unknown as { flight: Seen }).flight = { way: [] });
    const look = () => {
      const img = document.querySelector<HTMLImageElement>(".flight img");
      if (img && getComputedStyle(img).visibility === "visible" && img.offsetParent !== null) {
        const r = img.getBoundingClientRect();
        seen.way.push({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom, size: r.width });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return () => page.evaluate(() => (window as unknown as { flight: Seen }).flight.way);
}

/** What has landed: the middle of the newest cake in the basket. */
const landed = async (page: Page) => {
  const cake = page.locator("dialog[open] .basket [data-fresh]");
  await expect(cake).toBeVisible();
  await expect(page.locator("dialog[open] .basket [data-waiting]")).toHaveCount(0);
  // The flying picture is gone when its last sugar has fallen.
  await expect(page.locator(".flight")).toHaveCount(0);
  const box = (await cake.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width };
};

/** The flight ends as the cake in the basket: the same place and size, about half a cake above it. */
function expectHandedOver(way: Seen["way"], at: { x: number; y: number; size: number }) {
  const last = way.at(-1)!;
  expect(Math.abs(last.x - at.x)).toBeLessThan(14);
  expect(Math.abs(last.size - at.size)).toBeLessThan(at.size * 0.25);
  const above = at.y - (last.top + last.bottom) / 2;
  expect(above).toBeGreaterThan(at.size * 0.3);
  // It falls fast by then, so it was last seen a little before its end.
  expect(above).toBeLessThan(at.size * 1.5);
}

/** The quick view of the first card that has one. */
const quickView = async (page: Page) => {
  await page.goto("/en/shop");
  const button = page.locator(".card button[aria-label^='Quick look']").first();
  await button.click();
  const view = page.locator("dialog.sheet-center[open]");
  await view.locator("form button[type=submit]").waitFor();
  return { button, view, add: view.locator("form button[type=submit]") };
};

for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "on a computer", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test("a cake put in the bag flies into the small basket", async ({ page, request }) => {
      const problems = watchErrors(page);
      const way = await watchFlights(page);
      const product = await simpleProduct(request);
      await page.goto(`/ar/p/${product.slug}`);
      await page.locator(".gallery-stage img").first().waitFor();
      await page.locator("form button[type=submit]").first().click();
      await expect(page.locator("dialog.sheet-end[open]")).toBeVisible();
      await expect.poll(async () => (await way()).length).toBeGreaterThan(5);
      const at = await landed(page);

      const path = await way();
      expect(path[0]!.size).toBeGreaterThan(at.size * 1.5);
      expectHandedOver(path, at);
      // On the last part of its way it is not cut off at the top.
      for (const p of path.slice(Math.ceil(path.length * 0.6))) expect(p.top).toBeGreaterThan(-12);
      await expect(page.locator("dialog[open] li[data-newest]")).toHaveCount(1);
      expect(problems).toEqual([]);
    });

    test("the quick view stays open, and its own small basket takes one cake after the other", async ({ page }) => {
      const problems = watchErrors(page);
      const way = await watchFlights(page);
      const { view, add } = await quickView(page);
      await add.click();
      await expect(view.getByRole("status")).toHaveText("Added to your bag");
      await expect.poll(async () => (await way()).length).toBeGreaterThan(5);
      const first = await landed(page);
      expectHandedOver(await way(), first);

      // The next one moves neither the button nor the panel under the visitor's hand.
      const place = async () => (await add.boundingBox())!.y;
      const before = await place();
      const flown = (await way()).length;
      const answered = page.waitForResponse((r) => r.url().endsWith("/cart/items"));
      await add.click();
      const places = [await place()];
      await answered;
      places.push(await place());
      await expect.poll(async () => (await way()).length).toBeGreaterThan(flown + 5);
      places.push(await place());
      for (const y of places) expect(Math.abs(y - before)).toBeLessThan(2);
      const second = await landed(page);
      expectHandedOver(await way(), second);
      expect(problems).toEqual([]);
    });
  });
}

test("from the quick view to the bag and back to the page", async ({ page }) => {
  const { button, view, add } = await quickView(page);
  await add.click();
  await view.getByRole("button", { name: "View bag" }).click();
  await expect(page.locator("dialog.sheet-end[open] .basket-cake")).toHaveCount(1);
  await expect(view).toHaveCount(0);
  // The page behind it holds still, and the keyboard is back where it was afterwards.
  await expect(page.locator("html")).toHaveCSS("overflow-y", "hidden");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(page.getByRole("button", { name: "Bag (1)" })).toBeVisible();
  await expect(page.locator(".icon-basket[data-filled]")).toBeVisible();
});

test("of two lines of one product, the one just put in is in front and answers", async ({ page, request }) => {
  const list = await (await request.get("/api/v1/products?pageSize=48")).json();
  let slug = "";
  for (const card of list.items) {
    if (card.type !== "STANDARD") continue;
    const { product } = await (await request.get(`/api/v1/products/${card.slug}`)).json();
    if (product.optionGroups.some((g: { required: boolean }) => g.required)) continue;
    if (product.variants.filter((v: { inStock: boolean }) => v.inStock).length > 1) slug = product.slug;
    if (slug) break;
  }
  await page.goto(`/en/p/${slug}`);
  const sizes = page.locator("form fieldset label.choice:has(input[type=radio]:not([disabled]))");
  const add = page.getByRole("button", { name: "Add to bag" }).first();
  const newest = page.locator("dialog[open] li[data-newest]");
  const lines = page.locator("dialog[open] li:has(.qty)");
  for (const [size, count, place] of [[0, 1, 0], [1, 2, 1], [0, 2, 0]] as const) {
    await sizes.nth(size).click();
    await add.click();
    await expect(lines).toHaveCount(count);
    await landed(page);
    await expect(newest).toHaveCount(1);
    expect(await lines.evaluateAll((l) => l.findIndex((x) => x.hasAttribute("data-newest")))).toBe(place);
    await page.keyboard.press("Escape");
  }
});

test("an empty bag shows an empty basket", async ({ page }) => {
  await page.goto("/en/shop");
  await page.getByRole("button", { name: "Bag (0)" }).click();
  await expect(page.locator("dialog[open] .basket[data-empty]")).toBeVisible();
  await expect(page.locator("dialog[open] .basket-cake")).toHaveCount(0);
});

test("buying at once goes to the checkout, buys one, and has no panel over it", async ({ page, request }) => {
  const product = await simpleProduct(request);
  await page.goto(`/en/p/${product.slug}`);
  // A slow line, and somebody who presses again and again until something happens.
  await page.route(/\/en\/checkout/, async (route) => {
    await new Promise((go) => setTimeout(go, 1500));
    await route.continue();
  });
  await page.getByRole("button", { name: "Buy now" }).click();
  await page.evaluate(async () => {
    for (let i = 0; i < 24; i++) {
      document.querySelectorAll<HTMLButtonElement>("form button.btn").forEach((b) => b.click());
      await new Promise((go) => setTimeout(go, 50));
    }
  });
  await expect(page).toHaveURL(/\/en\/checkout/);
  const bag = await (await page.request.get("/api/v1/cart")).json();
  expect(bag.lines.map((l: { quantity: number }) => l.quantity)).toEqual([1]);
  await expect(page.locator("#co-name")).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test.describe("less motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("puts the cake in the basket without a flight", async ({ page, request }) => {
    const way = await watchFlights(page);
    const product = await simpleProduct(request);
    await page.goto(`/en/p/${product.slug}`);
    await page.locator("form button[type=submit]").first().click();
    await landed(page);
    expect(await way()).toEqual([]);
  });
});
