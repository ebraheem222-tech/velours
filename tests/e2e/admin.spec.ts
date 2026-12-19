import { expect, test } from "@playwright/test";
import { ownerLogin, watchErrors } from "./support";

test("the admin refuses a wrong password", async ({ page }) => {
  await page.goto("/admin");
  await page.fill("#l-email", ownerLogin().email);
  await page.fill("#l-pass", "not-the-password-1");
  await page.click("form button[type=submit]");
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.locator(".side")).toHaveCount(0);
});

test("the owner signs in, sees today's work and opens an order", async ({ page }) => {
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
