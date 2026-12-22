import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bakeDay } from "../src/modules/orders/service";
import { type Client, ownerClient, startApi } from "./helpers";

/*
 * Adding products the easy way: only a name in one language, a price and a kind are needed. The store
 * writes the address itself, and appetizers and gifts are kinds of their own.
 */
let api: Awaited<ReturnType<typeof startApi>>;
let owner: Client;
beforeAll(async () => {
  api = await startApi();
  owner = await ownerClient(api);
});
afterAll(async () => {
  await api?.close();
});

const make = (body: object) => owner.post("/api/v1/admin/products", { status: "ACTIVE", basePriceMinor: 5000, ...body });
const inStore = (slug: string) => api.visitor().get(`/api/v1/products/${slug}`);

describe("adding a product with only its name", () => {
  it("writes the web address from an Arabic name, and a new one each time", async () => {
    const first = await make({ name: { ar: "كعكة الفستق الجديدة" } });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.slug).toBe("cake-pistachio-jdyda");
    const second = await make({ slug: "", name: { ar: "كعكة الفستق الجديدة" } });
    expect(second.body.slug).toBe("cake-pistachio-jdyda-2");
    const third = await make({ name: { ar: "كعكة الفستق الجديدة" } });
    expect(third.body.slug).toBe("cake-pistachio-jdyda-3");
    expect((await inStore("cake-pistachio-jdyda-2")).body.product.name).toEqual({ ar: "كعكة الفستق الجديدة" });
  });

  it("has an address even for a name with no letters", async () => {
    const r = await make({ type: "APPETIZER", name: { ar: "🥟" } });
    expect(r.status).toBe(201);
    expect(r.body.slug).toMatch(/^appetizer(-\d+)?$/);
  });

  it("keeps its address when it is saved without one, and says when a chosen one is taken", async () => {
    const a = await make({ name: { en: "Address keeper" } });
    const saved = await owner.put(`/api/v1/admin/products/${a.body.id}`, { name: { en: "Another name" }, basePriceMinor: 6000, status: "ACTIVE" });
    expect(saved.body.slug).toBe("address-keeper");
    const taken = await make({ slug: "address-keeper", name: { en: "Someone else" } });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ code: "slug_taken", details: [{ path: "slug" }] });
  });
});

describe("a product that is saved again", () => {
  it("is added once when the first answer was lost and the form sends it again", async () => {
    const id = crypto.randomUUID();
    const first = await make({ id, name: { en: "Sent twice" }, variants: [{ name: { en: "One" }, priceMinor: 7000 }] });
    const again = await make({ id, name: { en: "Sent twice" }, variants: [{ name: { en: "One" }, priceMinor: 8000 }] });
    expect([first.status, again.status], JSON.stringify(again.body)).toEqual([201, 201]);
    expect(again.body).toEqual({ id, slug: "sent-twice" });
    const found = (await owner.get(`/api/v1/admin/products?q=${encodeURIComponent("sent twice")}`)).body.items;
    expect(found).toHaveLength(1);
    // What was sent last counts, with one size and not two.
    expect((await inStore("sent-twice")).body.product.variants).toMatchObject([{ priceMinor: 8000 }]);
    expect((await make({ id: "../x", name: { en: "Odd id" } })).status).toBe(400);
  });

  it("writes the price that was stored into the log", async () => {
    const sizes = (low: number) => ({ variants: [{ name: { en: "S" }, priceMinor: low }, { name: { en: "L" }, priceMinor: 9000 }] });
    const r = await make({ name: { en: "Logged price" }, ...sizes(5000) });
    await owner.put(`/api/v1/admin/products/${r.body.id}`, { name: { en: "Logged price" }, status: "ACTIVE", basePriceMinor: 5000, ...sizes(7000) });
    const log = (await owner.get("/api/v1/admin/audit?pageSize=20")).body.items.find((x: { entityId: string; action: string }) => x.entityId === r.body.id && x.action === "product.update");
    expect(log.after.basePriceMinor).toBe(7000);
    // Also when it came as a new product whose first answer was lost.
    await make({ id: r.body.id, name: { en: "Another cake" } });
    const again = (await owner.get("/api/v1/admin/audit?pageSize=20")).body.items.find((x: { entityId: string; action: string }) => x.entityId === r.body.id && x.action === "product.update");
    expect(again).toMatchObject({ before: { name: { en: "Logged price" }, basePriceMinor: 7000 }, after: { name: { en: "Another cake" } } });
  });

  it("is never on sale for nothing", async () => {
    const free = await make({ name: { en: "For nothing" }, basePriceMinor: 0 });
    expect([free.status, free.body.error.code]).toEqual([400, "needs_price"]);
    const oneSize = await make({ name: { en: "One size for nothing" }, variants: [{ name: { en: "S" }, priceMinor: 5000 }, { name: { en: "L" }, priceMinor: 0 }] });
    expect(oneSize.body.error.code).toBe("needs_price");
    expect((await make({ name: { en: "Not on sale yet" }, status: "DRAFT", basePriceMinor: 0 })).status).toBe(201);
  });
});

describe("the kitchen's day", () => {
  it("bakes big cakes the day before, appetizers fresh, and nothing on a day that is over", () => {
    const item = (productType: string, capacityUnits: number) => ({ productType, capacityUnits });
    const on = (i: ReturnType<typeof item>, today = "2026-12-01") => bakeDay(i, "2026-12-10", today);
    expect(on(item("STANDARD", 1))).toBe("2026-12-10");
    expect(on(item("STANDARD", 3))).toBe("2026-12-09");
    expect(on(item("CUSTOM_CAKE", 1))).toBe("2026-12-09");
    expect(on(item("APPETIZER", 6))).toBe("2026-12-10");
    expect(on(item("STANDARD", 3), "2026-12-10")).toBe("2026-12-10");
  });
});

describe("how many there are", () => {
  it("is counted from the sizes when there are any", async () => {
    const stocked = (a: number, b: number) => ({ stockMode: "STOCKED", stockQty: 25, variants: [{ name: { en: "Box of 6" }, priceMinor: 5000, stockQty: a }, { name: { en: "Box of 12" }, priceMinor: 9000, stockQty: b }] });
    const r = await make({ name: { en: "Counted boxes" }, ...stocked(0, 3) });
    const card = async () => (await inStore(r.body.slug)).body.product;
    expect(await card()).toMatchObject({ available: true, lowStock: true, variants: [{ inStock: false }, { inStock: true }] });
    await owner.put(`/api/v1/admin/products/${r.body.id}`, { name: { en: "Counted boxes" }, status: "ACTIVE", basePriceMinor: 5000, ...stocked(0, 0) });
    expect(await card()).toMatchObject({ available: false, lowStock: false });
  });

  it("is what the overview warns about: by size, and only when few are left", async () => {
    const counted = (name: string, ...each: number[]) => ({ name: { en: name }, stockMode: "STOCKED", variants: each.map((stockQty, i) => ({ name: { en: `Box ${i + 1}` }, priceMinor: 5000, stockQty })) });
    const many = await make(counted("Plenty of boxes", 20, 20));
    const few = await make(counted("Hardly any boxes", 0, 2));
    const low = (await owner.get("/api/v1/admin/dashboard")).body.attention?.lowStock ?? (await owner.get("/api/v1/admin/dashboard")).body.lowStock;
    expect(low.find((p: { id: string }) => p.id === few.body.id)).toMatchObject({ stockQty: 2 });
    expect(low.some((p: { id: string }) => p.id === many.body.id)).toBe(false);
  });

  it("stays unknown until somebody writes it", async () => {
    const r = await make({ name: { en: "Not counted yet" }, status: "DRAFT", stockMode: "STOCKED" });
    const saved = async () => (await owner.get(`/api/v1/admin/products/${r.body.id}`)).body;
    expect((await saved()).stockQty).toBeNull();
    await owner.put(`/api/v1/admin/products/${r.body.id}`, { name: { en: "Not counted yet" }, status: "DRAFT", basePriceMinor: 5000, stockMode: "STOCKED", variants: [{ name: { en: "Box" }, priceMinor: 5000 }] });
    expect((await saved()).variants[0].stockQty).toBeNull();
    // One tap in the list asks for it as well: it would be shown as sold out.
    const shown = await owner.patch(`/api/v1/admin/products/${r.body.id}`, { status: "ACTIVE" });
    expect([shown.status, shown.body.error.code]).toEqual([400, "needs_stock"]);
  });

  it("is the product's own again when none of its sizes is on sale", async () => {
    const size = { name: { en: "Box" }, priceMinor: 5000, stockQty: 2 };
    const body = { name: { en: "Sizes switched off" }, status: "ACTIVE", basePriceMinor: 5000, stockMode: "STOCKED", stockQty: 25 };
    const r = await make({ ...body, variants: [size] });
    await owner.put(`/api/v1/admin/products/${r.body.id}`, { ...body, variants: [{ ...size, isActive: false }] });
    expect((await inStore(r.body.slug)).body.product).toMatchObject({ available: true, lowStock: false });
    const row = (await owner.get("/api/v1/admin/inventory")).body.products.find((p: { id: string }) => p.id === r.body.id);
    expect(row).toMatchObject({ stockQty: 25, variants: [] });
  });
});

describe("appetizers and gifts", () => {
  it("sells an appetizer, lists it under its kind and shows its category as one for appetizers", async () => {
    const cat = await owner.post("/api/v1/admin/categories", { name: { ar: "مقبلات", he: "מתאבנים", en: "Appetizers" } });
    expect(cat.status, JSON.stringify(cat.body)).toBe(201);
    expect(cat.body.slug).toBe("appetizers");
    const r = await make({
      type: "APPETIZER",
      name: { ar: "صينية سمبوسك" },
      categoryId: cat.body.id,
      variants: [
        { name: { ar: "صينية، 24 قطعة" }, priceMinor: 9000 },
        { name: { ar: "صينية، 12 قطعة" }, priceMinor: 5000 },
      ],
    });
    expect(r.body.slug).toBe("tray-sambusak");
    const p = (await inStore("tray-sambusak")).body.product;
    expect(p.type).toBe("APPETIZER");
    // The cheapest size is the price lists show and filter by.
    expect((await owner.get(`/api/v1/admin/products/${r.body.id}`)).body.basePriceMinor).toBe(5000);

    const listed = await owner.get("/api/v1/admin/products?kind=appetizer&pageSize=100");
    expect(listed.body.items.map((x: { slug: string }) => x.slug)).toContain("tray-sambusak");
    expect(new Set(listed.body.items.map((x: { type: string }) => x.type))).toEqual(new Set(["APPETIZER"]));
    const cakes = await owner.get("/api/v1/admin/products?kind=cake&pageSize=100");
    expect(cakes.body.items.some((x: { type: string }) => x.type === "APPETIZER" || x.type === "GIFT_BOX")).toBe(false);

    const kinds = Object.fromEntries((await owner.get("/api/v1/admin/categories")).body.map((c: { slug: string; kinds: string[] }) => [c.slug, c.kinds]));
    expect(kinds.appetizers).toEqual(["appetizer"]);
    expect(kinds["birthday-cakes"]).toEqual(["cake"]);
    expect(kinds["gift-boxes"]).toContain("gift");

    // In the store: under its own category, and found by its Arabic name.
    expect((await api.visitor().get("/api/v1/products?category=appetizers")).body.items).toHaveLength(1);
    expect((await api.visitor().get(`/api/v1/products?q=${encodeURIComponent("سمبوسك")}`)).body.items[0].slug).toBe("tray-sambusak");
  });

  it("shows a category without a picture of its own with its first product's", async () => {
    const cat = await owner.post("/api/v1/admin/categories", { name: { en: "Salads" } });
    const shown = async () => (await api.visitor().get("/api/v1/bootstrap")).body.categories.find((c: { id: string }) => c.id === cat.body.id);
    expect((await shown()).image).toBeNull();
    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#7a9a4a" } }).png().toBuffer();
    const photo = await owner.upload("/api/v1/admin/media", { name: "salad.png", type: "image/png", bytes: png });
    const r = await make({ type: "APPETIZER", name: { en: "Green salad" }, categoryId: cat.body.id, media: [{ mediaId: photo.body.id, role: "HERO" }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((await shown()).image.id).toBe(photo.body.id);
  });

  it("tells the customer what a gift box holds", async () => {
    const all = (await owner.get("/api/v1/admin/products?kind=cake&status=ACTIVE&pageSize=10")).body.items;
    const [one, two] = [all[0], all[1]];
    const r = await make({ type: "GIFT_BOX", name: { ar: "هدية العيد" }, bundleItems: [{ productId: one.id, quantity: 2 }, { productId: two.id, quantity: 1 }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const contents = () => inStore(r.body.slug).then((x) => x.body.product.contents as { slug: string | null; quantity: number; name: object }[]);
    expect(await contents()).toEqual(expect.arrayContaining([expect.objectContaining({ slug: one.slug, quantity: 2 }), expect.objectContaining({ slug: two.slug, quantity: 1 })]));
    // The editor gets their names and pictures along with the box.
    const loaded = (await owner.get(`/api/v1/admin/products/${r.body.id}`)).body;
    expect(loaded.bundleItems.find((b: { quantity: number }) => b.quantity === 2).product).toMatchObject({ id: one.id, name: one.name, basePriceMinor: one.basePriceMinor });
    // Something hidden from the store is still in the box, but its page is not linked.
    await owner.patch(`/api/v1/admin/products/${one.id}`, { status: "DRAFT" });
    expect((await contents()).find((c) => c.quantity === 2)).toMatchObject({ slug: null, name: one.name });
    // It cannot be deleted from under the gift either.
    const refused = await owner.del(`/api/v1/admin/products/${one.id}`);
    expect([refused.status, refused.body.error.code, refused.body.error.details[0].name]).toEqual([400, "in_gift", { ar: "هدية العيد" }]);
    await owner.patch(`/api/v1/admin/products/${one.id}`, { status: "ACTIVE" });
  });

  it("shows gifts of every category among the gifts, and packages where they were", async () => {
    const r = await make({ type: "GIFT_BOX", name: { en: "Loose gift" } });
    const slugs = async (q: string) => (await api.visitor().get(`/api/v1/products?pageSize=48&${q}`)).body.items.map((x: { slug: string }) => x.slug);
    expect(await slugs("category=gift-boxes&gifts=1")).toContain(r.body.slug);
    expect(await slugs("category=gift-boxes")).not.toContain(r.body.slug);
    const packages = await slugs("category=celebration-packages");
    expect(packages.length).toBeGreaterThan(0);
    expect((await slugs("category=gift-boxes&gifts=1")).filter((s: string) => packages.includes(s))).toEqual([]);
  });

  it("asks for a gift's allergens again when something in it changes", async () => {
    const nuts = { name: { en: "Nut cookies" }, status: "ACTIVE", basePriceMinor: 3000 };
    const inside = await make({ ...nuts, allergens: ["milk"], confirmAllergens: true });
    const gift = await make({ type: "GIFT_BOX", name: { en: "Cookie gift" }, allergens: ["gluten", "milk"], confirmAllergens: true, bundleItems: [{ productId: inside.body.id, quantity: 1 }] });
    const confirmed = async () => (await inStore(gift.body.slug)).body.product.allergensConfirmed;
    // The gift names gluten already: nothing new for whoever reads its list.
    await owner.put(`/api/v1/admin/products/${inside.body.id}`, { ...nuts, allergens: ["gluten", "milk"], confirmAllergens: true });
    expect(await confirmed()).toBe(true);
    await owner.put(`/api/v1/admin/products/${inside.body.id}`, { ...nuts, allergens: ["milk", "tree-nuts"], confirmAllergens: true });
    expect(await confirmed()).toBe(false);
  });

  it("asks again when something with other allergens is put into a gift", async () => {
    const cookies = await make({ name: { en: "Plain cookies" }, allergens: ["gluten"], confirmAllergens: true });
    const traces = await make({ name: { en: "Cookies near nuts" }, allergens: ["gluten"], mayContain: ["peanuts"], confirmAllergens: true });
    const box = (...ids: string[]) => ({ type: "GIFT_BOX", name: { en: "Growing gift" }, status: "ACTIVE", basePriceMinor: 5000, allergens: ["gluten"], bundleItems: ids.map((productId) => ({ productId, quantity: 1 })) });
    const gift = await make({ ...box(), confirmAllergens: true });
    const confirmed = async () => (await inStore(gift.body.slug)).body.product.allergensConfirmed;
    const put = (body: object) => owner.put(`/api/v1/admin/products/${gift.body.id}`, body);
    await put(box(cookies.body.id));
    expect(await confirmed()).toBe(true);
    await put(box(cookies.body.id, traces.body.id));
    expect(await confirmed()).toBe(false);
    // Checked by a person: it stays checked when only the price changes.
    await put({ ...box(cookies.body.id, traces.body.id), confirmAllergens: true });
    await put({ ...box(cookies.body.id, traces.body.id), basePriceMinor: 6000 });
    expect(await confirmed()).toBe(true);
    // A product whose own list nobody has checked may contain anything.
    const unchecked = await make({ name: { en: "Just added cookies" } });
    await put(box(cookies.body.id, traces.body.id, unchecked.body.id));
    expect(await confirmed()).toBe(false);
  });

  it("keeps the appetizers out of the menu until one is on sale", async () => {
    const cat = (await owner.get("/api/v1/admin/categories")).body.find((c: { slug: string }) => c.slug === "appetizers");
    const inMenu = async () => (await api.visitor().get("/api/v1/bootstrap")).body.categories.some((c: { slug: string }) => c.slug === "appetizers");
    expect(await inMenu()).toBe(true);
    const all = (await owner.get(`/api/v1/admin/products?categoryId=${cat.id}&pageSize=100`)).body.items as { id: string }[];
    for (const p of all) await owner.patch(`/api/v1/admin/products/${p.id}`, { status: "DRAFT" });
    expect(await inMenu()).toBe(false);
    const found = async () => (await api.visitor().get("/api/v1/search/suggest?q=appetizers")).body.categories;
    expect(await found()).toEqual([]);
    expect((await api.visitor().get("/api/v1/sitemap")).body.categories.some((c: { slug: string }) => c.slug === "appetizers")).toBe(false);
    for (const p of all) await owner.patch(`/api/v1/admin/products/${p.id}`, { status: "ACTIVE" });
  });
});

describe("editing", () => {
  it("shows and hides a product without touching anything else", async () => {
    const r = await make({ name: { en: "On and off" }, subtitle: { en: "Stays" }, allergens: ["milk"], confirmAllergens: true });
    expect((await inStore("on-and-off")).status).toBe(200);
    expect((await owner.patch(`/api/v1/admin/products/${r.body.id}`, { status: "DRAFT" })).body).toEqual({ id: r.body.id, status: "DRAFT" });
    expect((await inStore("on-and-off")).status).toBe(404);
    await owner.patch(`/api/v1/admin/products/${r.body.id}`, { status: "ACTIVE" });
    const p = (await inStore("on-and-off")).body.product;
    expect(p).toMatchObject({ subtitle: { en: "Stays" }, allergens: ["milk"], allergensConfirmed: true });
    expect((await owner.patch(`/api/v1/admin/products/${r.body.id}`, { status: "GONE" })).status).toBe(400);
    expect((await api.visitor().patch(`/api/v1/admin/products/${r.body.id}`, { status: "DRAFT" })).status).toBe(401);
  });

  it("does not show a product whose price was never written", async () => {
    const r = await make({ name: { en: "No price yet" }, status: "DRAFT", basePriceMinor: 0 });
    const shown = await owner.patch(`/api/v1/admin/products/${r.body.id}`, { status: "ACTIVE" });
    expect([shown.status, shown.body.error.code]).toEqual([400, "needs_price"]);
    expect((await inStore("no-price-yet")).status).toBe(404);
  });

  it("takes layers and texts away when they are emptied, and keeps what is left out", async () => {
    const anatomy = { shape: "round", layers: [{ kind: "sponge", color: "#c8a27a", mm: 20 }], toppings: [] };
    const base = { name: { en: "Layers go" }, status: "ACTIVE", basePriceMinor: 5000 };
    const r = await make({ ...base, anatomy, subtitle: { en: "Short line" }, servingsText: { en: "Served warm" } });
    await owner.put(`/api/v1/admin/products/${r.body.id}`, base);
    expect((await inStore("layers-go")).body.product).toMatchObject({ anatomy: { shape: "round" }, subtitle: { en: "Short line" } });
    await owner.put(`/api/v1/admin/products/${r.body.id}`, { ...base, anatomy: null, subtitle: null, servingsText: null });
    expect((await inStore("layers-go")).body.product).toMatchObject({ anatomy: null, subtitle: null, servingsText: null });
  });
});
