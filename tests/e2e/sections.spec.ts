import { expect, test } from "@playwright/test";
import { revealHome, watchErrors } from "./support";

test("the homepage arrives with its first screen, and the rest as the visitor scrolls", async ({ page, request }) => {
  const problems = watchErrors(page);
  const html = await (await request.get("/en")).text();
  // Only the first sections (and the film) are in the page itself; the others have their place kept.
  expect(html).toContain('class="defer"');
  await page.goto("/en");
  const waiting = await page.locator(".defer").count();
  expect(waiting).toBeGreaterThan(3);
  await revealHome(page);
  await expect(page.locator(".home > section").nth(5)).toBeAttached();
  expect(await page.locator(".home > section").count()).toBeGreaterThan(waiting);
  expect(problems).toEqual([]);
});

test("search engines get every section in the page itself", async ({ request }) => {
  const html = await (await request.get("/en", { headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } })).text();
  expect(html).not.toContain('class="defer"');
});

test("robots looking for weak spots get nothing", async ({ request }) => {
  for (const path of ["/.env", "/wp-login.php", "/en/wp-admin", "/wp-admin"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(404);
  }
});
