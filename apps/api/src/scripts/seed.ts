import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DEFAULT_HOURS, mergeAllergens, SYSTEM_ROLES, type LocalizedText } from "@velours/shared";
import { loadEnv } from "../config/env";
import { hashPassword, randomToken } from "../lib/crypto";
import { processImage } from "../lib/images";
import { repoRoot } from "../lib/root";
import { createServices } from "../services";
import { DEFAULT_BANNERS, DEFAULT_HOME, DEFAULT_SITE, DEFAULT_THEME } from "../modules/content/defaults";
import { productSearchText } from "../modules/catalog/search";
import { recomputeRating } from "../modules/admin/marketing";
import { BUILDER_OPTIONS, BUILDER_SETTINGS, CATEGORIES, COLLECTIONS, INGREDIENTS, PRODUCTS, SLOTS, t, ZONES } from "./seed-data";
import { PAGES } from "./seed-pages";

/**
 * Prepares a store: roles, an owner account, settings, content and (unless --no-demo) a demo
 * catalogue. Safe to run again: it only adds what is missing and never overwrites the merchant's
 * own changes.
 */
const ROOT = repoRoot(import.meta.url);
try {
  process.loadEnvFile(resolve(ROOT, ".env.local"));
} catch {
  // defaults apply
}

const args = new Set(process.argv.slice(2));
const withDemo = !args.has("--no-demo");
// --no-pictures (used by the automated tests): products without photos, which is much faster.
const withPictures = !args.has("--no-pictures");
const env = loadEnv();
const svc = await createServices(env);
const db = svc.db;
const log = (msg: string) => console.log(`  ${msg}`);

// --if-new (used by npm run dev): prepare a brand-new database only, so a demo product the
// merchant deleted is not brought back on the next start.
if (args.has("--if-new") && (await db.role.count()) > 0) {
  console.log("  store already prepared");
  await svc.close?.();
  process.exit(0);
}

async function roles() {
  for (const role of SYSTEM_ROLES) {
    await db.role.upsert({
      where: { key: role.key },
      create: { key: role.key, name: role.name, permissions: role.permissions, isSystem: true },
      // The owner always keeps every permission, including ones added in later versions.
      update: role.key === "owner" ? { permissions: role.permissions } : {},
    });
  }
  log(`roles: ${SYSTEM_ROLES.map((r) => r.key).join(", ")}`);
}

async function owner() {
  const staff = await db.user.count({ where: { kind: "STAFF" } });
  if (staff > 0) return log("owner: staff accounts already exist, none added");
  const email = (process.env.SEED_OWNER_EMAIL || "owner@velours.test").toLowerCase();
  const given = process.env.SEED_OWNER_PASSWORD;
  const password = given || `${randomToken(9)}-${randomToken(6)}`;
  const role = await db.role.findUniqueOrThrow({ where: { key: "owner" } });
  await db.user.create({ data: { kind: "STAFF", email, name: "Store owner", roleId: role.id, passwordHash: await hashPassword(password), passwordChangedAt: new Date() } });
  if (!given) {
    // The password is written to a git-ignored file, never printed.
    const file = resolve(ROOT, ".data/owner-login.txt");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `Admin sign-in for this local store\nemail: ${email}\npassword: ${password}\n\nChange it after signing in (Admin > My account).\n`, { mode: 0o600 });
    log(`owner: ${email} (password saved in .data/owner-login.txt)`);
  } else {
    log(`owner: ${email}`);
  }
}

async function settings() {
  const values: Record<string, unknown> = {
    store: { currency: "ILS", locales: ["ar", "he", "en"], defaultLocale: "ar", timezone: "Asia/Jerusalem", demoMode: true, orderNumberPrefix: "VL" },
    tax: {},
    hours: {
      ...DEFAULT_HOURS,
      pickupAddress: t("Velours kitchen (demo address): pickup counter by the side entrance", "مطبخ ڤيلور (عنوان تجريبي): نافذة الاستلام عند المدخل الجانبي", "המטבח של ולור (כתובת לדוגמה): דלפק איסוף ליד הכניסה הצדדית"),
    },
    checkout: {},
    notifications: {},
    builder: BUILDER_SETTINGS,
  };
  for (const [key, value] of Object.entries(values)) {
    await db.setting.upsert({ where: { key }, create: { key, value: value as never }, update: {} });
  }
  log("settings: store, tax (off until you set it), hours, checkout, notifications, builder");
}

async function content() {
  const docs: Record<string, unknown> = { site: DEFAULT_SITE, theme: DEFAULT_THEME, home: DEFAULT_HOME, banners: DEFAULT_BANNERS };
  for (const [slug, page] of Object.entries(PAGES)) docs[`page:${slug}`] = page;
  let added = 0;
  for (const [key, data] of Object.entries(docs)) {
    const exists = await db.contentDocument.findUnique({ where: { key } });
    if (exists) continue;
    await db.contentDocument.create({ data: { key, published: data as never, publishedAt: new Date(), version: 1 } });
    await db.contentRevision.create({ data: { key, version: 1, data: data as never } });
    added++;
  }
  log(`content: ${added} documents added`);
}

/** Imports a rendered demo image (made by `npm run assets:render`) when it exists. */
async function importImage(file: string, key: string, alt: LocalizedText): Promise<string | null> {
  const existing = await db.media.findUnique({ where: { storageKey: `${key}.webp` } });
  if (existing) return existing.id;
  if (!withPictures || !existsSync(file)) return null;
  const img = await processImage(readFileSync(file));
  await svc.storage.put(`${key}.webp`, img.original, "image/webp");
  const variants = [];
  for (const v of img.variants) {
    const vk = `${key}-${v.width}.${v.format}`;
    await svc.storage.put(vk, v.data, `image/${v.format}`);
    variants.push({ format: v.format, width: v.width, key: vk, bytes: v.data.length });
  }
  const m = await db.media.create({
    data: {
      kind: "IMAGE",
      storageKey: `${key}.webp`,
      mime: "image/webp",
      bytes: img.original.length,
      width: img.width,
      height: img.height,
      variants: variants as never,
      blurDataUrl: img.blurDataUrl,
            transparent: img.transparent,
      alt: alt as never,
      isDemo: true,
    },
  });
  return m.id;
}

async function catalogue() {
  for (const i of INGREDIENTS) {
    await db.ingredient.upsert({ where: { id: `ing_${i.key}` }, create: { id: `ing_${i.key}`, name: i.name, allergens: i.allergens, unit: i.unit }, update: {} });
  }
  for (const [n, c] of CATEGORIES.entries()) {
    const image = await importImage(resolve(ROOT, `assets/renders/categories/${c.slug}.png`), `demo/categories/${c.slug}`, c.name);
    await db.category.upsert({ where: { slug: c.slug }, create: { slug: c.slug, name: c.name, description: c.description, sortOrder: n, imageId: image }, update: image ? { imageId: image } : {} });
  }
  for (const [n, c] of COLLECTIONS.entries()) {
    await db.collection.upsert({
      where: { slug: c.slug },
      create: { slug: c.slug, kind: c.kind, name: c.name, description: c.description, isFeatured: c.featured ?? false, sortOrder: n },
      update: {},
    });
  }
  log(`catalogue: ${INGREDIENTS.length} ingredients, ${CATEGORIES.length} categories, ${COLLECTIONS.length} collections`);

  const categories = new Map((await db.category.findMany()).map((c) => [c.slug, c]));
  const collections = new Map((await db.collection.findMany()).map((c) => [c.slug, c.id]));
  const ingredientAllergens = new Map(INGREDIENTS.map((i) => [i.key, i.allergens]));
  let created = 0;
  let images = 0;

  for (const [n, p] of PRODUCTS.entries()) {
    const existing = await db.product.findUnique({ where: { slug: p.slug } });
    const hero = await importImage(resolve(ROOT, `assets/renders/products/${p.slug}.png`), `demo/products/${p.slug}`, {
      en: `${p.name.en}, ${p.subtitle.en}`,
      ar: `${p.name.ar}، ${p.subtitle.ar}`,
      he: `${p.name.he}, ${p.subtitle.he}`,
    });
    const section = await importImage(resolve(ROOT, `assets/renders/products/${p.slug}-section.png`), `demo/products/${p.slug}-section`, {
      en: `${p.name.en}, cut open to show its layers`,
      ar: `${p.name.ar}، مقطوعة لتظهر طبقاتها`,
      he: `${p.name.he}, חתוכה כדי להראות את השכבות`,
    });
    if (existing) {
      // Attach newly rendered pictures to untouched demo products.
      if (existing.isDemo && (hero || section)) {
        const links = await db.productMedia.count({ where: { productId: existing.id } });
        if (links === 0) {
          if (hero) await db.productMedia.create({ data: { productId: existing.id, mediaId: hero, role: "HERO", sortOrder: 0 } });
          if (section) await db.productMedia.create({ data: { productId: existing.id, mediaId: section, role: "HOVER", sortOrder: 1 } });
          images++;
        }
      }
      continue;
    }
    const category = categories.get(p.category);
    const allergens = mergeAllergens(...p.recipe.map(([k]) => ingredientAllergens.get(k) ?? []));
    const stocked = p.stock !== undefined;
    const product = await db.product.create({
      data: {
        slug: p.slug,
        type: p.type ?? (p.category === "custom-cakes" ? "CUSTOM_CAKE" : "STANDARD"),
        status: "ACTIVE",
        name: p.name,
        subtitle: p.subtitle,
        description: p.description,
        categoryId: category?.id ?? null,
        basePriceMinor: p.price,
        compareAtMinor: p.compareAt ?? null,
        flavours: p.flavours,
        anatomy: (p.anatomy ?? undefined) as never,
        servingsText: p.servingsText ?? undefined,
        leadTimeHours: p.lead,
        capacityUnits: p.units,
        stockMode: stocked ? "STOCKED" : "MADE_TO_ORDER",
        stockQty: stocked ? p.stock! : null,
        allowInscription: Boolean(p.inscription),
        inscriptionMaxLength: p.inscription ?? 30,
        allergens: [...allergens].sort(),
        mayContain: [],
        // Not confirmed: the storefront shows allergen details only after the bakery checks them.
        allergensConfirmedAt: null,
        isFeatured: p.featured ?? false,
        isSignature: p.signature ?? false,
        cardStyle: p.card ?? null,
        sortOrder: n,
        isDemo: true,
        searchText: productSearchText({ slug: p.slug, name: p.name, subtitle: p.subtitle, flavours: p.flavours, categoryName: category?.name }),
        variants: p.variants
          ? {
              create: p.variants.map((v, i) => ({
                name: v.name,
                priceMinor: v.price,
                servings: v.servings ?? null,
                diameterCm: v.diameterCm ?? null,
                capacityUnits: v.units ?? null,
                stockQty: stocked ? p.stock! : null,
                isDefault: i === 0,
                sortOrder: i,
              })),
            }
          : undefined,
        ingredients: { create: p.recipe.map(([key, qty], i) => ({ ingredientId: `ing_${key}`, quantityPerUnit: qty, sortOrder: i })) },
        collections: { create: (p.collections ?? []).filter((c) => collections.has(c)).map((c, i) => ({ collectionId: collections.get(c)!, sortOrder: n * 10 + i })) },
      },
    });
    for (const [gi, g] of (p.options ?? []).entries()) {
      await db.productOptionGroup.create({
        data: {
          productId: product.id,
          key: g.key,
          name: g.name,
          kind: g.kind ?? "SINGLE",
          required: g.required ?? true,
          sortOrder: gi,
          options: { create: g.options.map((o, oi) => ({ name: o.name, priceMinor: o.price ?? 0, color: o.color ?? null, sortOrder: oi })) },
        },
      });
    }
    if (hero) await db.productMedia.create({ data: { productId: product.id, mediaId: hero, role: "HERO", sortOrder: 0 } });
    if (section) await db.productMedia.create({ data: { productId: product.id, mediaId: section, role: "HOVER", sortOrder: 1 } });
    if (hero || section) images++;
    created++;
  }

  // Bundles point at other products, so they are linked after every product exists.
  for (const p of PRODUCTS.filter((x) => x.bundle)) {
    const bundle = await db.product.findUniqueOrThrow({ where: { slug: p.slug } });
    if ((await db.bundleItem.count({ where: { bundleId: bundle.id } })) > 0) continue;
    let allergens: string[] = [];
    for (const [slug, quantity] of p.bundle!) {
      const child = await db.product.findUnique({ where: { slug } });
      if (!child) continue;
      await db.bundleItem.create({ data: { bundleId: bundle.id, productId: child.id, quantity } });
      allergens = mergeAllergens(allergens, child.allergens);
    }
    await db.product.update({ where: { id: bundle.id }, data: { allergens: [...allergens].sort() } });
  }
  log(`products: ${created} added, pictures attached to ${images}`);

  for (const [n, o] of BUILDER_OPTIONS.entries()) {
    await db.builderOption.upsert({
      where: { key: o.key },
      create: {
        group: o.group,
        key: o.key,
        name: o.name,
        sortOrder: n,
        priceMinor: o.priceMinor ?? 0,
        perServingMinor: o.perServingMinor ?? 0,
        perTierMinor: o.perTierMinor ?? 0,
        leadTimeHours: o.leadTimeHours ?? 0,
        capacityUnits: o.capacityUnits ?? 0,
        allergens: o.allergens ?? [],
        color: o.color ?? null,
        render: (o.render ?? undefined) as never,
        rules: (o.rules ?? undefined) as never,
        size: (o.size ?? undefined) as never,
      },
      update: {},
    });
  }
  log(`cake builder: ${BUILDER_OPTIONS.length} options`);

  if ((await db.deliveryZone.count()) === 0) {
    for (const [n, z] of ZONES.entries()) await db.deliveryZone.create({ data: { ...z, sortOrder: n } });
  }
  for (const [n, s] of SLOTS.entries()) {
    await db.timeSlot.upsert({ where: { key: s.key }, create: { ...s, sortOrder: n }, update: {} });
  }
  log(`delivery: ${ZONES.length} zones, ${SLOTS.length} time slots`);

  await db.coupon.upsert({
    where: { code: "WELCOME10" },
    create: { code: "WELCOME10", description: "Demo code: 10% off a first order", kind: "PERCENT", value: 10, perCustomerLimit: 1, minSubtotalMinor: 10000 },
    update: {},
  });

  if ((await db.review.count()) === 0) {
    // Example reviews, labelled as examples on the storefront and hidden once demo mode is off.
    const examples: [string, string, number, LocalizedText][] = [
      ["noir-velours", "Example review", 5, t("The glaze was perfect and the praline layer stays crisp. Ordered it twice already.", "التغطية مثالية وطبقة البرالين تبقى مقرمشة. طلبتها مرتين حتى الآن.", "הציפוי היה מושלם ושכבת הפרלין נשארת פריכה. הזמנו כבר פעמיים.")],
      ["framboise-rose", "Example review", 5, t("Light, not too sweet, and the rose is gentle. Everyone asked where it came from.", "خفيفة وغير مفرطة الحلاوة، والورد لطيف. سألني الجميع من أين جاءت.", "קלילה, לא מתוקה מדי, והוורד עדין. כולם שאלו מאיפה היא.")],
      ["knafeh-nabulsieh", "Example review", 5, t("Arrived warm and the cheese was still stretchy.", "وصلت ساخنة وكانت الجبنة ما تزال تمتد.", "הגיעה חמה והגבינה עוד נמתחה.")],
      ["basque-cheesecake", "Example review", 4, t("Creamy centre, dark top, exactly as described.", "قلب كريمي وسطح داكن، تمامًا كما في الوصف.", "מרכז קרמי, קרום כהה, בדיוק כמו בתיאור.")],
    ];
    for (const [slug, author, rating, body] of examples) {
      const p = await db.product.findUnique({ where: { slug } });
      if (!p) continue;
      for (const locale of ["en", "ar", "he"] as const) {
        await db.review.create({ data: { productId: p.id, authorName: author, rating, body: body[locale]!, status: "PUBLISHED", isDemo: true, locale } });
      }
      await recomputeRating(svc, p.id, true);
    }
    log("reviews: example reviews added (labelled as examples)");
  }
}

console.log("Preparing the Velours store…");
await roles();
await owner();
await settings();
await content();
if (withDemo) await catalogue();
else log("demo catalogue skipped (--no-demo)");
await svc.close();
console.log("Done.");
