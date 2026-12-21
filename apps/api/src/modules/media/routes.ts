import { Router } from "express";
import { pipeline } from "node:stream/promises";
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
 *
 * Files are streamed, never read whole into memory, and a byte range is answered with just those
 * bytes (206): a browser starts a video before all of it has arrived, jumps to any moment of it, and
 * Safari plays no video at all from a server that cannot do this.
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
      const file = await svc.storage.open(key, false, typeof req.headers.range === "string" ? req.headers.range : undefined);
      if (!file) {
        res.status(404).end();
        return;
      }
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Accept-Ranges", "bytes");
      if (ext === "svg") res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      if ("unsatisfiable" in file) {
        res.setHeader("Content-Range", `bytes */${file.size}`);
        res.status(416).end();
        return;
      }
      // A CDN in front keeps whole files (their address changes with their content), never parts.
      if (!file.partial) res.setHeader("CDN-Cache-Control", "public, max-age=31536000");
      if (file.partial) {
        res.status(206);
        res.setHeader("Content-Range", `bytes ${file.start}-${file.end}/${file.size}`);
      }
      res.setHeader("Content-Length", String(Math.max(0, file.end - file.start + 1)));
      if (req.method === "HEAD") {
        file.body.destroy();
        res.end();
        return;
      }
      // A visitor who scrolls on stops the download half-way: that is no error.
      await pipeline(file.body, res).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== "ERR_STREAM_PREMATURE_CLOSE" && !res.destroyed) throw err;
      });
    } catch (err) {
      if (res.headersSent) res.destroy();
      else next(err);
    }
  });
  return r;
}
