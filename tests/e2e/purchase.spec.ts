import { expect, test } from "@playwright/test";
import { simpleProduct, uniq, watchErrors } from "./support";

test("a guest buys a cake for pickup and pays with the test gateway", async ({ page, request }) => {
  const problems = watchErrors(page);
  const product = await simpleProduct(request);

  await page.goto(`/en/p/${product.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(product.name);
  await page.getByRole("button", { name: "Add to bag" }).first().click();

  await page.goto("/en/cart");
  await expect(page.getByText(product.name).first()).toBeVisible();
  await page.getByRole("link", { name: "Go to checkout" }).first().click();
  await expect(page).toHaveURL(/\/en\/checkout/);

  await page.fill("#co-name", "E2E Guest");
  await page.fill("#co-email", `e2e-${uniq()}@velours.test`);
  await page.fill("#co-phone", "050-1234567");
  await page.locator("label.choice", { has: page.locator('input[value="PICKUP"]') }).click();

  // The first day the kitchen can still take this order, then its first free time.
  await page.locator(".day-picker button.day:not([disabled])").first().click();
  await page.locator("label.choice", { has: page.locator('input[name="slot"]:not([disabled])') }).first().click();
  const sandbox = page.locator("label.choice", { has: page.locator('input[value="sandbox"]') });
  if (await sandbox.count()) await sandbox.click();
  await page.locator('input[name="acceptTerms"]').check();

  const pay = page.getByRole("button", { name: /^Pay / });
  const shownTotal = (await pay.textContent())!.replace(/^Pay\s*/, "").trim();
  await pay.click();

  // The test gateway: same signed notification path as a real provider.
  await expect(page).toHaveURL(/\/en\/sandbox-pay\//);
  await expect(page.getByText(shownTotal).first()).toBeVisible();
  await page.getByRole("button", { name: "Pay (test)" }).click();

  await expect(page).toHaveURL(/\/en\/order\/VL-/);
  // Greets the customer by first name.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thank you, E2E.");
  await expect(page.getByText(/We have your order\. Payment received\./)).toBeVisible();

  // The bag is empty after a paid order.
  const bag = await (await page.request.get("/api/v1/cart")).json();
  expect(bag.lines ?? []).toHaveLength(0);
  expect(problems).toEqual([]);
});

test("a declined test card keeps the order open to try again", async ({ page, request }) => {
  const product = await simpleProduct(request);
  await page.goto(`/en/p/${product.slug}`);
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await page.goto("/en/checkout");
  await page.fill("#co-name", "E2E Declined");
  await page.fill("#co-email", `e2e-${uniq()}@velours.test`);
  await page.fill("#co-phone", "050-7654321");
  await page.locator("label.choice", { has: page.locator('input[value="PICKUP"]') }).click();
  await page.locator(".day-picker button.day:not([disabled])").first().click();
  await page.locator("label.choice", { has: page.locator('input[name="slot"]:not([disabled])') }).first().click();
  await page.locator('input[name="acceptTerms"]').check();
  await page.getByRole("button", { name: /^Pay / }).click();

  await expect(page).toHaveURL(/\/en\/sandbox-pay\//);
  await page.getByRole("button", { name: "Simulate a declined card" }).click();
  await expect(page).toHaveURL(/\/en\/order\/VL-/);
  await expect(page.getByText(/Payment was cancelled/)).toBeVisible();
});

test("checkout explains what is missing instead of failing silently", async ({ page, request }) => {
  const product = await simpleProduct(request);
  await page.goto(`/en/p/${product.slug}`);
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await page.goto("/en/checkout");
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page).toHaveURL(/\/en\/checkout/);
});

test("a message typed for the cake is carved into its picture and goes to the bag", async ({ page }) => {
  const problems = watchErrors(page);
  await page.goto("/en/p/noir-velours");
  // Looking at the cut-open picture: writing brings the whole cake back, where the message goes.
  await page.locator(".gallery-thumb").nth(1).click();
  await page.getByLabel(/Message on the cake/).fill("Happy birthday Sara");
  // A message this long is written on two lines.
  await expect(page.locator(".gallery-stage .cake-writing-ink")).toHaveCount(2);
  await expect.poll(() => page.locator(".gallery-stage .cake-writing-ink").allTextContents().then((t) => t.join(" "))).toBe("Happy birthday Sara");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect
    .poll(async () => ((await (await page.request.get("/api/v1/cart")).json()).lines ?? []).map((l: { inscription?: string }) => l.inscription), { timeout: 20_000 })
    .toContain("Happy birthday Sara");
  expect(problems).toEqual([]);
});
