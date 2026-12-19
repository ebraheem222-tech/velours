import { expect, test } from "@playwright/test";

// The 3D hero is an extra: a still picture is always there first, and visitors who ask for less
// motion, or use a phone, keep the still picture only.

test("a large screen gets the 3D cake once the page has loaded", async ({ page }) => {
  // The security policy must not block anything the 3D scene needs.
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 200));
  });
  await page.goto("/en");
  await expect(page.locator(".hero-still").first()).toBeVisible();
  await expect(page.locator(".hero-cake[data-live=true] canvas").first()).toBeVisible({ timeout: 30_000 });
  expect(blocked).toEqual([]);
});

test.describe("less motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("keeps the still picture and starts no 3D scene", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator(".hero-still").first()).toBeVisible();
    await page.waitForTimeout(4000);
    await expect(page.locator(".hero-cake canvas")).toHaveCount(0);
  });
});

test.describe("phones", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("keep the still picture and start no 3D scene", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator(".hero-still").first()).toBeVisible();
    await page.waitForTimeout(4000);
    await expect(page.locator(".hero-cake canvas")).toHaveCount(0);
  });
});
