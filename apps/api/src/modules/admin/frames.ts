import { Router } from "express";
import multer from "multer";
import sharp, { type OutputInfo } from "sharp";
import { z } from "zod";
import type { Services } from "../../lib/context";
import type { Storage } from "../../lib/storage";
import { audit } from "../../lib/audit";
import { randomToken } from "../../lib/crypto";
import { badRequest, HttpError, notFound } from "../../lib/errors";
import { describeRoute, idParams, ok, route } from "../../lib/http";
import { MAX_IMAGE_PIXELS, sniff } from "../../lib/images";

/** A set holds at most this many frames: a few seconds of film at 30 frames a second. */
export const MAX_FRAMES = 300;
/** Frames sent in one request. */
const PER_REQUEST = 24;
/** Widest frame kept for computers, and for phones. */
const WIDE = 1920;
const SMALL = 720;

export interface Frame {
  id: string;
  key: string;
  small: string;
  bytes: number;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: PER_REQUEST, fields: 4 } });

const framesOf = (value: unknown): Frame[] => (Array.isArray(value) ? (value as Frame[]) : []);

/** What the storefront needs to play a set: its size and the address of every frame, in order. */
export function frameSetDto(storage: Storage, set: { id: string; width: number; height: number; frames: unknown } | null) {
  if (!set) return null;
  const frames = framesOf(set.frames);
  if (frames.length < 2) return null;
  return { id: set.id, width: set.width, height: set.height, urls: frames.map((f) => storage.publicUrl(f.key)), small: frames.map((f) => storage.publicUrl(f.small)) };
}

/**
 * Scroll scenes: a film cut into pictures, edited frame by frame. Frames arrive from the admin
 * (cut from a video in the browser, or the bakery's own pictures), are decoded and encoded again like
 * every upload (nothing hidden in a file survives), in a computer and a phone size.
 */
export function frameRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: content"];
  const view = (s: { id: string; name: string; width: number; height: number; frames: unknown; updatedAt: Date }) => ({
    id: s.id,
    name: s.name,
    width: s.width,
    height: s.height,
    updatedAt: s.updatedAt,
    frames: framesOf(s.frames).map((f) => ({ id: f.id, url: svc.storage.publicUrl(f.key), small: svc.storage.publicUrl(f.small) })),
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/frames", summary: "Scroll scenes (frame sets)", tags: T, access: "staff", permission: "content.edit" }, async () => {
    const rows = await db.frameSet.findMany({ orderBy: { updatedAt: "desc" }, take: 100 });
    return rows.map((s) => {
      const frames = framesOf(s.frames);
      return { id: s.id, name: s.name, width: s.width, height: s.height, count: frames.length, cover: frames[0] ? svc.storage.publicUrl(frames[0].small) : null, updatedAt: s.updatedAt };
    });
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/frames", summary: "Start an empty frame set", tags: T, access: "staff", permission: "content.edit", body: z.object({ name: z.string().trim().max(120).default("") }), status: 201 },
    async ({ req, body }) => {
      const set = await db.frameSet.create({ data: { name: body.name, width: 0, height: 0, frames: [], uploadedById: req.ctx.staff!.id } });
      return view(set);
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/frames/:id", summary: "One frame set, every frame in order", tags: T, access: "staff", permission: "content.edit", params: idParams }, async ({ params }) => {
    const set = await db.frameSet.findUnique({ where: { id: params.id } });
    if (!set) throw notFound();
    return view(set);
  });

  describeRoute({
    method: "post",
    path: "/api/v1/admin/frames/:id/frames",
    summary: "Add frames (JPEG, PNG, WebP or AVIF pictures, 24 at a time) at the end or at a position",
    description: "Staff permission: content.edit. Field \"at\": the position to insert at (default: the end). At most 300 frames in a set.",
    tags: T,
    access: "staff",
    upload: ["frames"],
  });
  r.post("/api/v1/admin/frames/:id/frames", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to the admin to continue");
      if (!staff.permissions.has("content.edit")) throw new HttpError(403, "forbidden");
      const hit = await svc.limiter.hit(`frames:${staff.id}`, 150, 600);
      if (!hit.ok) throw new HttpError(429, "rate_limited", "Too many uploads. Try again in a few minutes.");
      const set = await db.frameSet.findUnique({ where: { id: String(req.params.id) } });
      if (!set) throw notFound();
      await new Promise<void>((resolve, reject) =>
        upload.array("frames", PER_REQUEST)(req, res, (err: unknown) => (err ? reject(badRequest("upload_failed", `Send at most ${PER_REQUEST} frames of 8 MB each at a time`)) : resolve())),
      );
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) throw badRequest("no_file", "Choose a file");
      const current = framesOf(set.frames);
      if (current.length + files.length > MAX_FRAMES) throw badRequest("too_many_frames", `A scroll scene can have at most ${MAX_FRAMES} frames`);
      let { width, height } = set;
      const added: Frame[] = [];
      for (const file of files) {
        const kind = sniff(file.buffer);
        if (kind?.kind !== "image") throw badRequest("file_type", "Frames must be JPEG, PNG, WebP or AVIF pictures");
        let wide: { data: Buffer; info: OutputInfo };
        let small: Buffer;
        try {
          const img = sharp(file.buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" }).rotate();
          wide = await img.clone().resize({ width: WIDE, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
          small = await img.clone().resize({ width: SMALL, withoutEnlargement: true }).webp({ quality: 70 }).toBuffer();
        } catch {
          throw badRequest("image_unreadable", "One of the frames could not be read. Save it again as JPEG or PNG and try again.");
        }
        if (!width || !height) {
          width = wide.info.width;
          height = wide.info.height;
        }
        const id = randomToken(8).replace(/[^a-zA-Z0-9]/g, "x");
        const key = `frames/${set.id}/${id}.webp`;
        const smallKey = `frames/${set.id}/${id}-s.webp`;
        await svc.storage.put(key, wide.data, "image/webp");
        await svc.storage.put(smallKey, small, "image/webp");
        added.push({ id, key, small: smallKey, bytes: wide.data.length + small.length });
      }
      const at = Number.isInteger(Number(req.body?.at)) ? Math.min(Math.max(0, Number(req.body.at)), current.length) : current.length;
      const frames = [...current.slice(0, at), ...added, ...current.slice(at)];
      const saved = await db.frameSet.update({ where: { id: set.id }, data: { frames: frames as never, width, height } });
      res.status(201).json(view(saved));
    } catch (err) {
      next(err);
    }
  });

  route(
    r,
    svc,
    {
      method: "put",
      path: "/api/v1/admin/frames/:id",
      summary: "Rename a frame set, or reorder, repeat and remove its frames",
      tags: T,
      access: "staff",
      permission: "content.edit",
      params: idParams,
      body: z.object({ name: z.string().trim().max(120).optional(), order: z.array(z.string().max(40)).max(MAX_FRAMES).optional() }),
    },
    async ({ req, params, body }) => {
      const set = await db.frameSet.findUnique({ where: { id: params.id } });
      if (!set) throw notFound();
      const current = framesOf(set.frames);
      let frames = current;
      if (body.order) {
        const byId = new Map(current.map((f) => [f.id, f]));
        if (body.order.some((id) => !byId.has(id))) throw badRequest("unknown_frame", "That frame is not in this scene any more. Reload the page.");
        frames = body.order.map((id) => byId.get(id)!);
        // Files no frame uses any more are deleted.
        const kept = new Set(body.order);
        for (const f of current) if (!kept.has(f.id)) for (const key of [f.key, f.small]) await svc.storage.remove(key).catch(() => undefined);
      }
      const saved = await db.frameSet.update({
        where: { id: set.id },
        data: { ...(body.name !== undefined ? { name: body.name } : {}), frames: frames as never, ...(frames.length === 0 ? { width: 0, height: 0 } : {}) },
      });
      if (body.order && frames.length !== current.length) {
        await audit(svc, req, { action: "frames.edit", entity: "FrameSet", entityId: set.id, after: { frames: frames.length, before: current.length } });
      }
      return view(saved);
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/admin/frames/:id", summary: "Delete a frame set and its pictures", tags: T, access: "staff", permission: "content.edit", params: idParams }, async ({ req, params }) => {
    const set = await db.frameSet.findUnique({ where: { id: params.id } });
    if (!set) throw notFound();
    const docs = await db.contentDocument.findMany({ select: { published: true, draft: true } });
    if (docs.some((d) => JSON.stringify([d.published, d.draft]).includes(`"${set.id}"`))) {
      throw badRequest("in_use_content", "This scroll scene is on the website: take it off its scene first");
    }
    await db.frameSet.delete({ where: { id: set.id } });
    for (const f of framesOf(set.frames)) for (const key of [f.key, f.small]) await svc.storage.remove(key).catch(() => undefined);
    await audit(svc, req, { action: "frames.delete", entity: "FrameSet", entityId: set.id });
    return ok;
  });

  return r;
}
