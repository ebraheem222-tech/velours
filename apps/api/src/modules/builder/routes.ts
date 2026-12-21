import { Router, type Request } from "express";
import multer from "multer";
import { z } from "zod";
import { cakeConfigSchema, previewSpec, quoteCake } from "@velours/shared";
import type { Services } from "../../lib/context";
import { randomToken } from "../../lib/crypto";
import { badRequest, notFound } from "../../lib/errors";
import { describeRoute, idParams, route } from "../../lib/http";
import { processImage, sniff } from "../../lib/images";
import { ensureGuestToken } from "../../lib/sessions";
import { availability } from "../checkout/capacity";
import { loadBuilderCatalog } from "./catalog";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

export function builderRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(r, svc, { method: "get", path: "/api/v1/builder", summary: "Builder options, prices and rules", tags: ["Cake builder"] }, async () => {
    const [catalog, product] = await Promise.all([
      loadBuilderCatalog(db),
      db.product.findFirst({ where: { type: "CUSTOM_CAKE", status: "ACTIVE" }, select: { id: true, slug: true, basePriceMinor: true } }),
    ]);
    return { ...catalog, product };
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/builder/quote", summary: "Validate a cake design and price it (the server's price is final)", tags: ["Cake builder"], limit: "quote", body: z.object({ config: cakeConfigSchema }) },
    async ({ body }) => {
      const catalog = await loadBuilderCatalog(db);
      const quote = quoteCake(body.config, catalog);
      const preview = quote.ok ? previewSpec(body.config, catalog) : null;
      return { quote, preview };
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/builder/availability",
      summary: "Days on which this design can be ready",
      tags: ["Cake builder"],
      limit: "quote",
      body: z.object({ config: cakeConfigSchema, fulfillment: z.enum(["DELIVERY", "PICKUP"]).default("PICKUP") }),
    },
    async ({ body }) => {
      const catalog = await loadBuilderCatalog(db);
      const quote = quoteCake(body.config, catalog);
      if (!quote.ok) throw badRequest("invalid_design", "Fix the design first", quote.errors);
      const days = await availability(svc, { units: quote.capacityUnits, leadHours: quote.leadTimeHours, fulfillment: body.fulfillment, days: 35 });
      return { leadTimeHours: quote.leadTimeHours, days: days.map((d) => ({ day: d.day, open: d.open, reason: d.reason })) };
    },
  );

  const owner = (req: Request) =>
    req.ctx.customer ? { userId: req.ctx.customer.id } : req.ctx.guestToken ? { guestToken: req.ctx.guestToken } : null;

  route(r, svc, { method: "get", path: "/api/v1/builder/designs", summary: "Saved cake designs", tags: ["Cake builder"] }, async ({ req }) => {
    const who = owner(req);
    if (!who) return [];
    return db.savedCakeDesign.findMany({ where: who, orderBy: { updatedAt: "desc" }, take: 30 });
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/builder/designs",
      summary: "Save a cake design",
      tags: ["Cake builder"],
      limit: "forms",
      body: z.object({ name: z.string().trim().min(1).max(60), config: cakeConfigSchema }),
      status: 201,
    },
    async ({ req, res, body }) => {
      const catalog = await loadBuilderCatalog(db);
      const quote = quoteCake(body.config, catalog);
      if (!quote.ok) throw badRequest("invalid_design", "Fix the design first", quote.errors);
      const who = req.ctx.customer ? { userId: req.ctx.customer.id } : { guestToken: ensureGuestToken(svc, req, res) };
      const count = await db.savedCakeDesign.count({ where: who });
      if (count >= 30) throw badRequest("too_many_designs", "Delete an old design first");
      return db.savedCakeDesign.create({ data: { ...who, name: body.name, config: body.config as never, quoteMinor: quote.totalMinor } });
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/builder/designs/:id", summary: "Delete a saved design", tags: ["Cake builder"], params: idParams }, async ({ req, params }) => {
    const who = owner(req);
    if (!who) throw notFound();
    const n = await db.savedCakeDesign.deleteMany({ where: { id: params.id, ...who } });
    if (n.count === 0) throw notFound();
    return { ok: true };
  });

  // Reference photo for a custom cake. Stored privately: only staff can open it.
  describeRoute({
    method: "post",
    path: "/api/v1/builder/reference",
    summary: "Upload a reference photo for a custom cake",
    description:
      "A JPEG, PNG, WebP or AVIF photo up to 8 MB, stored privately: only staff can open it. Answers { mediaId }, to put in the design's referenceImageId (when the store allows reference photos). 10 uploads per 10 minutes.",
    tags: ["Cake builder"],
    access: "public",
    upload: ["file"],
    status: 201,
  });
  r.post("/api/v1/builder/reference", async (req, res, next) => {
    const hit = await svc.limiter.hit(`upload:${req.ctx.customer?.id ?? req.ctx.ip}`, 10, 600);
    if (!hit.ok) {
      res.status(429).json({ error: { code: "rate_limited", message: "Too many uploads. Try again later." } });
      return;
    }
    upload.single("file")(req, res, async (err: unknown) => {
      try {
        if (err) throw badRequest("upload_failed", "The photo could not be uploaded (8 MB at most)");
        const file = req.file;
        if (!file) throw badRequest("no_file", "Choose a photo");
        const kind = sniff(file.buffer);
        if (kind?.kind !== "image") throw badRequest("not_an_image", "Upload a JPEG, PNG, WebP or AVIF photo");
        const img = await processImage(file.buffer, { variants: false });
        const key = `references/${new Date().toISOString().slice(0, 7)}/${randomToken(12)}.webp`;
        await svc.storage.put(key, img.original, "image/webp", true);
        const media = await db.media.create({
          data: { kind: "IMAGE", storageKey: key, mime: "image/webp", bytes: img.original.length, width: img.width, height: img.height, isPrivate: true },
        });
        res.status(201).json({ mediaId: media.id });
      } catch (e) {
        next(e);
      }
    });
  });

  return r;
}
