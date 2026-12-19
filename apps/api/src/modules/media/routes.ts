import { Router } from "express";
import type { Services } from "../../lib/context";
import { safeKey } from "../../lib/storage";

const TYPES: Record<string, string> = {
  avif: "image/avif",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  glb: "model/gltf-binary",
};

/**
 * Serves public media when no CDN address is configured (development and small single-server
 * setups). Private files (customers' reference photos) are never served here: the admin opens them
 * through a staff-only endpoint.
 */
export function mediaRoutes(svc: Services) {
  const r = Router();
  r.get("/media/*key", async (req, res, next) => {
    try {
      const parts = (req.params as { key: string[] }).key;
      const key = Array.isArray(parts) ? parts.join("/") : String(parts);
      try {
        safeKey(key);
      } catch {
        res.status(404).end();
        return;
      }
      const ext = key.split(".").pop()?.toLowerCase() ?? "";
      const type = TYPES[ext];
      if (!type) {
        res.status(404).end();
        return;
      }
      const data = await svc.storage.get(key, false);
      if (!data) {
        res.status(404).end();
        return;
      }
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (ext === "svg") res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      res.end(data);
    } catch (err) {
      next(err);
    }
  });
  return r;
}
