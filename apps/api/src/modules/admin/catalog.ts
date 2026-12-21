import { Router } from "express";
import multer from "multer";
import { mkdirSync } from "node:fs";
import { open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  ALLERGENS,
  anatomySchema,
  BUILDER_GROUPS,
  CARD_STYLES,
  FLAVOUR_KEYS,
  hexColor,
  localizedText,
  requiredLocalizedText,
} from "@velours/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { randomToken } from "../../lib/crypto";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { describeRoute, idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { processImage, sniff, unplayableVideo } from "../../lib/images";
import { mediaDto } from "../catalog/serialize";
import { refreshSearchText } from "../catalog/search";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, numbers and dashes").max(100);
const seo = z.object({ title: localizedText(70).default({}), description: localizedText(170).default({}) }).partial().default({});
const allergenList = z.array(z.enum(ALLERGENS)).max(14).default([]);
const money = z.number().int().min(0).max(100_000_00);

const variantBody = z.object({
  id: z.string().max(64).optional(),
  sku: z.string().trim().max(60).nullable().optional(),
  name: requiredLocalizedText(80),
  servings: z.number().int().min(1).max(1000).nullable().optional(),
  diameterCm: z.number().int().min(1).max(200).nullable().optional(),
  priceMinor: money,
  compareAtMinor: money.nullable().optional(),
  stockQty: z.number().int().min(0).nullable().optional(),
  capacityUnits: z.number().int().min(0).max(1000).nullable().optional(),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

const optionGroupBody = z.object({
  key: z.string().trim().regex(/^[a-z0-9-]{1,40}$/),
  name: requiredLocalizedText(80),
  kind: z.enum(["SINGLE", "MULTI"]).default("SINGLE"),
  required: z.boolean().default(true),
  options: z
    .array(
      z.object({
        id: z.string().max(64).optional(),
        name: requiredLocalizedText(80),
        priceMinor: z.number().int().min(-100_000).max(100_000_00).default(0),
        color: hexColor.nullable().optional(),
        allergens: allergenList,
        isActive: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(40),
});

export const productBody = z.object({
  slug,
  type: z.enum(["STANDARD", "CUSTOM_CAKE", "GIFT_BOX", "BUNDLE", "GIFT_CARD"]).default("STANDARD"),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).default("DRAFT"),
  name: requiredLocalizedText(120),
  subtitle: localizedText(200).nullable().optional(),
  description: localizedText(5000).nullable().optional(),
  story: localizedText(5000).nullable().optional(),
  categoryId: z.string().max(64).nullable().optional(),
  basePriceMinor: money,
  compareAtMinor: money.nullable().optional(),
  flavours: z.array(z.enum(FLAVOUR_KEYS)).max(6).default([]),
  anatomy: anatomySchema.nullable().optional(),
  servingsText: localizedText(80).nullable().optional(),
  leadTimeHours: z.number().int().min(0).max(24 * 60).default(24),
  capacityUnits: z.number().int().min(0).max(1000).default(1),
  stockMode: z.enum(["MADE_TO_ORDER", "STOCKED"]).default("MADE_TO_ORDER"),
  stockQty: z.number().int().min(0).nullable().optional(),
  allowInscription: z.boolean().default(false),
  inscriptionMaxLength: z.number().int().min(0).max(80).default(30),
  allergens: allergenList,
  mayContain: allergenList,
  /** Tick to confirm the allergen list matches the recipe; changing the lists without it clears the confirmation. */
  confirmAllergens: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  isSignature: z.boolean().default(false),
  cardStyle: z.enum(CARD_STYLES).nullable().optional(),
  sortOrder: z.number().int().default(0),
  seo,
  modelMediaId: z.string().max(64).nullable().optional(),
  variants: z.array(variantBody).max(20).default([]),
  optionGroups: z.array(optionGroupBody).max(10).default([]),
  media: z.array(z.object({ mediaId: z.string().max(64), role: z.enum(["HERO", "GALLERY", "HOVER", "VIDEO"]).default("GALLERY") })).max(20).default([]),
  ingredients: z.array(z.object({ ingredientId: z.string().max(64), quantityPerUnit: z.number().min(0).max(100_000).nullable().optional() })).max(60).default([]),
  collectionIds: z.array(z.string().max(64)).max(20).default([]),
  bundleItems: z.array(z.object({ productId: z.string().max(64), quantity: z.number().int().min(1).max(50) })).max(20).default([]),
});
type ProductBody = z.infer<typeof productBody>;

/** Largest video, in MB. Pictures stay at 15 MB and 3D models at 15. */
export const VIDEO_MB = 250;
// Uploads are written to a temporary folder as they arrive, never held whole in memory: a video can
// be a few hundred megabytes.
const UPLOAD_DIR = join(tmpdir(), "velours-uploads");
mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: VIDEO_MB * 1024 * 1024, files: 1, fields: 8 } });

/** The first bytes of a file, to recognise what it really is. */
async function headOf(path: string, bytes = 256) {
  const fh = await open(path, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export function catalogAdminRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: catalogue"];

  const fullInclude = {
    variants: { orderBy: { sortOrder: "asc" as const } },
    optionGroups: { orderBy: { sortOrder: "asc" as const }, include: { options: { orderBy: { sortOrder: "asc" as const } } } },
    media: { orderBy: { sortOrder: "asc" as const }, include: { media: true } },
    ingredients: { orderBy: { sortOrder: "asc" as const }, include: { ingredient: true } },
    collections: true,
    bundleItems: true,
    category: { select: { id: true, name: true, slug: true } },
  };

  async function saveProduct(staffId: string, body: ProductBody, existingId?: string) {
    if (body.variants.length > 0 && !body.variants.some((v) => v.isDefault)) body.variants[0]!.isDefault = true;
    if (body.type === "BUNDLE" && body.bundleItems.some((b) => b.productId === existingId)) throw badRequest("bundle_self", "A bundle cannot contain itself");
    const groupKeys = new Set<string>();
    for (const g of body.optionGroups) {
      if (groupKeys.has(g.key)) throw badRequest("duplicate_group", `Two option groups use the key "${g.key}"`);
      groupKeys.add(g.key);
    }
    const before = existingId ? await db.product.findUnique({ where: { id: existingId } }) : null;
    if (existingId && !before) throw notFound();
    const allergensChanged =
      !before || before.allergens.join() !== [...body.allergens].sort().join() || before.mayContain.join() !== [...body.mayContain].sort().join();

    const scalar = {
      slug: body.slug,
      type: body.type,
      status: body.status,
      name: body.name,
      subtitle: body.subtitle ?? undefined,
      description: body.description ?? undefined,
      story: body.story ?? undefined,
      categoryId: body.categoryId ?? null,
      basePriceMinor: body.basePriceMinor,
      compareAtMinor: body.compareAtMinor ?? null,
      flavours: body.flavours,
      anatomy: (body.anatomy ?? undefined) as never,
      servingsText: body.servingsText ?? undefined,
      leadTimeHours: body.leadTimeHours,
      capacityUnits: body.capacityUnits,
      stockMode: body.stockMode,
      stockQty: body.stockMode === "STOCKED" ? (body.stockQty ?? 0) : null,
      allowInscription: body.allowInscription,
      inscriptionMaxLength: body.inscriptionMaxLength,
      allergens: [...body.allergens].sort(),
      mayContain: [...body.mayContain].sort(),
      ...(body.confirmAllergens
        ? { allergensConfirmedAt: new Date(), allergensConfirmedBy: staffId }
        : allergensChanged
          ? { allergensConfirmedAt: null, allergensConfirmedBy: null }
          : {}),
      isFeatured: body.isFeatured,
      isSignature: body.isSignature,
      cardStyle: body.cardStyle ?? null,
      sortOrder: body.sortOrder,
      seo: body.seo as never,
      modelMediaId: body.modelMediaId ?? null,
    };

    const id = await db.$transaction(async (tx) => {
      const p = existingId ? await tx.product.update({ where: { id: existingId }, data: scalar }) : await tx.product.create({ data: scalar });

      // Variants: keep ids so bags holding a size stay valid.
      const keepVariants = body.variants.filter((v) => v.id).map((v) => v.id!);
      await tx.productVariant.deleteMany({ where: { productId: p.id, id: { notIn: keepVariants } } });
      for (const [i, v] of body.variants.entries()) {
        const data = {
          sku: v.sku || null,
          name: v.name,
          servings: v.servings ?? null,
          diameterCm: v.diameterCm ?? null,
          priceMinor: v.priceMinor,
          compareAtMinor: v.compareAtMinor ?? null,
          stockQty: body.stockMode === "STOCKED" ? (v.stockQty ?? 0) : null,
          capacityUnits: v.capacityUnits ?? null,
          isDefault: v.isDefault,
          isActive: v.isActive,
          sortOrder: i,
        };
        if (v.id) {
          const n = await tx.productVariant.updateMany({ where: { id: v.id, productId: p.id }, data });
          if (n.count === 0) await tx.productVariant.create({ data: { ...data, productId: p.id } });
        } else {
          await tx.productVariant.create({ data: { ...data, productId: p.id } });
        }
      }

      // Option groups by key; options keep their ids.
      await tx.productOptionGroup.deleteMany({ where: { productId: p.id, key: { notIn: body.optionGroups.map((g) => g.key) } } });
      for (const [gi, g] of body.optionGroups.entries()) {
        const group = await tx.productOptionGroup.upsert({
          where: { productId_key: { productId: p.id, key: g.key } },
          create: { productId: p.id, key: g.key, name: g.name, kind: g.kind, required: g.required, sortOrder: gi },
          update: { name: g.name, kind: g.kind, required: g.required, sortOrder: gi },
        });
        await tx.productOption.deleteMany({ where: { groupId: group.id, id: { notIn: g.options.filter((o) => o.id).map((o) => o.id!) } } });
        for (const [oi, o] of g.options.entries()) {
          const data = { name: o.name, priceMinor: o.priceMinor, color: o.color ?? null, allergens: o.allergens, isActive: o.isActive, sortOrder: oi };
          const n = o.id ? await tx.productOption.updateMany({ where: { id: o.id, groupId: group.id }, data }) : { count: 0 };
          if (n.count === 0) await tx.productOption.create({ data: { ...data, groupId: group.id } });
        }
      }

      await tx.productMedia.deleteMany({ where: { productId: p.id } });
      const seen = new Set<string>();
      for (const [i, m] of body.media.entries()) {
        if (seen.has(m.mediaId)) continue;
        seen.add(m.mediaId);
        await tx.productMedia.create({ data: { productId: p.id, mediaId: m.mediaId, role: m.role, sortOrder: i } });
      }

      await tx.productIngredient.deleteMany({ where: { productId: p.id } });
      for (const [i, ing] of body.ingredients.entries()) {
        await tx.productIngredient.create({ data: { productId: p.id, ingredientId: ing.ingredientId, quantityPerUnit: ing.quantityPerUnit ?? null, sortOrder: i } });
      }

      await tx.collectionItem.deleteMany({ where: { productId: p.id, collectionId: { notIn: body.collectionIds } } });
      for (const cid of body.collectionIds) {
        await tx.collectionItem.upsert({ where: { collectionId_productId: { collectionId: cid, productId: p.id } }, create: { collectionId: cid, productId: p.id }, update: {} });
      }

      await tx.bundleItem.deleteMany({ where: { bundleId: p.id } });
      if (body.type === "BUNDLE" || body.type === "GIFT_BOX") {
        for (const b of body.bundleItems) await tx.bundleItem.create({ data: { bundleId: p.id, productId: b.productId, quantity: b.quantity } });
      }
      await refreshSearchText(tx, p.id);
      return p.id;
    });
    return { id, before };
  }

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/products",
      summary: "Products",
      tags: T,
      access: "staff",
      permission: "products.view",
      query: pageQuery.extend({
        q: z.string().trim().max(80).optional(),
        status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
        categoryId: z.string().max(64).optional(),
        type: z.enum(["STANDARD", "CUSTOM_CAKE", "GIFT_BOX", "BUNDLE", "GIFT_CARD"]).optional(),
        allergens: z.enum(["unconfirmed"]).optional(),
      }),
    },
    async ({ query }) => {
      const where = {
        ...(query.q ? { searchText: { contains: query.q.toLowerCase() } } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.allergens ? { allergensConfirmedAt: null } : {}),
      };
      const [rows, total] = await Promise.all([
        db.product.findMany({
          where,
          orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            category: { select: { name: true } },
            media: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } },
            _count: { select: { variants: true } },
          },
        }),
        db.product.count({ where }),
      ]);
      return paginate(
        rows.map((p) => ({
          id: p.id,
          slug: p.slug,
          type: p.type,
          status: p.status,
          name: p.name,
          category: p.category?.name ?? null,
          basePriceMinor: p.basePriceMinor,
          stockMode: p.stockMode,
          stockQty: p.stockQty,
          variants: p._count.variants,
          allergensConfirmed: Boolean(p.allergensConfirmedAt),
          isFeatured: p.isFeatured,
          isDemo: p.isDemo,
          salesCount: p.salesCount,
          image: mediaDto(svc.storage, p.media[0]?.media),
          updatedAt: p.updatedAt,
        })),
        total,
        query.page,
        query.pageSize,
      );
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/products/:id", summary: "One product with everything", tags: T, access: "staff", permission: "products.view", params: idParams }, async ({ params }) => {
    const p = await db.product.findUnique({ where: { id: params.id }, include: fullInclude });
    if (!p) throw notFound();
    return { ...p, media: p.media.map((m) => ({ mediaId: m.mediaId, role: m.role, media: mediaDto(svc.storage, m.media) })) };
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/products", summary: "Create a product", tags: T, access: "staff", permission: "products.edit", body: productBody, status: 201 }, async ({ req, body }) => {
    const { id } = await saveProduct(req.ctx.staff!.id, body);
    await audit(svc, req, { action: "product.create", entity: "Product", entityId: id, summary: body.slug });
    return { id };
  });

  route(r, svc, { method: "put", path: "/api/v1/admin/products/:id", summary: "Save a product", tags: T, access: "staff", permission: "products.edit", params: idParams, body: productBody }, async ({ req, params, body }) => {
    const { before } = await saveProduct(req.ctx.staff!.id, body, params.id);
    await audit(svc, req, {
      action: "product.update",
      entity: "Product",
      entityId: params.id,
      summary: body.slug,
      before: before ? { status: before.status, basePriceMinor: before.basePriceMinor, allergens: before.allergens } : undefined,
      after: { status: body.status, basePriceMinor: body.basePriceMinor, allergens: body.allergens },
    });
    return { id: params.id };
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/products/:id/allergens/confirm", summary: "Confirm the allergen list matches the recipe", tags: T, access: "staff", permission: "products.edit", params: idParams },
    async ({ req, params }) => {
      const p = await db.product.update({ where: { id: params.id }, data: { allergensConfirmedAt: svc.now(), allergensConfirmedBy: req.ctx.staff!.id } });
      await audit(svc, req, { action: "product.allergens.confirm", entity: "Product", entityId: p.id, after: { allergens: p.allergens, mayContain: p.mayContain } });
      return ok;
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/products/:id/duplicate", summary: "Copy a product as a draft", tags: T, access: "staff", permission: "products.edit", params: idParams, status: 201 }, async ({ req, params }) => {
    const p = await db.product.findUnique({ where: { id: params.id }, include: fullInclude });
    if (!p) throw notFound();
    const copySlug = `${p.slug}-copy-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    const body = productBody.parse({
      ...p,
      slug: copySlug,
      status: "DRAFT",
      confirmAllergens: false,
      isDemo: undefined,
      variants: p.variants.map((v) => ({ ...v, id: undefined, sku: null })),
      optionGroups: p.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o, id: undefined })) })),
      media: p.media.map((m) => ({ mediaId: m.mediaId, role: m.role })),
      ingredients: p.ingredients.map((i) => ({ ingredientId: i.ingredientId, quantityPerUnit: i.quantityPerUnit })),
      collectionIds: p.collections.map((c) => c.collectionId),
      bundleItems: p.bundleItems.map((b) => ({ productId: b.productId, quantity: b.quantity })),
      seo: p.seo ?? {},
    });
    const { id } = await saveProduct(req.ctx.staff!.id, body);
    await audit(svc, req, { action: "product.duplicate", entity: "Product", entityId: id, summary: `from ${p.slug}`, after: { from: p.slug } });
    return { id };
  });

  route(r, svc, { method: "delete", path: "/api/v1/admin/products/:id", summary: "Delete a draft or archived product", tags: T, access: "staff", permission: "products.delete", params: idParams }, async ({ req, params }) => {
    const p = await db.product.findUnique({ where: { id: params.id } });
    if (!p) throw notFound();
    if (p.status === "ACTIVE") throw badRequest("active", "Archive the product first");
    await db.product.delete({ where: { id: p.id } });
    await db.cartItem.deleteMany({ where: { productId: p.id } });
    await audit(svc, req, { action: "product.delete", entity: "Product", entityId: p.id, summary: p.slug });
    return ok;
  });

  // ── Categories ──
  const categoryBody = z.object({
    slug,
    name: requiredLocalizedText(80),
    description: localizedText(600).nullable().optional(),
    imageId: z.string().max(64).nullable().optional(),
    parentId: z.string().max(64).nullable().optional(),
    sortOrder: z.number().int().default(0),
    isActive: z.boolean().default(true),
    seo,
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/categories", summary: "Categories", tags: T, access: "staff", permission: "products.view" }, async () => {
    const rows = await db.category.findMany({ orderBy: { sortOrder: "asc" }, include: { image: true, _count: { select: { products: true } } } });
    return rows.map((c) => ({ ...c, image: mediaDto(svc.storage, c.image), products: c._count.products, _count: undefined }));
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/categories", summary: "Add a category", tags: T, access: "staff", permission: "products.edit", body: categoryBody, status: 201 }, async ({ req, body }) => {
    const c = await db.category.create({ data: { ...body, description: body.description ?? undefined, seo: body.seo as never } });
    await audit(svc, req, { action: "category.create", entity: "Category", entityId: c.id, summary: c.slug });
    return c;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/categories/:id", summary: "Edit a category", tags: T, access: "staff", permission: "products.edit", params: idParams, body: categoryBody }, async ({ req, params, body }) => {
    if (body.parentId === params.id) throw badRequest("parent_self", "A category cannot be its own parent");
    const c = await db.category.update({ where: { id: params.id }, data: { ...body, description: body.description ?? undefined, seo: body.seo as never } });
    const products = await db.product.findMany({ where: { categoryId: c.id }, select: { id: true } });
    for (const p of products) await refreshSearchText(db, p.id);
    await audit(svc, req, { action: "category.update", entity: "Category", entityId: c.id, summary: c.slug });
    return c;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/categories/:id", summary: "Delete a category (its products keep existing)", tags: T, access: "staff", permission: "products.delete", params: idParams }, async ({ req, params }) => {
    await db.category.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "category.delete", entity: "Category", entityId: params.id });
    return ok;
  });

  // ── Collections ──
  const collectionBody = z.object({
    slug,
    name: requiredLocalizedText(80),
    description: localizedText(800).nullable().optional(),
    kind: z.enum(["STANDARD", "SIGNATURE", "SEASONAL", "WEDDING", "GIFT"]).default("STANDARD"),
    imageId: z.string().max(64).nullable().optional(),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    startsAt: z.coerce.date().nullable().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    sortOrder: z.number().int().default(0),
    seo,
    productIds: z.array(z.string().max(64)).max(200).default([]),
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/collections", summary: "Collections", tags: T, access: "staff", permission: "products.view" }, async () => {
    const rows = await db.collection.findMany({ orderBy: { sortOrder: "asc" }, include: { image: true, items: { orderBy: { sortOrder: "asc" }, select: { productId: true } } } });
    return rows.map((c) => ({ ...c, image: mediaDto(svc.storage, c.image), productIds: c.items.map((i) => i.productId), items: undefined }));
  });

  async function saveCollection(body: z.infer<typeof collectionBody>, id?: string) {
    const { productIds, ...rest } = body;
    const data = { ...rest, description: rest.description ?? undefined, seo: rest.seo as never };
    return db.$transaction(async (tx) => {
      const c = id ? await tx.collection.update({ where: { id }, data }) : await tx.collection.create({ data });
      await tx.collectionItem.deleteMany({ where: { collectionId: c.id } });
      for (const [i, pid] of [...new Set(productIds)].entries()) await tx.collectionItem.create({ data: { collectionId: c.id, productId: pid, sortOrder: i } });
      return c;
    });
  }

  route(r, svc, { method: "post", path: "/api/v1/admin/collections", summary: "Add a collection", tags: T, access: "staff", permission: "products.edit", body: collectionBody, status: 201 }, async ({ req, body }) => {
    const c = await saveCollection(body);
    await audit(svc, req, { action: "collection.create", entity: "Collection", entityId: c.id, summary: c.slug });
    return c;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/collections/:id", summary: "Edit a collection and its products", tags: T, access: "staff", permission: "products.edit", params: idParams, body: collectionBody }, async ({ req, params, body }) => {
    const c = await saveCollection(body, params.id);
    await audit(svc, req, { action: "collection.update", entity: "Collection", entityId: c.id, summary: c.slug });
    return c;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/collections/:id", summary: "Delete a collection", tags: T, access: "staff", permission: "products.delete", params: idParams }, async ({ req, params }) => {
    await db.collection.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "collection.delete", entity: "Collection", entityId: params.id });
    return ok;
  });

  // ── Ingredients ──
  const ingredientBody = z.object({
    name: requiredLocalizedText(80),
    allergens: allergenList,
    unit: z.enum(["g", "ml", "pcs"]).default("g"),
    notes: z.string().trim().max(300).nullable().optional(),
  });
  route(r, svc, { method: "get", path: "/api/v1/admin/ingredients", summary: "Ingredients", tags: T, access: "staff", permission: "products.view" }, () =>
    db.ingredient.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { products: true } } } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/ingredients", summary: "Add an ingredient", tags: T, access: "staff", permission: "products.edit", body: ingredientBody, status: 201 }, async ({ req, body }) => {
    const i = await db.ingredient.create({ data: body });
    await audit(svc, req, { action: "ingredient.create", entity: "Ingredient", entityId: i.id });
    return i;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/ingredients/:id", summary: "Edit an ingredient", tags: T, access: "staff", permission: "products.edit", params: idParams, body: ingredientBody }, async ({ req, params, body }) => {
    const before = await db.ingredient.findUnique({ where: { id: params.id } });
    if (!before) throw notFound();
    const i = await db.ingredient.update({ where: { id: params.id }, data: body });
    if (before.allergens.slice().sort().join() !== body.allergens.slice().sort().join()) {
      // Products using it must have their allergen list checked again.
      await db.product.updateMany({ where: { ingredients: { some: { ingredientId: i.id } } }, data: { allergensConfirmedAt: null, allergensConfirmedBy: null } });
    }
    await audit(svc, req, { action: "ingredient.update", entity: "Ingredient", entityId: i.id, before, after: i });
    return i;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/ingredients/:id", summary: "Delete an ingredient", tags: T, access: "staff", permission: "products.delete", params: idParams }, async ({ req, params }) => {
    await db.ingredient.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "ingredient.delete", entity: "Ingredient", entityId: params.id });
    return ok;
  });

  // ── Stock ──
  route(r, svc, { method: "get", path: "/api/v1/admin/inventory", summary: "Stocked products and recent movements", tags: T, access: "staff", permission: "products.view" }, async () => {
    const [products, movements] = await Promise.all([
      db.product.findMany({
        where: { stockMode: "STOCKED", status: { not: "ARCHIVED" } },
        orderBy: { stockQty: "asc" },
        select: { id: true, name: true, slug: true, stockQty: true, status: true, variants: { select: { id: true, name: true, stockQty: true } } },
      }),
      db.inventoryMovement.findMany({ orderBy: { createdAt: "desc" }, take: 60, include: { product: { select: { name: true } } } }),
    ]);
    return { products, movements };
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/inventory/adjust",
      summary: "Add or remove stock",
      tags: T,
      access: "staff",
      permission: "inventory.edit",
      body: z.object({
        productId: z.string().max(64),
        variantId: z.string().max(64).nullable().optional(),
        delta: z.number().int().min(-10_000).max(10_000).refine((v) => v !== 0, "Enter a change"),
        reason: z.enum(["RESTOCK", "ADJUSTMENT"]),
        note: z.string().trim().max(200).optional(),
      }),
    },
    async ({ req, body }) => {
      const n = await db.$transaction(async (tx) => {
        const changed = body.variantId
          ? await tx.$executeRaw`UPDATE "ProductVariant" SET "stockQty" = COALESCE("stockQty", 0) + ${body.delta}, "updatedAt" = NOW()
              WHERE "id" = ${body.variantId} AND "productId" = ${body.productId} AND COALESCE("stockQty", 0) + ${body.delta} >= 0`
          : await tx.$executeRaw`UPDATE "Product" SET "stockQty" = COALESCE("stockQty", 0) + ${body.delta}, "updatedAt" = NOW()
              WHERE "id" = ${body.productId} AND "stockMode" = 'STOCKED' AND COALESCE("stockQty", 0) + ${body.delta} >= 0`;
        if (changed === 0) throw conflict("stock_invalid", "Stock cannot go below zero (or the product is made to order)");
        await tx.inventoryMovement.create({
          data: { productId: body.productId, variantId: body.variantId ?? null, delta: body.delta, reason: body.reason, actorId: req.ctx.staff!.id, note: body.note },
        });
        return changed;
      });
      await audit(svc, req, { action: "inventory.adjust", entity: "Product", entityId: body.productId, summary: `${body.delta > 0 ? "+" : ""}${body.delta} ${body.reason}`, after: { delta: body.delta, reason: body.reason } });
      return { ok: n > 0 };
    },
  );

  // ── Cake builder options ──
  const builderBody = z.object({
    group: z.enum(BUILDER_GROUPS),
    key: z.string().trim().regex(/^[a-z0-9-]{2,50}$/),
    name: requiredLocalizedText(80),
    description: localizedText(300).nullable().optional(),
    active: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
    priceMinor: z.number().int().min(0).max(100_000_00).default(0),
    perServingMinor: z.number().int().min(0).max(100_000).default(0),
    perTierMinor: z.number().int().min(0).max(100_000_00).default(0),
    leadTimeHours: z.number().int().min(0).max(24 * 30).default(0),
    capacityUnits: z.number().int().min(0).max(100).default(0),
    allergens: allergenList,
    color: hexColor.nullable().optional(),
    render: z.record(z.string().max(30), z.union([z.string().max(60), z.number(), z.boolean()])).nullable().optional(),
    rules: z
      .object({
        minTiers: z.number().int().min(1).max(6).optional(),
        maxTiers: z.number().int().min(1).max(6).optional(),
        shapes: z.array(z.string().max(50)).max(10).optional(),
        excludes: z.array(z.string().max(50)).max(30).optional(),
      })
      .nullable()
      .optional(),
    size: z.object({ diameterCm: z.number().int().min(5).max(80), servings: z.number().int().min(1).max(500) }).nullable().optional(),
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/builder/options", summary: "Cake builder options", tags: T, access: "staff", permission: "products.view" }, () =>
    db.builderOption.findMany({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }] }),
  );
  const builderData = (b: z.infer<typeof builderBody>) => ({
    ...b,
    description: b.description ?? undefined,
    color: b.color ?? null,
    render: (b.render ?? undefined) as never,
    rules: (b.rules ?? undefined) as never,
    size: (b.size ?? undefined) as never,
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/builder/options", summary: "Add a builder option", tags: T, access: "staff", permission: "builder.edit", body: builderBody, status: 201 }, async ({ req, body }) => {
    if (body.group === "size" && !body.size) throw badRequest("size_required", "Sizes need a diameter and servings");
    const o = await db.builderOption.create({ data: builderData(body) });
    await audit(svc, req, { action: "builder.create", entity: "BuilderOption", entityId: o.id, after: o });
    return o;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/builder/options/:id", summary: "Edit a builder option", tags: T, access: "staff", permission: "builder.edit", params: idParams, body: builderBody }, async ({ req, params, body }) => {
    if (body.group === "size" && !body.size) throw badRequest("size_required", "Sizes need a diameter and servings");
    const before = await db.builderOption.findUnique({ where: { id: params.id } });
    if (!before) throw notFound();
    const o = await db.builderOption.update({ where: { id: params.id }, data: builderData(body) });
    await audit(svc, req, { action: "builder.update", entity: "BuilderOption", entityId: o.id, before, after: o });
    return o;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/builder/options/:id", summary: "Delete a builder option", tags: T, access: "staff", permission: "builder.edit", params: idParams }, async ({ req, params }) => {
    await db.builderOption.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "builder.delete", entity: "BuilderOption", entityId: params.id });
    return ok;
  });

  // ── Media library ──
  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/media",
      summary: "Uploaded images, videos and 3D models",
      tags: T,
      access: "staff",
      permission: ["products.view", "content.edit"],
      query: pageQuery.extend({
        kind: z.enum(["IMAGE", "VIDEO", "MODEL"]).optional(),
        /** Comma-separated ids, to show files a page or product already uses. */
        ids: z.string().max(2000).optional(),
      }),
    },
    async ({ query }) => {
      const ids = query.ids ? query.ids.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 60) : null;
      const where = { isPrivate: false, ...(query.kind ? { kind: query.kind } : {}), ...(ids ? { id: { in: ids } } : {}) };
      const [rows, total] = await Promise.all([
        db.media.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.media.count({ where }),
      ]);
      return paginate(
        rows.map((m) => ({ ...mediaDto(svc.storage, m)!, bytes: m.bytes, mime: m.mime, isDemo: m.isDemo, createdAt: m.createdAt })),
        total,
        query.page,
        query.pageSize,
      );
    },
  );

  describeRoute({
    method: "post",
    path: "/api/v1/admin/media",
    summary: "Upload a picture, video or 3D model",
    description:
      "Staff permission: products.edit or content.edit. Files are recognised by their contents: JPEG, PNG, WebP or AVIF pictures (15 MB; re-encoded, metadata removed, responsive sizes made), MP4, MOV, M4V, WebM or MKV videos (250 MB; optional width and height fields give the picture size) and GLB models (15 MB). 60 uploads per 10 minutes.",
    tags: ["Admin: catalogue"],
    access: "staff",
    upload: ["file"],
    status: 201,
  });
  r.post("/api/v1/admin/media", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to the admin to continue");
      if (!staff.permissions.has("products.edit") && !staff.permissions.has("content.edit")) throw new HttpError(403, "forbidden");
      const hit = await svc.limiter.hit(`upload:${staff.id}`, 60, 600);
      if (!hit.ok) throw new HttpError(429, "rate_limited", "Too many uploads. Try again in a few minutes.");
      let media;
      await new Promise<void>((resolve, reject) =>
        upload.single("file")(req, res, (err: unknown) => (err ? reject(badRequest("upload_failed", `The file is too large (${VIDEO_MB} MB at most)`)) : resolve())),
      );
      const file = req.file;
      if (!file) throw badRequest("no_file", "Choose a file");
      try {
        const head = await headOf(file.path);
        const kind = sniff(head);
        if (!kind && unplayableVideo(head)) throw badRequest("video_format", "Browsers cannot play this kind of video. Export it as MP4 (H.264) and upload that.");
        if (!kind) throw badRequest("file_type", "Upload JPEG, PNG, WebP or AVIF images, MP4, MOV or WebM videos, or GLB models");
        const alt = typeof req.body?.alt === "string" ? { en: req.body.alt.slice(0, 200) } : undefined;
        const folder = `library/${new Date().toISOString().slice(0, 7)}`;
        const base = `${folder}/${randomToken(10).replace(/[^a-zA-Z0-9]/g, "x")}`;
        if (kind.kind === "image") {
          if (file.size > 15 * 1024 * 1024) throw badRequest("too_large", "Images can be up to 15 MB");
          const img = await processImage(await readFile(file.path));
          await svc.storage.put(`${base}.webp`, img.original, "image/webp");
          const variants = [];
          for (const v of img.variants) {
            const key = `${base}-${v.width}.${v.format}`;
            await svc.storage.put(key, v.data, `image/${v.format}`);
            variants.push({ format: v.format, width: v.width, key, bytes: v.data.length });
          }
          media = await db.media.create({
            data: {
              kind: "IMAGE",
              storageKey: `${base}.webp`,
              mime: "image/webp",
              bytes: img.original.length,
              width: img.width,
              height: img.height,
              variants: variants as never,
              blurDataUrl: img.blurDataUrl,
              transparent: img.transparent,
              alt: alt as never,
              uploadedById: staff.id,
            },
          });
        } else {
          const limit = kind.kind === "model" ? 15 : VIDEO_MB;
          if (file.size > limit * 1024 * 1024) throw badRequest("too_large", `This kind of file can be up to ${limit} MB`);
          const ext = kind.mime === "video/webm" ? "webm" : kind.kind === "video" ? "mp4" : "glb";
          // The admin's browser has already opened the video and reports its picture size, which the
          // storefront uses to keep its place before it loads. Only a sensible size is kept.
          const dim = (v: unknown) => {
            const n = Number(v);
            return Number.isInteger(n) && n >= 16 && n <= 8192 ? n : null;
          };
          const width = kind.kind === "video" ? dim(req.body?.width) : null;
          const height = width ? dim(req.body?.height) : null;
          await svc.storage.putFile(`${base}.${ext}`, file.path, kind.mime);
          media = await db.media.create({
            data: {
              kind: kind.kind === "video" ? "VIDEO" : "MODEL",
              storageKey: `${base}.${ext}`,
              mime: kind.mime,
              bytes: file.size,
              width: height ? width : null,
              height,
              alt: alt as never,
              uploadedById: staff.id,
            },
          });
        }
      } finally {
        await rm(file.path, { force: true }).catch(() => undefined);
      }
      await svc.db.auditLog.create({ data: { actorId: staff.id, action: "media.upload", entity: "Media", entityId: media.id, ip: req.ctx.ip } });
      res.status(201).json(mediaDto(svc.storage, media));
    } catch (err) {
      next(err);
    }
  });

  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/admin/media/:id", summary: "Describe an image for screen readers", tags: T, access: "staff", permission: "products.edit", params: idParams, body: z.object({ alt: localizedText(200) }) },
    async ({ params, body }) => mediaDto(svc.storage, await db.media.update({ where: { id: params.id }, data: { alt: body.alt } })),
  );

  route(r, svc, { method: "delete", path: "/api/v1/admin/media/:id", summary: "Delete a file", tags: T, access: "staff", permission: "products.delete", params: idParams }, async ({ req, params }) => {
    const m = await db.media.findUnique({ where: { id: params.id } });
    if (!m) throw notFound();
    const used = await db.productMedia.count({ where: { mediaId: m.id } });
    if (used > 0) throw badRequest("in_use", "Remove this file from its products first");
    // Pages and homepage scenes keep files by id, in their published copy or their draft.
    const docs = await db.contentDocument.findMany({ select: { published: true, draft: true } });
    if (docs.some((d) => JSON.stringify([d.published, d.draft]).includes(`"${m.id}"`))) {
      throw badRequest("in_use_content", "This file is shown on the website: remove it from its page or scene first");
    }
    await db.media.delete({ where: { id: m.id } });
    const variants = (Array.isArray(m.variants) ? m.variants : []) as { key: string }[];
    for (const key of [m.storageKey, ...variants.map((v) => v.key)]) await svc.storage.remove(key, m.isPrivate).catch(() => undefined);
    await audit(svc, req, { action: "media.delete", entity: "Media", entityId: m.id });
    return ok;
  });

  return r;
}
