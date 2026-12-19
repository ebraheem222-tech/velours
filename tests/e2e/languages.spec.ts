import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll, simpleProduct, watchErrors } from "./support";

const LOCALES = [
  { locale: "ar", dir: "rtl" },
  { locale: "he", dir: "rtl" },
  { locale: "en", dir: "ltr" },
] as const;

test.describe("languages and phone screens", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const { locale, dir } of LOCALES) {
    test(`${locale}: reads ${dir === "rtl" ? "right to left" : "left to right"} and fits a phone`, async ({ page, request }) => {
      const problems = watchErrors(page);
      const product = await simpleProduct(request);
      for (const path of ["", "/shop", `/p/${product.slug}`, "/build", "/flavours", "/cart", "/track"]) {
        await page.goto(`/${locale}${path}`);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expect(page.locator("html")).toHaveAttribute("dir", dir);
        await expect(page.locator("main")).toBeVisible();
        await expectNoSidewaysScroll(page);
      }
      expect(problems).toEqual([]);
    });
  }
});
