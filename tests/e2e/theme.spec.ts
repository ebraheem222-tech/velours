import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll, revealHome, watchErrors } from "./support";

// The store opens in the Rose Velours theme, which comes in light and dark. Where a merchant has
// published a theme without a dark twin there is nothing to switch, and these tests are skipped.
test.beforeEach(async ({ page }) => {
  await page.goto("/ar");
  const key = await page.locator("html").getAttribute("data-theme");
  test.skip(key !== "rose" && key !== "roseNoir", `the store uses the ${key} theme`);
});

test("light and dark: the switch changes the store and the choice is kept", async ({ page }) => {
  const problems = watchErrors(page);
  const html = page.locator("html");
  await page.goto("/en");
  const before = await html.getAttribute("data-mode");
  const after = before === "dark" ? "light" : "dark";
  const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const was = await ground();
  await page.locator(".theme-switch").click();
  await expect(html).toHaveAttribute("data-mode", after);
  await expect.poll(ground).not.toBe(was);
  // Drawn by the server in the chosen colours, on every page and in every language.
  const res = await page.request.get("/ar/shop");
  expect(await res.text()).toContain(`data-mode="${after}"`);
  await page.goto("/ar/shop");
  await expect(html).toHaveAttribute("data-mode", after);
  await page.locator(".theme-switch").click();
  await expect(html).toHaveAttribute("data-mode", before!);
  expect(problems).toEqual([]);
});

test("a card cuts its cake open under the pointer and for the keyboard", async ({ page }) => {
  await page.goto("/en/shop");
  const card = page.locator(".card-glaze:has(.art-cut)").first();
  const inside = card.locator(".art-inside");
  const price = card.locator(".gz-price");
  const shown = await price.textContent();
  await card.scrollIntoViewIfNeeded();
  await expect(inside).toHaveCSS("opacity", "0");
  await card.hover();
  await expect(inside).toHaveCSS("opacity", "1");
  await expect(card.locator(".art-whole")).not.toHaveCSS("transform", "none");
  // The slice is taken away, so it does not hide the layers.
  await expect(card.locator(".art-whole")).toHaveCSS("opacity", "0");
  await expect(price).toBeVisible();
  expect(await price.textContent()).toBe(shown);
  await page.mouse.move(2, 2);
  await expect(inside).toHaveCSS("opacity", "0");
  // Reached with Tab, like any link. A focus ring is only shown after a key press.
  await page.keyboard.press("Tab");
  await card.locator("a").first().focus();
  await expect(inside).toHaveCSS("opacity", "1");
});

test("the hero names every layer of its cake, inside the screen", async ({ page }) => {
  for (const path of ["/ar", "/en"]) {
    await page.goto(path);
    const names = page.locator(".hero-callouts li");
    await expect(names.first()).toBeVisible();
    // The same layers as the list that phones get.
    expect(await names.count()).toBe(await page.locator(".hero-legend .legend-item").count());
    const width = page.viewportSize()!.width;
    for (const box of await names.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      expect(box.left).toBeGreaterThan(0);
      expect(box.right).toBeLessThan(width);
    }
  }
});

test("the invitation to design a cake changes colour", async ({ page }) => {
  await page.goto("/en");
  await revealHome(page);
  const colours = page.locator(".peek-colours button");
  await colours.nth(3).scrollIntoViewIfNeeded();
  await colours.nth(3).click();
  await expect(colours.nth(3)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".peek-cakes img[data-on=true]")).toHaveCount(1);
  await expect(page.locator(".peek-cakes img[data-on=true]")).toHaveCSS("opacity", "1");
});

test("a pressed card opens its product", async ({ page }) => {
  const problems = watchErrors(page);
  await page.goto("/ar/shop");
  const link = page.locator(".card-glaze a").first();
  const href = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator(".gallery-stage img").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("the pressed cake travels to its page, which is drawn all the way", async ({ page }) => {
  // What the browser puts on the screen while one page changes into the other, as soon as it starts.
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((...a: Parameters<typeof start>) => {
      const change = start(...a);
      void change.ready.then(() => {
        const moving = document.getAnimations().map((x) => (x.effect as KeyframeEffect).pseudoElement);
        const layer = getComputedStyle(document.documentElement, "::view-transition");
        (window as unknown as { change: unknown }).change = { height: parseFloat(layer.height), cake: ["::view-transition-old(cake)", "::view-transition-new(cake)"].filter((p) => moving.includes(p)) };
      });
      return change;
    }) as typeof document.startViewTransition;
  });
  await page.goto("/ar/shop");
  await page.locator(".card-glaze a").first().click();
  await expect(page.locator(".gallery-stage img").first()).toBeVisible();
  const change = await page.waitForFunction(() => (window as unknown as { change?: { height: number; cake: string[] } }).change);
  const { height, cake } = (await change.jsonValue())!;
  // React shrinks this layer to nothing, and then none of it is drawn (motion.css).
  expect(height).toBeGreaterThan(300);
  expect(cake).toEqual(["::view-transition-old(cake)", "::view-transition-new(cake)"]);
});

test.describe("less motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("opens with the curtain already drawn back", async ({ page }) => {
    await page.goto("/ar");
    await expect(page.locator(".th-curtain").first()).toHaveCSS("visibility", "hidden");
    await expect(page.locator(".hero-title")).toBeVisible();
    await expect(page.locator(".theme-switch")).toBeVisible();
  });
});

test.describe("Arabic on a phone", () => {
  test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  test("no text is smaller than it can be read", async ({ page }) => {
    for (const path of ["/ar", "/ar/shop", "/ar/p/noir-velours", "/ar/build", "/ar/cart"]) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      // Arabic letters only: digits, prices and Latin names have no dots to lose.
      const small = await page.evaluate(() => {
        const out: string[] = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const text = walk.currentNode.textContent?.trim() ?? "";
          const el = walk.currentNode.parentElement;
          if (!el || !/[\u0621-\u064a]{2,}/.test(text) || el.closest("script, style, .sr-only, dialog:not([open])") || !el.checkVisibility()) continue;
          const size = parseFloat(getComputedStyle(el).fontSize);
          if (size < 13.5) out.push(`${size}px ${text.slice(0, 30)}`);
        }
        return out;
      });
      expect(small, path).toEqual([]);
      await expectNoSidewaysScroll(page);
    }
  });
  test("the card in the middle of the screen plays, one card at a time", async ({ page }) => {
    for (const path of ["/ar/shop", "/ar"]) {
      await page.goto(path);
      if (path === "/ar") await revealHome(page);
      await expect(page.locator("html")).toHaveAttribute("data-warm", "");
      const card = page.locator(".card-glaze:has(.art-cut)").first();
      // Two cards share a row and take turns; the first one's turn is a little below the middle.
      // Scrolled again until it settles: parts above may still be getting their real height.
      await expect
        .poll(
          async () => {
            await card.evaluate((el) => {
              const r = el.getBoundingClientRect();
              window.scrollTo({ top: window.scrollY + r.top + r.height / 2 - window.innerHeight * 0.6, behavior: "instant" });
            });
            await page.waitForTimeout(300);
            return card.getAttribute("data-on");
          },
          { timeout: 10_000 },
        )
        .toBe("true");
      await expect(card.locator(".art-inside")).toHaveCSS("opacity", "1");
      for (let i = 0; i < 8; i++) {
        await page.evaluate(() => window.scrollBy({ top: 170, behavior: "instant" }));
        await page.waitForTimeout(250);
        expect(await page.locator("[data-card][data-on=true]").count()).toBeLessThanOrEqual(1);
      }
    }
  });
});

test("a pointer passing over the cards opens one at most, and closes it behind it", async ({ page }) => {
  await page.goto("/en/shop");
  await expect(page.locator("html")).toHaveAttribute("data-warm", "");
  const cards = page.locator(".product-grid .card-glaze");
  await cards.nth(1).scrollIntoViewIfNeeded();
  const box = (await cards.nth(1).boundingBox())!;
  const open = () => page.locator(".art-inside").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity === "1").length);
  for (let x = box.x - box.width * 0.8; x < box.x + box.width * 1.8; x += box.width / 8) {
    await page.mouse.move(x, box.y + box.height * 0.4);
    await page.waitForTimeout(30);
    expect(await open()).toBeLessThanOrEqual(1);
  }
  await page.mouse.move(2, 2);
  await expect.poll(open).toBe(0);
});
