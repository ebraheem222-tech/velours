import { expect, test, type Page } from "@playwright/test";

// The hero shows a picture of a cake and keeps it; only the curtain in front of it is drawn live. The
// film further down, where a cake is made while the visitor scrolls, plays on computers and phones. On
// phones the parts of the page arrive on cue (components/motion/arrivals.ts), and what a pointer would
// set off plays in the middle of the screen.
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

  test("get the whole stage: sugar dust, searching lights and pieces drifting by the cake", async ({ page }) => {
    await page.goto("/ar");
    await expect(page.locator("canvas.th-motes")).toBeAttached();
    await expect(page.locator(".cake-floats img").first()).toBeVisible();
    const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => (a as CSSAnimation).animationName));
    await expect.poll(running).toEqual(expect.arrayContaining(["th-search-a", "th-search-b", "fl-bob"]));
  });

  // iPhones before iOS 26 and Firefox do not know animations driven by scrolling: there all of it comes on cue.
  for (const older of [false, true]) {
    test(`see each part of the page arrive${older ? ", without scroll-driven animation too" : ""}`, async ({ page }) => {
      if (older) {
        await page.addInitScript(() => {
          const real = CSS.supports.bind(CSS) as (...a: string[]) => boolean;
          CSS.supports = ((...a: string[]) => !a.join().includes("animation-timeline") && real(...a)) as typeof CSS.supports;
        });
        await page.route("**/*.css*", async (route) => {
          const res = await route.fetch();
          await route.fulfill({ response: res, body: (await res.text()).replaceAll("animation-timeline", "animation-unknown") });
        });
      }
      await page.goto("/ar");
      const heading = page.locator(".section-head").first();
      await expect(heading).toHaveAttribute("data-come", "wait");
      await expect(heading).toHaveCSS("opacity", "0");
      expect(await page.locator(".collection[data-come=wait]").count()).toBe(older ? await page.locator(".collection").count() : 0);
      // Down the whole page: whatever the visitor looks at has arrived, and nothing stays hidden.
      const hidden: string[] = [];
      for (let i = 0; i < 60; i++) {
        const end = await page.evaluate(() => {
          window.scrollBy({ top: window.innerHeight * 0.7, behavior: "instant" });
          return window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
        });
        // The sections ahead are being fetched meanwhile.
        await page.waitForTimeout(250);
        hidden.push(
          ...(await page.evaluate(() =>
            Array.from(document.querySelectorAll("[data-come=wait]"))
              .filter((e) => {
                const r = e.getBoundingClientRect();
                return r.bottom > 0 && r.top < window.innerHeight * 0.85 && r.right > 0 && r.left < window.innerWidth;
              })
              .map((e) => `${e.tagName}.${e.className}`),
          )),
        );
        if (end) break;
      }
      expect(hidden).toEqual([]);
      await expect(page.locator(".site-footer")).toBeInViewport();
      await expect(heading).toHaveCSS("opacity", "1");
      expect(await page.locator("[data-come=now]").count()).toBeGreaterThan(older ? 30 : 12);
    });
  }

  test("open the curtain of the collection in the middle of the screen", async ({ page }) => {
    await page.goto("/ar");
    const box = page.locator(".collection-link").first();
    await expect
      .poll(async () => {
        await box.evaluate((el) => {
          const r = el.getBoundingClientRect();
          window.scrollTo({ top: window.scrollY + r.top + r.height / 2 - window.innerHeight * 0.6, behavior: "instant" });
        });
        await page.waitForTimeout(300);
        return box.getAttribute("data-on");
      })
      .toBe("true");
    await expect(box).toHaveCSS("--open", "1");
    await expect(page.locator(".collection-link[data-on=true]")).toHaveCount(1);
  });

  test("play for a visitor who scrolled before the scripts were there", async ({ page }) => {
    // The scripts wait until the page has been scrolled, and nothing moves it afterwards.
    let go = () => {};
    const scrolled = new Promise<void>((done) => (go = done));
    await page.route("**/_next/**/*.js*", async (route) => {
      await scrolled;
      await route.continue();
    });
    await page.goto("/ar", { waitUntil: "commit" });
    const box = page.locator(".collection-link").first();
    await box.waitFor();
    await box.evaluate((el) => {
      const r = el.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + r.top + r.height / 2 - window.innerHeight * 0.6, behavior: "instant" });
    });
    await page.waitForTimeout(500);
    go();
    await expect(page.locator(".collection-link[data-on=true]")).toHaveCount(1);
  });

  test.describe("without scripts", () => {
    test.use({ javaScriptEnabled: false });
    test("find every part of the page in place", async ({ page }) => {
      await page.goto("/ar");
      await expect(page.locator(".section-head").first()).toHaveCSS("opacity", "1");
      await expect(page.locator("[data-come]")).toHaveCount(0);
    });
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
