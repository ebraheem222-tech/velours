import type { PageDoc } from "@velours/shared";
import { Router } from "express";
import { z } from "zod";
import {
  ALLERGENS,
  FLAVOURS,
  FLAVOUR_KEYS,
  pickText,
  reviewSchema,
  type BannersDoc,
  type HomeDoc,
  type SiteDoc,
  type WordsDoc,
  type ThemeDoc,
  PAGE_SLUGS,
} from "@velours/shared";
import type { Services } from "../../lib/context";
import type { Media, Prisma } from "../../generated/prisma/client";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { paginate, route, slugParams } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { getContent } from "../content/service";
import { frameSetDto } from "../admin/frames";
import { activePromotions, discountFor } from "./promotions";
import { mediaDto, productCard, productDetail, productDetailInclude, productInclude } from "./serialize";

const cardInclude = { ...productInclude, collections: { select: { collectionId: true } } };

export const listQuery = z.object({
  category: z.string().max(80).optional(),
  collection: z.string().max(80).optional(),
  flavour: z.enum(FLAVOUR_KEYS).optional(),
  /** With a category: gifts of every other category as well. */
  gifts: z.literal("1").optional(),
  type: z.enum(["STANDARD", "APPETIZER", "CUSTOM_CAKE", "GIFT_BOX", "BUNDLE", "GIFT_CARD"]).optional(),
  without: z
    .string()
    .max(200)
    .optional()
    .transform((v) => (v ? v.split(",").filter((a) => (ALLERGENS as readonly string[]).includes(a)) : [])),
  q: z.string().trim().max(80).optional(),
  min: z.coerce.number().int().min(0).optional(),
  max: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["featured", "newest", "price_asc", "price_desc", "popular", "rating"]).default("featured"),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(24),
});

/** The appetizers' category is made with the first one saved: until one is on sale there is nothing to open. */
const openCategory = { isActive: true, NOT: { slug: "appetizers", products: { none: { status: "ACTIVE" } } } } satisfies Prisma.CategoryWhereInput;

/** Staff may preview drafts by adding ?preview=1. Anyone else always gets the published copy. */
function wantsDraft(req: { query: Record<string, unknown>; ctx: { staff?: { permissions: Set<string> } } }) {
  return req.query.preview === "1" && Boolean(req.ctx.staff?.permissions.has("content.edit"));
}

export function catalogRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  async function cards(where: Prisma.ProductWhereInput, orderBy: Prisma.ProductOrderByWithRelationInput[], take: number, skip = 0) {
    const [rows, promos] = await Promise.all([
      db.product.findMany({ where: { status: "ACTIVE", ...where }, include: cardInclude, orderBy, take, skip }),
      activePromotions(db, svc.now()),
    ]);
    return rows.map((p) => productCard(svc.storage, p, discountFor(p, promos)));
  }

  /** A category nobody gave a picture shows its first product instead of an empty circle. */
  async function borrowedPictures(cats: { id: string; image: unknown }[]) {
    const bare = cats.filter((c) => !c.image).map((c) => c.id);
    if (!bare.length) return new Map<string | null, Media>();
    const rows = await db.product.findMany({
      where: { status: "ACTIVE", categoryId: { in: bare }, media: { some: { role: "HERO" } } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      distinct: ["categoryId"],
      select: { categoryId: true, media: { where: { role: "HERO" }, take: 1, select: { media: true } } },
    });
    return new Map(rows.map((p) => [p.categoryId, p.media[0]!.media]));
  }

  route(r, svc, { method: "get", path: "/api/v1/bootstrap", summary: "Store identity, theme, banners and settings for every page", tags: ["Storefront"] }, async ({ req }) => {
    const draft = wantsDraft(req);
    const [site, theme, banners, words, store, tax, checkout, categories, promos] = await Promise.all([
      getContent<SiteDoc>(db, "site", draft),
      getContent<ThemeDoc>(db, "theme", draft),
      getContent<BannersDoc>(db, "banners", draft),
      getContent<WordsDoc>(db, "words", draft),
      getSetting(db, "store"),
      getSetting(db, "tax"),
      getSetting(db, "checkout"),
      db.category.findMany({ where: { ...openCategory, parentId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, slug: true, name: true, image: true } }),
      activePromotions(db, svc.now()),
    ]);
    const [logo, borrowed] = await Promise.all([site.logoMediaId ? db.media.findUnique({ where: { id: site.logoMediaId } }) : null, borrowedPictures(categories)]);
    // The bakery's own wording, in this page's language only: a text it wrote in one language
    // never replaces the built-in text of another.
    const own: Record<string, string> = {};
    for (const [key, text] of Object.entries(words.overrides)) {
      const v = text[req.ctx.locale];
      if (v) own[key] = v;
    }
    return {
      preview: draft,
      site: { ...site, logo: mediaDto(svc.storage, logo) },
      words: own,
      theme,
      banners: {
        ...banners,
        promotions: promos.filter((p) => p.banner).map((p) => ({ name: p.name, banner: p.banner, endsAt: p.endsAt })),
      },
      store: { currency: store.currency, locales: store.locales, defaultLocale: store.defaultLocale, timezone: store.timezone, demoMode: store.demoMode || svc.env.DEMO_SITE, demoSite: svc.env.DEMO_SITE },
      tax: { enabled: tax.enabled, ratePercent: tax.ratePercent, pricesIncludeTax: tax.pricesIncludeTax, label: tax.label },
      checkout: { deliveryEnabled: checkout.deliveryEnabled, pickupEnabled: checkout.pickupEnabled, guestCheckout: checkout.guestCheckout },
      categories: categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name, image: mediaDto(svc.storage, c.image ?? borrowed.get(c.id) ?? null) })),
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/home", summary: "Homepage sections with the products they show", tags: ["Storefront"] }, async ({ req }) => {
    const home = await getContent<HomeDoc>(db, "home", wantsDraft(req));
    const sections = await Promise.all(
      home.sections
        .filter((s) => s.enabled)
        .map(async (s) => {
          switch (s.type) {
            case "hero": {
              // Without a choice of the bakery's: its first signature cake, or the second when the first
              // already has the signature section further down to itself.
              const signature = home.sections.some((x) => x.type === "signature" && x.enabled && !x.productId);
              const pool = s.featuredProductId ? await cards({ id: s.featuredProductId }, [], 1) : await cards({ isSignature: true }, [{ sortOrder: "asc" }], 2);
              const featured = (signature && !s.featuredProductId ? pool[1] : undefined) ?? pool[0];
              const [poster, video] = await Promise.all([
                s.posterMediaId ? db.media.findUnique({ where: { id: s.posterMediaId } }) : null,
                s.videoMediaId ? db.media.findUnique({ where: { id: s.videoMediaId } }) : null,
              ]);
              return { ...s, featured: featured ?? null, poster: mediaDto(svc.storage, poster), video: mediaDto(svc.storage, video) };
            }
            case "collections": {
              const where = s.collectionIds.length > 0 ? { id: { in: s.collectionIds } } : { isFeatured: true };
              const cols = await db.collection.findMany({
                where: { ...where, isActive: true },
                orderBy: { sortOrder: "asc" },
                take: 6,
                include: { image: true, items: { take: 1, orderBy: { sortOrder: "asc" }, include: { product: { include: productInclude } } } },
              });
              return {
                ...s,
                collections: cols.map((c) => ({
                  id: c.id,
                  slug: c.slug,
                  name: c.name,
                  description: c.description,
                  kind: c.kind,
                  image: mediaDto(svc.storage, c.image) ?? (c.items[0] ? productCard(svc.storage, c.items[0].product).image : null),
                })),
              };
            }
            case "bestsellers":
              return { ...s, products: await cards({ type: { in: ["STANDARD", "APPETIZER", "GIFT_BOX", "BUNDLE"] } }, [{ salesCount: "desc" }, { sortOrder: "asc" }], s.limit) };
            case "signature": {
              const p = s.productId
                ? await db.product.findFirst({ where: { id: s.productId, status: "ACTIVE" }, include: productDetailInclude })
                : await db.product.findFirst({ where: { isSignature: true, status: "ACTIVE" }, include: productDetailInclude, orderBy: { sortOrder: "asc" } });
              return { ...s, product: p ? productDetail(svc.storage, p) : null };
            }
            case "seasonal":
            case "gifts": {
              const col = s.collectionId
                ? await db.collection.findUnique({ where: { id: s.collectionId } })
                : await db.collection.findFirst({ where: { kind: s.type === "seasonal" ? "SEASONAL" : "GIFT", isActive: true }, orderBy: { sortOrder: "asc" } });
              const products = col
                ? await cards({ collections: { some: { collectionId: col.id } } }, [{ sortOrder: "asc" }], 8)
                : s.type === "gifts"
                  ? await cards({ type: "GIFT_BOX" }, [{ sortOrder: "asc" }], 8)
                  : [];
              return { ...s, collection: col ? { slug: col.slug, name: col.name } : null, products };
            }
            case "flavours": {
              const counts = await db.product.findMany({ where: { status: "ACTIVE" }, select: { flavours: true } });
              const n = Object.fromEntries(FLAVOURS.map((f) => [f.key, counts.filter((c) => c.flavours.includes(f.key)).length]));
              return { ...s, counts: n };
            }
            case "reviews": {
              const reviews = await db.review.findMany({
                // Example reviews from the demo data disappear once the store leaves demo mode.
                where: {
                  status: "PUBLISHED",
                  rating: { gte: 4 },
                  OR: (await getSetting(db, "store")).demoMode || svc.env.DEMO_SITE ? [{ isDemo: false }, { isDemo: true, locale: req.ctx.locale }] : [{ isDemo: false }],
                },
                orderBy: { createdAt: "desc" },
                take: 6,
                include: { product: { include: productInclude } },
              });
              return {
                ...s,
                reviews: reviews.map((rv) => ({
                  id: rv.id,
                  author: rv.authorName,
                  rating: rv.rating,
                  title: rv.title,
                  body: rv.body,
                  isDemo: rv.isDemo,
                  product: { slug: rv.product.slug, name: rv.product.name, image: productCard(svc.storage, rv.product).image },
                })),
              };
            }
            case "gallery": {
              if (s.mediaIds.length) {
                const media = await db.media.findMany({ where: { id: { in: s.mediaIds }, isPrivate: false } });
                const order = new Map(s.mediaIds.map((id, i) => [id, i]));
                media.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
                return { ...s, media: media.map((m) => mediaDto(svc.storage, m)) };
              }
              // Until the bakery picks pictures: one cut-open picture from each of eight products.
              const links = await db.productMedia.findMany({
                where: { role: "HOVER", product: { status: "ACTIVE" }, media: { isPrivate: false } },
                distinct: ["productId"],
                orderBy: [{ product: { sortOrder: "asc" } }],
                take: 8,
                include: { media: true },
              });
              return { ...s, media: links.map((l) => mediaDto(svc.storage, l.media)) };
            }
            case "story":
            case "cinema": {
              const [poster, video, set] = await Promise.all([
                s.posterMediaId ? db.media.findUnique({ where: { id: s.posterMediaId } }) : null,
                s.videoMediaId ? db.media.findUnique({ where: { id: s.videoMediaId, kind: "VIDEO" } }) : null,
                s.framesId ? db.frameSet.findUnique({ where: { id: s.framesId } }) : null,
              ]);
              const frames = frameSetDto(svc.storage, set);
              // A scene with neither a video nor frames (deleted, or never chosen) has nothing to show.
              if (s.type === "cinema" && !video && !frames) return null;
              return { ...s, poster: mediaDto(svc.storage, poster), video: mediaDto(svc.storage, video), frames };
            }
            case "weddings":
            case "atelier": {
              let m = s.mediaId ? await db.media.findUnique({ where: { id: s.mediaId } }) : null;
              if (!m && s.type === "weddings") {
                // No picture chosen yet: the wedding cakes category picture.
                const cat = await db.category.findUnique({ where: { slug: "wedding-cakes" }, include: { image: true } });
                m = cat?.image ?? null;
              }
              return { ...s, mediaItem: mediaDto(svc.storage, m) };
            }
            default:
              return s;
          }
        }),
    );
    return { sections: sections.filter((x) => x !== null) };
  });

  route(r, svc, { method: "get", path: "/api/v1/products", summary: "List products with filters, search, sorting and pages", tags: ["Catalogue"], query: listQuery }, async ({ query }) => {
    const where: Prisma.ProductWhereInput = { status: "ACTIVE" };
    const and: Prisma.ProductWhereInput[] = [];
    if (query.category) and.push(query.gifts ? { OR: [{ category: { slug: query.category } }, { type: "GIFT_BOX" }] } : { category: { slug: query.category } });
    if (query.collection) and.push({ collections: { some: { collection: { slug: query.collection } } } });
    if (query.flavour) and.push({ flavours: { has: query.flavour } });
    if (query.type) and.push({ type: query.type });
    else and.push({ type: { not: "GIFT_CARD" } });
    if (query.without.length > 0) {
      // Only products whose allergen information the bakery has confirmed can be shown as "without X".
      and.push({ allergensConfirmedAt: { not: null }, NOT: { allergens: { hasSome: query.without } } });
    }
    if (query.q) and.push({ searchText: { contains: query.q, mode: "insensitive" } });
    if (query.min !== undefined) and.push({ basePriceMinor: { gte: query.min } });
    if (query.max !== undefined) and.push({ basePriceMinor: { lte: query.max } });
    where.AND = and;
    const orderBy: Prisma.ProductOrderByWithRelationInput[] = {
      featured: [{ isFeatured: "desc" as const }, { sortOrder: "asc" as const }, { createdAt: "desc" as const }],
      newest: [{ createdAt: "desc" as const }],
      price_asc: [{ basePriceMinor: "asc" as const }],
      price_desc: [{ basePriceMinor: "desc" as const }],
      popular: [{ salesCount: "desc" as const }, { sortOrder: "asc" as const }],
      rating: [{ ratingAvg: "desc" as const }, { ratingCount: "desc" as const }],
    }[query.sort];
    const [total, items] = await Promise.all([
      db.product.count({ where }),
      cards(where, orderBy, query.pageSize, (query.page - 1) * query.pageSize),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  });

  route(r, svc, { method: "get", path: "/api/v1/products/:slug", summary: "One product with related and complementary products", tags: ["Catalogue"], params: slugParams }, async ({ params, req }) => {
    const staffPreview = Boolean(req.ctx.staff?.permissions.has("products.view")) && req.query.preview === "1";
    const p = await db.product.findFirst({
      where: { slug: params.slug, ...(staffPreview ? {} : { status: "ACTIVE" }) },
      include: { ...productDetailInclude, collections: { select: { collectionId: true } } },
    });
    if (!p) throw notFound();
    const promos = await activePromotions(db, svc.now());
    const [related, complementary] = await Promise.all([
      cards(
        { id: { not: p.id }, OR: [{ categoryId: p.categoryId ?? undefined }, { flavours: { hasSome: p.flavours } }], type: { notIn: ["CUSTOM_CAKE", "GIFT_CARD"] } },
        [{ salesCount: "desc" }],
        4,
      ),
      cards({ id: { not: p.id }, categoryId: { not: p.categoryId ?? undefined }, type: { in: ["STANDARD", "APPETIZER", "GIFT_BOX"] } }, [{ isFeatured: "desc" }, { salesCount: "desc" }], 4),
    ]);
    return { product: productDetail(svc.storage, p, discountFor(p, promos)), related, complementary };
  });

  route(r, svc, { method: "get", path: "/api/v1/categories", summary: "All active categories", tags: ["Catalogue"] }, async () => {
    const cats = await db.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      include: { image: true, _count: { select: { products: { where: { status: "ACTIVE" } } } } },
    });
    return cats.map((c) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description, parentId: c.parentId, image: mediaDto(svc.storage, c.image), count: c._count.products }));
  });

  route(r, svc, { method: "get", path: "/api/v1/categories/:slug", summary: "One category", tags: ["Catalogue"], params: slugParams }, async ({ params }) => {
    const c = await db.category.findFirst({ where: { slug: params.slug, isActive: true }, include: { image: true } });
    if (!c) throw notFound();
    return { id: c.id, slug: c.slug, name: c.name, description: c.description, seo: c.seo, image: mediaDto(svc.storage, c.image) };
  });

  route(r, svc, { method: "get", path: "/api/v1/collections", summary: "Active collections", tags: ["Catalogue"] }, async () => {
    const now = svc.now();
    const cols = await db.collection.findMany({
      where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] },
      orderBy: { sortOrder: "asc" },
      include: { image: true },
    });
    return cols.map((c) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description, kind: c.kind, image: mediaDto(svc.storage, c.image) }));
  });

  route(r, svc, { method: "get", path: "/api/v1/collections/:slug", summary: "One collection", tags: ["Catalogue"], params: slugParams }, async ({ params }) => {
    const c = await db.collection.findFirst({ where: { slug: params.slug, isActive: true }, include: { image: true } });
    if (!c) throw notFound();
    return { id: c.id, slug: c.slug, name: c.name, description: c.description, kind: c.kind, seo: c.seo, image: mediaDto(svc.storage, c.image) };
  });

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/search/suggest", summary: "Autocomplete: products, categories and flavours", tags: ["Catalogue"], limit: "search", query: z.object({ q: z.string().trim().min(1).max(60) }) },
    async ({ query }) => {
      const q = query.q;
      let products = await cards({ searchText: { contains: q, mode: "insensitive" }, type: { not: "GIFT_CARD" } }, [{ salesCount: "desc" }], 6);
      let corrected = false;
      if (products.length < 3 && q.length >= 3) {
        // Typo tolerance: trigram word similarity.
        const ids = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Product" WHERE "status" = 'ACTIVE'
          AND word_similarity(${q}, "searchText") > 0.35 ORDER BY word_similarity(${q}, "searchText") DESC LIMIT 6`;
        const extra = await cards({ id: { in: ids.map((i) => i.id) } }, [], 6);
        corrected = extra.length > 0 && products.length === 0;
        const seen = new Set(products.map((p) => p.id));
        products = [...products, ...extra.filter((p) => !seen.has(p.id))].slice(0, 6);
      }
      const lower = q.toLowerCase();
      const allCats = await db.category.findMany({ where: openCategory, select: { slug: true, name: true } });
      const categories = allCats.filter((c) => Object.values((c.name as Record<string, string>) ?? {}).some((n) => n?.toLowerCase().includes(lower))).slice(0, 4);
      const flavours = FLAVOURS.filter((f) => Object.values(f.name).some((n) => n?.toLowerCase().includes(lower))).map((f) => ({ key: f.key, name: f.name })).slice(0, 4);
      return { products, categories, flavours, corrected };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/flavours", summary: "Flavours with the products made with each", tags: ["Catalogue"] }, async () => {
    const products = await db.product.findMany({
      where: { status: "ACTIVE", type: { notIn: ["GIFT_CARD", "CUSTOM_CAKE"] } },
      include: cardInclude,
      orderBy: [{ salesCount: "desc" }, { sortOrder: "asc" }],
    });
    const promos = await activePromotions(db, svc.now());
    return FLAVOURS.map((f) => ({
      ...f,
      products: products
        .filter((p) => p.flavours.includes(f.key))
        .slice(0, 8)
        .map((p) => productCard(svc.storage, p, discountFor(p, promos))),
    }));
  });

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/products/:slug/reviews", summary: "Published reviews of a product", tags: ["Reviews"], params: slugParams },
    async ({ req, params }) => {
      const p = await db.product.findFirst({ where: { slug: params.slug }, select: { id: true } });
      if (!p) throw notFound();
      const demo = (await getSetting(db, "store")).demoMode || svc.env.DEMO_SITE;
      // Example reviews exist once per language; real reviews are shown in whatever language they were written.
      const rows = await db.review.findMany({
        where: { productId: p.id, status: "PUBLISHED", OR: demo ? [{ isDemo: false }, { isDemo: true, locale: req.ctx.locale }] : [{ isDemo: false }] },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      return rows.map((rv) => ({ id: rv.id, author: rv.authorName, rating: rv.rating, title: rv.title, body: rv.body, isDemo: rv.isDemo, createdAt: rv.createdAt }));
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/products/:slug/reviews", summary: "Review a product you received", tags: ["Reviews"], access: "customer", limit: "forms", params: slugParams, body: reviewSchema, status: 201 },
    async ({ params, body, req }) => {
      const customer = req.ctx.customer!;
      const p = await db.product.findFirst({ where: { slug: params.slug }, select: { id: true } });
      if (!p) throw notFound();
      const order = await db.order.findFirst({
        where: { userId: customer.id, status: { in: ["DELIVERED", "PICKED_UP"] }, items: { some: { productId: p.id } } },
        select: { id: true },
      });
      if (!order) throw forbidden("not_purchased", "You can review cakes you have received");
      const exists = await db.review.findFirst({ where: { productId: p.id, userId: customer.id } });
      if (exists) throw badRequest("already_reviewed", "You already reviewed this cake");
      const rv = await db.review.create({
        data: {
          productId: p.id,
          userId: customer.id,
          orderId: order.id,
          authorName: customer.name.split(" ")[0] ?? customer.name,
          rating: body.rating,
          title: body.title || null,
          body: body.body,
          locale: customer.locale,
        },
      });
      return { id: rv.id, status: rv.status };
    },
  );

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/pages/:slug", summary: "A content page (about, FAQ, delivery, policies)", tags: ["Storefront"], params: z.object({ slug: z.enum(PAGE_SLUGS) }) },
    async ({ params, req }) => {
      const page = await getContent<PageDoc>(db, `page:${params.slug}`, wantsDraft(req));
      // Picture blocks carry their picture, so the storefront needs no second request.
      const ids = page.blocks.flatMap((b) => (b.type === "image" ? [b.mediaId] : []));
      const media = ids.length ? await db.media.findMany({ where: { id: { in: ids }, isPrivate: false } }) : [];
      return {
        ...page,
        blocks: page.blocks.map((b) => (b.type === "image" ? { ...b, media: mediaDto(svc.storage, media.find((x) => x.id === b.mediaId) ?? null) } : b)),
      };
    },
  );

  // Used by the sitemap.
  route(r, svc, { method: "get", path: "/api/v1/sitemap", summary: "Every public product, category and collection address", tags: ["Storefront"] }, async () => {
    const [products, categories, collections] = await Promise.all([
      db.product.findMany({ where: { status: "ACTIVE" }, select: { slug: true, updatedAt: true } }),
      db.category.findMany({ where: openCategory, select: { slug: true, updatedAt: true } }),
      db.collection.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
    ]);
    return { products, categories, collections };
  });

  void pickText;
  return r;
}
