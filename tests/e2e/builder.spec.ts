import { expect, test } from "@playwright/test";
import { watchErrors } from "./support";

test("the cake builder prices each choice and puts the design in the bag", async ({ page }) => {
  const problems = watchErrors(page);
  await page.goto("/en/build");
  const price = page.locator(".builder-foot .t-price");
  await expect(price).not.toHaveText("—");
  // The disclaimer that the preview is a guide, not a promise.
  await expect(page.getByText(/The 3D preview helps you plan/)).toBeVisible();

  const before = await price.textContent();
  await page.locator("label.opt", { has: page.locator('input[name="cb-size"]') }).filter({ hasText: "26 cm" }).click();
  await expect(price).not.toHaveText(before!);
  const chosen = (await price.textContent())!.trim();

  // Server check: the shop's own price for this design.
  await page.locator(".builder-foot").getByRole("button", { name: "Add to bag" }).click();
  await expect
    .poll(async () => (await (await page.request.get("/api/v1/cart")).json()).lines?.length ?? 0, { timeout: 20_000 })
    .toBeGreaterThan(0);

  await page.goto("/en/cart");
  await expect(page.getByText(chosen).first()).toBeVisible();
  expect(problems).toEqual([]);
});
