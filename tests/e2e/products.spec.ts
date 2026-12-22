import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, signIn, uniq, watchErrors } from "./support";

// Adding a product the easy way, as somebody in the bakery would who writes only one language.

const photo = (name: string) => ({ name: `${name}.png`, mimeType: "image/png", buffer: readFileSync(resolve(process.cwd(), `assets/renders/products/${name}.png`)) });

/** Calls the admin's API as the signed-in owner. */
async function owner(page: Page, method: "GET" | "PATCH" | "DELETE", path: string, data?: unknown) {
  const r = await page.request.fetch(`/api/v1/admin${path}`, { method, data, headers: { "X-Velours": "1", Origin: new URL(page.url()).origin } });
  expect(r.ok(), `${method} ${path}: ${r.status()}`).toBe(true);
  return r.status() === 204 ? null : r.json();
}

/** Takes what a test added out of the store again. */
async function tidy(page: Page, names: string[], categories: string[] = []) {
  for (const name of names) {
    const { items } = await owner(page, "GET", `/products?q=${encodeURIComponent(name)}`);
    for (const p of items) {
      if (p.status === "ACTIVE") await owner(page, "PATCH", `/products/${p.id}`, { status: "DRAFT" });
      await owner(page, "DELETE", `/products/${p.id}`);
    }
  }
  for (const id of categories) await owner(page, "DELETE", `/categories/${id}`);
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const nameField = (page: Page, label: string) => page.getByRole("textbox", { name: label, exact: true });

test("a cake is added in Arabic with photos, sizes and what is inside, and is in the store", async ({ page }) => {
  const problems = watchErrors(page);
  const name = `كعكة التجربة ${uniq()}`;
  await signIn(page, "/admin/products/new");
  try {
    await page.getByRole("link", { name: /كعكة أو حلويات/ }).click();
    await page.locator("input[data-photos]").setInputFiles([photo("basque-cheesecake"), photo("basque-cheesecake-section")]);
    await expect(page.locator(".pf-photos li")).toHaveCount(2);

    // Publishing too early says what is missing and publishes nothing.
    await nameField(page, "الاسم").fill(name);
    await button(page, "انشر في المتجر").click();
    await expect(page.getByRole("alert").filter({ hasText: "السعر" }).first()).toBeVisible();

    await button(page, "20 سم").click();
    await button(page, "16 سم").click();
    const sizes = page.locator(".pf-sizes > li");
    await expect(sizes).toHaveCount(2);
    // The smaller one comes first, whatever was tapped first.
    await expect(sizes.first()).toContainText("16 سم، تكفي 8");
    await sizes.first().getByLabel("السعر").fill("١٨٠");
    await button(page, "احسب باقي الأسعار").click();
    await expect(sizes.nth(1).getByLabel("السعر")).toHaveValue("265");

    await page.getByRole("button", { name: /ماذا في داخل الكعكة/ }).click();
    await page.getByRole("group", { name: "الإسفنج أو القاعدة" }).getByRole("button", { name: "فستق" }).click();
    await page.getByRole("group", { name: "الحشوات" }).getByRole("button", { name: "توت العليق" }).click();
    // What was chosen brings its allergens; they are still for the bakery to confirm.
    await expect(page.getByRole("group", { name: "مسببات الحساسية" }).getByRole("button", { name: "المكسرات" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("راجعت هذه القائمة مقابل الوصفة")).not.toBeChecked();

    await button(page, "انشر في المتجر").click();
    await expect(page.locator(".pf-done")).toBeVisible({ timeout: 60_000 });
    const address = await page.getByRole("link", { name: "شاهده في المتجر" }).getAttribute("href");
    expect(address).toMatch(/^\/ar\/p\/cake-[a-z0-9-]+$/);

    await page.goto(address!);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("كعكة التجربة");
    await expect(page.getByText("16 سم، تكفي 8").first()).toBeVisible();
    await expect(page.locator(".gallery-stage img").first()).toBeVisible();
    // The other languages show the Arabic name until somebody adds theirs.
    await page.goto(address!.replace("/ar/", "/en/"));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("كعكة التجربة");
    expect(problems).toEqual([]);
  } finally {
    await tidy(page, [name]);
  }
});

test("a tray of appetizers and a gift with it are added on a phone", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const problems = watchErrors(page);
  const [tray, gift] = [`صينية تجربة ${uniq()}`, `علبة تجربة ${uniq()}`];
  await signIn(page, "/admin/products");
  const before: { id: string }[] = await owner(page, "GET", "/categories");
  try {
    await page.getByRole("link", { name: "إضافة مقبلات" }).click();
    await nameField(page, "الاسم").fill(tray);
    await button(page, "صينية 24 قطعة").click();
    await page.locator(".pf-sizes > li").getByLabel("السعر").fill("120");
    await button(page, "تُقدَّم ساخنة").click();
    await expectNoSidewaysScroll(page);
    await button(page, "انشر في المتجر").click();
    await expect(page.locator(".pf-done")).toBeVisible({ timeout: 30_000 });
    const trayAt = (await page.getByRole("link", { name: "شاهده في المتجر" }).getAttribute("href"))!;

    await page.goto("/admin/products/new?kind=gift");
    await nameField(page, "الاسم").fill(gift);
    await page.getByRole("searchbox", { name: "ابحث في منتجاتك" }).fill(tray);
    await page.locator(".pf-finds").getByRole("button", { name: tray }).click();
    await button(page, `زيادة ${tray}`).click();
    await expect(page.locator(".pf-stepper .num")).toHaveText("2");
    await nameField(page, "السعر").fill("300");
    await expectNoSidewaysScroll(page);
    await button(page, "انشر في المتجر").click();
    await expect(page.locator(".pf-done")).toBeVisible({ timeout: 30_000 });
    const giftAt = (await page.getByRole("link", { name: "شاهده في المتجر" }).getAttribute("href"))!;

    await page.goto(giftAt);
    const inside = page.locator(".product-contents");
    await expect(inside).toContainText(tray);
    await expect(inside).toContainText("2");
    await page.goto(trayAt);
    await expect(page.getByText("تُقدَّم ساخنة").first()).toBeVisible();

    // One tap in the list takes it out of the store, another brings it back.
    await page.goto(`/admin/products?q=${encodeURIComponent(tray)}`);
    const shown = page.getByRole("switch").first();
    await expect(shown).toBeChecked();
    await shown.click();
    await expect(shown).not.toBeChecked();
    expect((await page.request.get(`/api/v1/products/${trayAt.split("/").pop()}`)).status()).toBe(404);
    await expect(shown).toBeEnabled();
    await shown.click();
    await expect(shown).toBeChecked();
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  } finally {
    const after: { id: string }[] = await owner(page, "GET", "/categories");
    await tidy(page, [gift, tray], after.map((c) => c.id).filter((id) => !before.some((b) => b.id === id)));
  }
});

test("a lost answer adds the product once, and nothing hidden or empty is published", async ({ page }) => {
  const problems = watchErrors(page);
  const name = `Test macarons ${uniq()}`;
  await signIn(page, "/admin/products/new?kind=cake", "en");
  try {
    const publish = button(page, "Publish in the store");
    const sizes = page.locator(".pf-sizes > li");
    await nameField(page, "Name").fill(name);
    await button(page, "One price").click();
    await nameField(page, "Price").fill("150");
    await page.getByLabel("Price before the discount").fill("200");

    // Another way to sell with nothing chosen yet: the price written before does not count for it.
    await button(page, "By box or piece").click();
    await publish.click();
    await expect(page.getByText("Choose at least one above.")).toBeInViewport();
    await button(page, "Box of 6").click();
    await expect(sizes.getByLabel("Price")).toHaveValue("150");
    await expect(page.locator(".pf-preview s")).toHaveCount(0);

    // Counted, but not yet how many.
    await button(page, "A counted number").click();
    await publish.click();
    const count = page.getByRole("group", { name: "How many are there now?" }).getByLabel("Box of 6");
    await expect(page.locator(".pf-bar")).toContainText("Still needed: how many there are");
    await expect(count).toHaveAttribute("aria-invalid", "true");
    await count.fill("4");

    // A ready answer that becomes something else loses its translations and its colour.
    await page.getByRole("button", { name: /Does the customer choose something/ }).click();
    await button(page, "+ Cream colour").click();
    await page.getByRole("group", { name: "Pink" }).getByRole("textbox").first().fill("Mint");
    await expect(page.getByRole("group", { name: "Mint" }).getByRole("button", { name: /Add Arabic/ })).toBeVisible();

    // The server adds it, but its answer never arrives.
    let sent = 0;
    await page.route("**/api/v1/admin/products", async (route) => {
      if (route.request().method() !== "POST" || sent++) return route.continue();
      await route.fetch();
      await route.abort("connectionreset");
    });
    await publish.click();
    await expect.poll(() => sent).toBe(1);
    await expect(publish).toBeEnabled({ timeout: 30_000 });
    await publish.click();
    await expect(page.locator(".pf-done")).toBeVisible({ timeout: 30_000 });
    const { items } = await owner(page, "GET", `/products?q=${encodeURIComponent(name)}`);
    expect(items).toHaveLength(1);
    const saved = await owner(page, "GET", `/products/${items[0].id}`);
    expect(saved).toMatchObject({ status: "ACTIVE", basePriceMinor: 15_000, compareAtMinor: null, variants: [{ stockQty: 4 }] });
    expect(saved.optionGroups[0].options[1]).toMatchObject({ name: { en: "Mint" }, color: null });

    // The one size is named on its page, though there is nothing to choose.
    await page.goto((await page.getByRole("link", { name: "See it in the store" }).getAttribute("href"))!);
    await expect(page.locator("form").getByText("Box of 6")).toBeVisible();
    expect(problems.filter((p) => !/ERR_CONNECTION_RESET|Failed to load resource/.test(p))).toEqual([]);
  } finally {
    await tidy(page, [name]);
  }
});

test("what happens while a photo or the product is on its way harms nothing", async ({ page }) => {
  const name = `Test slow line ${uniq()}`;
  await signIn(page, "/admin/products/new?kind=cake", "en");
  try {
    const publish = button(page, "Publish in the store");
    const sizes = page.locator(".pf-sizes > li");
    let letPhotoGo = () => {};
    const photoMayGo = new Promise<void>((go) => (letPhotoGo = go));
    await page.route("**/api/v1/admin/media", async (route) => {
      if (route.request().method() === "POST") await photoMayGo;
      await route.continue();
    });
    await nameField(page, "Name").fill(name);
    await button(page, "16 cm").click();
    await sizes.first().getByLabel("Price").fill("180");
    await page.locator("input[data-photos]").setInputFiles([photo("basque-cheesecake")]);
    await publish.click();

    // A size added while the photo travels has no price: it is asked for, not sold for nothing.
    await button(page, "22 cm").click();
    letPhotoGo();
    await expect(sizes.nth(1).getByLabel("Price")).toHaveAttribute("aria-invalid", "true", { timeout: 30_000 });
    expect((await owner(page, "GET", `/products?q=${encodeURIComponent(name)}`)).items).toHaveLength(0);
    await sizes.nth(1).getByLabel("Price").fill("320");

    // The page is closed after the product was sent and before the answer came.
    let arrived = () => {};
    const added = new Promise<void>((go) => (arrived = go));
    await page.route("**/api/v1/admin/products", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      arrived();
    });
    await publish.click();
    await added;
    await page.unroute("**/api/v1/admin/products");
    await page.reload();
    await expect(page.getByText(/was added the last time/)).toBeVisible({ timeout: 30_000 });
    await expect(nameField(page, "Name")).toHaveValue("");
    const { items } = await owner(page, "GET", `/products?q=${encodeURIComponent(name)}`);
    expect(items).toHaveLength(1);

    // Another way of selling is looked at and the product is hidden: its sizes, then its one price, stay.
    await page.goto(`/admin/products/${items[0].id}`);
    await button(page, "One price").click();
    await page.getByRole("textbox", { name: "Price", exact: true }).fill("150");
    await button(page, "Save changes").click();
    await expect.poll(async () => (await owner(page, "GET", `/products/${items[0].id}`)).basePriceMinor).toBe(15_000);
    await button(page, "By box or piece").click();
    await button(page, "Hide from the store").click();
    await expect.poll(async () => (await owner(page, "GET", `/products/${items[0].id}`)).status).toBe("DRAFT");
    expect((await owner(page, "GET", `/products/${items[0].id}`)).basePriceMinor).toBe(15_000);
    await expect(button(page, "One price")).toHaveAttribute("aria-pressed", "true");
  } finally {
    await tidy(page, [name]);
  }
});

test("a product that is still being saved is not offered as unfinished", async ({ page }) => {
  const name = `Test left early ${uniq()}`;
  await signIn(page, "/admin/products/new?kind=cake", "en");
  try {
    let letPhotoGo = () => {};
    const photoMayGo = new Promise<void>((go) => (letPhotoGo = go));
    await page.route("**/api/v1/admin/media", async (route) => {
      if (route.request().method() === "POST") await photoMayGo;
      await route.continue();
    });
    await nameField(page, "Name").fill(name);
    await button(page, "One price").click();
    await page.getByRole("textbox", { name: "Price", exact: true }).fill("90");
    await page.locator("input[data-photos]").setInputFiles([photo("basque-cheesecake")]);
    await button(page, "Publish in the store").click();
    // On to the next one while the photo travels.
    await page.getByRole("link", { name: "All products" }).click();
    await page.getByRole("link", { name: /Add a cake/ }).first().click();
    await expect(nameField(page, "Name")).toHaveValue("");
    letPhotoGo();
    await expect(page.getByText("Shown in the store", { exact: true })).toBeVisible({ timeout: 30_000 });
    // The person stays where they are, and the product has its photo.
    await expect(page).toHaveURL(/new\?kind=cake/);
    const { items } = await owner(page, "GET", `/products?q=${encodeURIComponent(name)}`);
    expect(items).toHaveLength(1);
    expect(items[0].image).not.toBeNull();
  } finally {
    await tidy(page, [name]);
  }
});

test("an unfinished product waits for its owner, and one that exists keeps its sizes when edited", async ({ page }) => {
  const problems = watchErrors(page);
  const name = `Test torte ${uniq()}`;
  await signIn(page, "/admin/products/new?kind=cake", "en");
  try {
    await nameField(page, "Name").fill(name);
    await button(page, "18 cm").click();
    await page.locator(".pf-sizes > li").getByLabel("Price").fill("200");
    // Typed a moment ago, and the page is closed by accident.
    await page.waitForTimeout(800);
    page.on("dialog", (d) => void d.accept());
    await page.goto("/admin/products");
    await page.goto("/admin/products/new?kind=cake");
    await expect(nameField(page, "Name")).toHaveValue(name);
    await expect(page.locator(".pf-sizes > li").getByLabel("Price")).toHaveValue("200");

    await button(page, "Save as draft").click();
    await expect(page).toHaveURL(/\/admin\/products\/(?!new)[a-z0-9-]+$/, { timeout: 30_000 });
    const id = page.url().split("/").pop()!;
    const first = await owner(page, "GET", `/products/${id}`);
    expect(first.status).toBe("DRAFT");

    // Every detail and the easy form are two views of the same product.
    await button(page, "24 cm").click();
    await page.locator(".pf-sizes > li").nth(1).getByLabel("Price").fill("320");
    // Another way of selling was only looked at: the sizes are still there.
    await button(page, "By box or piece").click();
    await expect(page.locator(".pf-sizes")).toHaveCount(0);
    await button(page, "Every detail").click();
    await expect(page.locator("#prices").getByLabel("Diameter (cm)")).toHaveCount(2);
    await button(page, "Easy form").click();
    await expect(page.locator(".pf-sizes > li")).toHaveCount(2);
    await button(page, "Publish in the store").click();
    await expect(button(page, "Hide from the store")).toBeVisible({ timeout: 30_000 });
    const then = await owner(page, "GET", `/products/${id}`);
    expect(then.status).toBe("ACTIVE");
    expect(then.variants.map((v: { priceMinor: number }) => v.priceMinor)).toEqual([20_000, 32_000]);
    expect(then.variants[0].id).toBe(first.variants[0].id);

    // A new one starts empty: what was saved is no longer kept.
    await page.goto("/admin/products/new?kind=cake");
    await expect(nameField(page, "Name")).toHaveValue("");
    expect(problems).toEqual([]);
  } finally {
    await tidy(page, [name]);
  }
});
