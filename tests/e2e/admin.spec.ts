import { expect, test } from "@playwright/test";
import { ownerLogin, placeOrder, revealHome, watchErrors } from "./support";

test("the admin refuses a wrong password", async ({ page }) => {
  await page.goto("/admin");
  await page.fill("#l-email", ownerLogin().email);
  await page.fill("#l-pass", "not-the-password-1");
  await page.click("form button[type=submit]");
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.locator(".side")).toHaveCount(0);
});

test("the owner signs in, sees today's work and opens an order", async ({ page, request }) => {
  await placeOrder(request);
  const problems = watchErrors(page);
  const { email, password } = ownerLogin();
  await page.goto("/admin");
  await page.fill("#l-email", email);
  await page.fill("#l-pass", password);
  await page.click("form button[type=submit]");
  await expect(page.locator(".side")).toBeVisible();

  await page.goto("/admin/orders");
  const link = page.locator("table.data tbody tr a[href*='/orders/']").first();
  await expect(link).toBeVisible();
  const number = (await link.textContent())!.match(/VL-[A-Z0-9]+/)![0];
  await link.click();
  await expect(page).toHaveURL(/\/admin\/orders\/[a-z0-9]+$/);
  await expect(page.getByText(number).first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("signed-out visitors cannot reach admin data", async ({ request }) => {
  const r = await request.get("/api/v1/admin/orders");
  expect(r.status()).toBe(401);
});

test("the owner uploads a video as a cinematic scene, publishes it, and the homepage plays it", async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchErrors(page);
  const { email, password } = ownerLogin();
  await page.goto("/admin/scenes");
  await page.fill("#l-email", email);
  await page.fill("#l-pass", password);
  await page.click("form button[type=submit]");
  await expect(page.locator(".side")).toBeVisible();
  // The admin opens in the store's first language; this test reads it in English.
  await page.locator(".topbar select").selectOption("en");
  await expect(page.locator(".scene-card").first()).toBeVisible();
  const before = await page.locator(".scene-card[data-kind=cinema]").evaluateAll((cards) => cards.map((c) => c.id));
  await page.getByRole("button", { name: /Add a cinematic scene/ }).click();
  await expect(page.locator(".scene-card[data-kind=cinema]")).toHaveCount(before.length + 1);
  const id = (await page.locator(".scene-card[data-kind=cinema]").evaluateAll((cards, known) => cards.map((c) => c.id).find((x) => !known.includes(x)), before))!;
  const card = page.locator(`#${id}`);
  await expect(card).toBeVisible();

  // A few seconds of video made by the browser itself: the test needs no file of its own. Dropped on
  // the scene as a merchant would drop a file from their computer.
  await card.locator(".video-drop").evaluate(async (zone) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
    const g = canvas.getContext("2d")!;
    const type = ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t))!;
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const start = performance.now();
    const timer = setInterval(() => {
      const t = (performance.now() - start) / 1000;
      g.fillStyle = `hsl(${(330 + t * 40) % 360} 60% 40%)`;
      g.fillRect(0, 0, 640, 360);
      g.fillStyle = "#fff";
      g.fillRect(40 + t * 120, 150, 60, 60);
    }, 33);
    rec.start(200);
    await new Promise((r) => setTimeout(r, 3000));
    rec.stop();
    await new Promise((r) => (rec.onstop = r));
    clearInterval(timer);
    const file = new File(parts, type.startsWith("video/mp4") ? "scene.mp4" : "scene.webm", { type: type.split(";")[0] });
    const dt = new DataTransfer();
    dt.items.add(file);
    zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(card.locator(".video-preview")).toBeVisible({ timeout: 60_000 });
  // The poster was made from the video's own frames.
  await expect(card.locator(".field img")).toBeVisible();
  await card.locator("fieldset").first().locator("input").nth(2).fill("Made this morning");
  await page.getByRole("button", { name: "Publish" }).click();
  await page.locator(".modal").getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator(".toasts")).toContainText("Published");

  try {
    // The storefront keeps a page's data for up to 20 seconds.
    await expect
      .poll(
        async () => {
          await page.goto("/en");
          // The scene sits further down: it arrives when the visitor comes near it.
          await revealHome(page);
          return page.locator(".cinema video").count();
        },
        { timeout: 90_000, intervals: [3_000, 6_000, 8_000] },
      )
      .toBeGreaterThan(0);
    const scene = page.locator(".cinema").filter({ hasText: "Made this morning" });
    await scene.scrollIntoViewIfNeeded();
    await expect(scene.locator(".scene-video")).toHaveAttribute("data-shown", "true", { timeout: 30_000 });
    await expect.poll(() => scene.locator("video").evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
    // Moving pictures can be stopped.
    await scene.getByRole("button", { name: "Pause the video" }).click();
    await expect.poll(() => scene.locator("video").evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  } finally {
    // The homepage goes back to how the other tests know it.
    await page.goto("/admin/scenes");
    await page.locator(`#${id}`).getByRole("button", { name: /^Remove/ }).click();
    await page.locator(".modal").getByRole("button", { name: "Confirm" }).click();
    await page.getByRole("button", { name: "Publish" }).click();
    await page.locator(".modal").getByRole("button", { name: "Confirm" }).click();
    await expect(page.locator(".toasts")).toContainText("Published");
  }
  expect(problems).toEqual([]);
});

test("the owner cuts a scene's video into frames, edits them, and the story plays them as the visitor scrolls", async ({ page }) => {
  test.setTimeout(300_000);
  const problems = watchErrors(page);
  const { email, password } = ownerLogin();
  await page.goto("/admin/scenes");
  await page.fill("#l-email", email);
  await page.fill("#l-pass", password);
  await page.click("form button[type=submit]");
  await expect(page.locator(".side")).toBeVisible();
  await page.locator(".topbar select").selectOption("en");
  const story = page.locator(".scene-card[data-kind=story]");
  await expect(story).toBeVisible();
  await story.locator(".video-drop").evaluate(async (zone) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
    const g = canvas.getContext("2d")!;
    const type = ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t))!;
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const start = performance.now();
    const timer = setInterval(() => {
      const t = (performance.now() - start) / 1000;
      g.fillStyle = `hsl(${(300 + t * 60) % 360} 55% 45%)`;
      g.fillRect(0, 0, 640, 360);
    }, 33);
    rec.start(200);
    await new Promise((r) => setTimeout(r, 2500));
    rec.stop();
    await new Promise((r) => (rec.onstop = r));
    clearInterval(timer);
    const dt = new DataTransfer();
    dt.items.add(new File(parts, type.startsWith("video/mp4") ? "story.mp4" : "story.webm", { type: type.split(";")[0] }));
    zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(story.locator(".video-preview")).toBeVisible({ timeout: 60_000 });
  await story.locator(".frames-field select").selectOption("60");
  await story.getByRole("button", { name: "Cut frames from the video" }).click();
  await expect(story.locator(".frames-strip li")).toHaveCount(60, { timeout: 120_000 });
  // Delete a run of frames: the first, then Shift on the fifth.
  await story.locator(".frames-cell").nth(0).click();
  await story.locator(".frames-cell").nth(4).click({ modifiers: ["Shift"] });
  await story.getByRole("button", { name: "Delete", exact: true }).click();
  await page.locator(".modal").getByRole("button", { name: "Confirm" }).click();
  await expect(story.locator(".frames-strip li")).toHaveCount(55);
  await page.getByRole("button", { name: "Publish" }).click();
  await page.locator(".modal").getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator(".toasts")).toContainText("Published");
  try {
    await expect
      .poll(
        async () => {
          await page.goto("/en");
          return page.locator(".story .frames-player").count();
        },
        { timeout: 90_000, intervals: [3_000, 6_000, 8_000] },
      )
      .toBeGreaterThan(0);
    await page.locator(".story").scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 1500);
    await expect(page.locator(".story .frames-player")).toHaveAttribute("data-shown", "true", { timeout: 30_000 });
    // The frames' own canvas only: no 3D film.
    await expect(page.locator(".story canvas:not(.frames-canvas)")).toHaveCount(0);
  } finally {
    await page.goto("/admin/scenes");
    const card = page.locator(".scene-card[data-kind=story]");
    await card.getByRole("button", { name: "Take the frames off this scene" }).click();
    await card.getByRole("button", { name: "Remove the video" }).click();
    await page.getByRole("button", { name: "Publish" }).click();
    await page.locator(".modal").getByRole("button", { name: "Confirm" }).click();
    await expect(page.locator(".toasts")).toContainText("Published");
  }
  expect(problems).toEqual([]);
});
