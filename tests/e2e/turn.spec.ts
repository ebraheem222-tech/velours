import { expect, test, type Page } from "@playwright/test";
import { watchErrors } from "./support";

// From one of a product's pictures to the next (components/product/Turn.tsx, lib/turn.ts): a knife cuts
// the cake and the piece is served, the piece comes back, or glaze runs over the one and off the other.

interface Seen {
  /** The turns in the order they began. */
  acts: string[];
  /** Pictures of the screen on which the stage had no picture that can be seen. */
  bare: number;
  /** The highest number of pictures that could be seen at once, each in its own place. */
  most: number;
}

async function watchTurns(page: Page) {
  await page.addInitScript(() => {
    const seen: Seen = ((window as unknown as { turns: Seen }).turns = { acts: [], bare: 0, most: 0 });
    let last: Element | null = null;
    const look = () => {
      const turn = document.querySelector(".turn");
      if (turn && turn !== last) seen.acts.push(turn.getAttribute("data-act")!);
      last = turn;
      const views = [...document.querySelectorAll<HTMLElement>(".gallery-stage [data-view]")].filter((v) => getComputedStyle(v).visibility === "visible");
      if (document.querySelector(".gallery-stage")) {
        seen.most = Math.max(seen.most, views.length);
        const img = views[0]?.querySelector("img");
        if (views.length === 0 || (turn && img && !(img.complete && img.naturalWidth > 0))) seen.bare += 1;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return () => page.evaluate(() => (window as unknown as { turns: Seen }).turns);
}

const thumb = (page: Page, i: number) => page.locator(".gallery-thumb").nth(i);
/** The picture on the stage once everything is still. */
const settled = async (page: Page) => {
  await expect(page.locator(".turn")).toHaveCount(0);
  await expect(page.locator(".gallery-stage [data-view]:not([data-waiting])")).toHaveCount(1);
  return page.locator(".gallery-stage [data-view]:not([data-waiting])").getAttribute("data-view");
};
const pictures = async (page: Page, slug: string) => {
  const { product } = await (await page.request.get(`/api/v1/products/${slug}`)).json();
  return [product.image.id, product.hoverImage.id] as [string, string];
};

for (const [name, size] of [["computer", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`the whole cake is cut open and put together again (${name})`, async ({ page }) => {
    await page.setViewportSize(size);
    const problems = watchErrors(page);
    const turns = await watchTurns(page);
    const [whole, open] = await pictures(page, "noir-velours");
    await page.goto("/ar/p/noir-velours");
    await page.locator(".gallery-stage img").first().waitFor();

    await thumb(page, 1).click();
    // The button answers at once, the picture follows.
    await expect(thumb(page, 1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('.turn[data-act="cut"]')).toHaveAttribute("aria-hidden", "true");
    // Nothing in the stage may scroll: on this page, written from right to left, it would wander.
    expect(await page.locator(".turn").evaluate((el) => getComputedStyle(el).overflowX)).toBe("clip");
    expect(await settled(page)).toBe(open);

    await thumb(page, 0).click();
    expect(await settled(page)).toBe(whole);
    const seen = await turns();
    expect(seen.acts).toEqual(["cut", "mend"]);
    expect(seen.bare).toBe(0);
    expect(seen.most).toBe(1);
    expect(problems).toEqual([]);
  });
}

test("cakes that cannot be cut change under running glaze", async ({ page }) => {
  const problems = watchErrors(page);
  const turns = await watchTurns(page);
  const [, second] = await pictures(page, "opera");
  await page.goto("/en/p/opera");
  await page.locator(".gallery-stage img").first().waitFor();
  await thumb(page, 1).click();
  expect(await settled(page)).toBe(second);
  const seen = await turns();
  expect(seen.acts).toEqual(["pour"]);
  expect(seen.bare).toBe(0);
  expect(problems).toEqual([]);
});

test("the last choice counts, however fast they follow each other", async ({ page }) => {
  const problems = watchErrors(page);
  const [whole, open] = await pictures(page, "fraisier");
  await page.goto("/en/p/fraisier");
  await page.locator(".gallery-stage img").first().waitFor();
  for (const i of [1, 0, 1, 0, 1]) await thumb(page, i).click();
  await expect(page.locator(".gallery-stage [data-view]:not([data-waiting])")).toHaveAttribute("data-view", open);
  expect(await settled(page)).toBe(open);
  await thumb(page, 0).click();
  await thumb(page, 1).click();
  await thumb(page, 0).click();
  await expect(page.locator(".gallery-stage [data-view]:not([data-waiting])")).toHaveAttribute("data-view", whole);
  await page.waitForTimeout(400);
  expect(await settled(page)).toBe(whole);
  expect(problems).toEqual([]);
});

test("the same picture is not offered twice", async ({ page }) => {
  // A box of macarons looks the same whole and cut open.
  await page.goto("/en/p/macarons-box");
  await page.locator(".gallery-stage img").first().waitFor();
  const pictures = await page.locator(".gallery-thumb img").evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src));
  expect(new Set(pictures.map((src) => /\.([0-9a-f]{10})/.exec(src)?.[1] ?? src)).size).toBe(pictures.length);
  expect(pictures.length).toBeLessThanOrEqual(1);
});

test("drumming on the buttons while a picture is loading does not empty the stage", async ({ page }) => {
  const turns = await watchTurns(page);
  const [, open] = await pictures(page, "noir-velours");
  await page.goto("/en/p/noir-velours");
  await page.locator(".gallery-stage img").first().waitFor();
  await page.waitForLoadState("networkidle");
  await slowPictures(page, 1800);
  // All within the time the knife takes.
  await page.evaluate(async () => {
    const press = (i: number) => document.querySelectorAll<HTMLElement>(".gallery-thumb")[i]!.click();
    for (const [i, after] of [[1, 180], [0, 150], [1, 0]] as const) {
      press(i);
      await new Promise((go) => setTimeout(go, after));
    }
  });
  expect(await settled(page)).toBe(open);
  expect((await turns()).bare).toBe(0);
});

/** From now on, pictures take this long to arrive. */
const slowPictures = (page: Page, ms: number) =>
  page.route(/\/(demo\/products|media|uploads)\//, async (route) => {
    await new Promise((go) => setTimeout(go, ms));
    await route.continue().catch(() => undefined);
  });

test("a change of mind brings the first picture back at once, also while the other is still loading", async ({ page }) => {
  const problems = watchErrors(page);
  const turns = await watchTurns(page);
  for (const [slug, acts] of [["opera", ["pour"]], ["noir-velours", ["cut"]]] as const) {
    const [first] = await pictures(page, slug);
    await page.goto(`/en/p/${slug}`);
    await page.locator(".gallery-stage img").first().waitFor();
    await page.waitForLoadState("networkidle");
    await slowPictures(page, 9000);
    await thumb(page, 1).click();
    await page.waitForTimeout(1200);
    await expect(page.locator(".turn")).toHaveCount(1);
    const began = Date.now();
    await thumb(page, 0).click();
    expect(await settled(page)).toBe(first);
    expect(Date.now() - began).toBeLessThan(1500);
    // The one that was given up does not come after all when its time is up.
    await page.waitForTimeout(2600);
    expect(await settled(page)).toBe(first);
    const seen = await turns();
    expect(seen.acts).toEqual(acts);
    expect(seen.bare).toBe(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
  expect(problems).toEqual([]);
});

test("who leaves the page in the middle finds their choice there, and nothing changes behind their back", async ({ page }) => {
  const [first, second] = await pictures(page, "opera");
  await page.goto("/en/p/opera");
  await page.locator(".gallery-stage img").first().waitFor();
  await page.waitForLoadState("networkidle");
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await slowPictures(page, 9000);
  await thumb(page, 1).click();
  await page.waitForTimeout(1000);
  await hide(true);
  await expect(page.locator(".turn")).toHaveCount(0);
  expect(await settled(page)).toBe(second);
  await hide(false);
  await thumb(page, 0).click();
  expect(await settled(page)).toBe(first);
  await page.waitForTimeout(3000);
  expect(await settled(page)).toBe(first);
});

test("the large view shows what was chosen, and the keyboard stays on the picture", async ({ page }) => {
  await page.goto("/en/p/noir-velours");
  await page.locator(".gallery-stage img").first().waitFor();
  const zoom = page.locator("button.gallery-zoom");
  await zoom.focus();
  await thumb(page, 1).dispatchEvent("click");
  await expect(page.locator(".turn")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".zoom-sheet img")).toHaveAttribute("src", /-section\./);
  await settled(page);
  await page.keyboard.press("Escape");
  await expect(page.locator(".zoom-sheet img")).toHaveCount(0);
  await expect(zoom).toBeFocused();
  await thumb(page, 0).dispatchEvent("click");
  await settled(page);
  await expect(zoom).toBeFocused();
});

test("the 3D view is fetched only when it is asked for", async ({ page }) => {
  await page.goto("/en/p/noir-velours");
  await page.locator(".gallery-stage img").first().waitFor();
  await page.waitForLoadState("networkidle");
  const scripts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "script") scripts.push(r.url());
  });
  const last = page.locator(".gallery-thumb").last();
  await last.hover();
  await last.focus();
  await page.waitForTimeout(800);
  expect(scripts).toEqual([]);
  await last.click();
  await expect(page.locator(".gallery-stage canvas")).toBeVisible();
  await expect(page.locator(".turn")).toHaveCount(0);
  expect(scripts.length).toBeGreaterThan(0);
});

test("a message on the cake stays whole while the cake is cut", async ({ page }) => {
  await page.goto("/en/p/noir-velours");
  await page.locator(".gallery-stage img").first().waitFor();
  // Letter by letter, as people type; too long to fit at full size.
  await page.getByLabel(/Message on the cake/).pressSequentially("Congratulations", { delay: 15 });
  const ink = page.locator("button.gallery-zoom .cake-writing-ink");
  await expect(ink).toHaveText("Congratulations");
  await page.evaluate(() => document.fonts.ready);
  const width = () => ink.evaluate((t) => (t as SVGTextElement).getComputedTextLength());
  expect(await width()).toBeLessThan(87);
  await thumb(page, 1).click();
  // On the piece and on the cake beside it, exactly as large as it was typed: one message, not three.
  const sizes = await page.locator(".turn").evaluate((turn) => ["button.gallery-zoom", ".turn-piece", ".turn-rest"].map((place) => Number((place.startsWith("button") ? document : turn).querySelector(`${place} .cake-writing-ink`)?.parentElement?.getAttribute("font-size"))));
  expect(sizes[0]).toBeGreaterThan(5);
  expect(sizes[1]).toBeCloseTo(sizes[0]!, 1);
  expect(sizes[2]).toBeCloseTo(sizes[0]!, 1);
  // The grooves darken what they are cut into, so the cake itself has to be there under them.
  await expect(page.locator(".turn-rest img")).toHaveCount(1);
  await settled(page);
  await expect(page.locator(".gallery-stage .cake-writing-ink")).toHaveCount(0);
});

test("a picture that is slow to come is waited for with the cake still on the stage", async ({ page }) => {
  const turns = await watchTurns(page);
  const [, open] = await pictures(page, "noir-velours");
  await page.goto("/en/p/noir-velours");
  await page.locator(".gallery-stage img").first().waitFor();
  await page.waitForLoadState("networkidle");
  await slowPictures(page, 1500);
  await thumb(page, 1).click();
  await page.waitForTimeout(1000);
  await expect(page.locator(".turn")).toHaveCount(1);
  expect(await settled(page)).toBe(open);
  expect((await turns()).bare).toBe(0);
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("the next picture is simply there", async ({ page }) => {
    const turns = await watchTurns(page);
    const [, open] = await pictures(page, "noir-velours");
    await page.goto("/en/p/noir-velours");
    await page.locator(".gallery-stage img").first().waitFor();
    await thumb(page, 1).click();
    expect(await settled(page)).toBe(open);
    expect((await turns()).acts).toEqual([]);
  });
});
