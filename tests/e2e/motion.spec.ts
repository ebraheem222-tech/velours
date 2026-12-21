import { expect, test, type Page } from "@playwright/test";

// The hero shows a picture of a cake and keeps it; only the curtain in front of it is drawn live. The
// film further down, where a cake is made while the visitor scrolls, plays on computers and phones.
// Visitors who ask for less motion get a still curtain, the still picture and the stages as a list.

/** Scrolls to a share of the story: 0 where it fills the screen, 1 where it is about to leave. */
const toStory = (page: Page, share: number) =>
  page.evaluate((share) => {
    const story = document.querySelector<HTMLElement>(".story")!;
    const box = story.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + box.top + Math.max(0, box.height - window.innerHeight) * share, behavior: "instant" });
  }, share);

/** The security policy must not block anything the live pictures need. */
function watchPolicy(page: Page): string[] {
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 200));
  });
  return blocked;
}

async function playsTheFilm(page: Page) {
  const blocked = watchPolicy(page);
  await page.goto("/en");
  await expect(page.locator(".hero-still img").first()).toBeVisible();
  await expect(page.locator(".hero-cake canvas")).toHaveCount(0);
  await page.waitForTimeout(2500);
  await toStory(page, 0.05);
  await expect(page.locator(".story-sticky[data-live=true] .story-film canvas")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator(".story-stage[data-active=true] h3")).toHaveText("Ingredients");
  await toStory(page, 0.5);
  await expect(page.locator(".story-stage[data-active=true] h3")).toHaveText("The layers");
  // While it runs the page's header makes way, and it is back when the film is over.
  await expect(page.locator("html")).toHaveAttribute("data-film", "");
  await expect(page.locator(".site-header")).not.toBeInViewport();
  await toStory(page, 1);
  await expect(page.locator(".story-stage[data-active=true] h3")).toHaveText("The finished cake");
  await expect(page.locator(".site-header")).toBeInViewport();
  await expect(page.locator(".story-stage[data-active=true] a")).toBeVisible();
  expect(blocked).toEqual([]);
}

test("the curtain is live and draws back by itself", async ({ page }) => {
  const blocked = watchPolicy(page);
  await page.goto("/en");
  await expect(page.locator(".th-live[data-on]")).toBeAttached();
  // The still curtain gives way to it.
  await expect(page.locator(".th-curtain").first()).toBeHidden();
  await expect(page.getByRole("link", { name: "Shop cakes" }).first()).toBeVisible();
  expect(blocked).toEqual([]);
});

test("the curtain starts for visitors who come from another page", async ({ page }) => {
  await page.goto("/en/shop");
  await page.locator(".site-header a[href='/en']").first().click();
  await page.waitForURL(/\/en\/?$/);
  await expect(page.locator(".th-live[data-on]")).toBeAttached();
});

test("the film plays on a large screen, and the hero keeps its picture", async ({ page }) => {
  test.setTimeout(90_000);
  await playsTheFilm(page);
});

test.describe("phones", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("play the film too, with one caption at a time", async ({ page }) => {
    test.setTimeout(90_000);
    await playsTheFilm(page);
    await expect(page.locator(".story-stage h3:visible")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("less motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("keeps the still curtain, the still picture and the list of stages", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator(".hero-still").first()).toBeVisible();
    await toStory(page, 0);
    await page.waitForTimeout(4000);
    await expect(page.locator(".th-live[data-on]")).toHaveCount(0);
    await expect(page.locator(".story canvas")).toHaveCount(0);
    await expect(page.locator(".story-stage h3:visible")).toHaveCount(5);
    await expect(page.locator(".story-still")).toBeVisible();
    await expect(page.locator(".hero-slice")).toHaveCount(0);
  });
});
