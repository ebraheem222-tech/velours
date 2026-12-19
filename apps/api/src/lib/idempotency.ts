import type { Request } from "express";
import type { Services } from "./context";
import { conflict, badRequest } from "./errors";
import { sha256 } from "./crypto";

/**
 * Makes a request safe to retry. The browser sends an Idempotency-Key header; the first request
 * runs and its response is stored, a retry with the same key gets the stored response, and a
 * concurrent duplicate is refused while the first is still running.
 */
export async function withIdempotency<T>(
  svc: Services,
  req: Request,
  scope: string,
  run: (key: string) => Promise<T>,
): Promise<T> {
  const header = req.headers["idempotency-key"];
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw || !/^[\w-]{16,100}$/.test(raw)) throw badRequest("idempotency_key_required", "Missing Idempotency-Key header");
  const owner = req.ctx.customer?.id ?? req.ctx.guestToken ?? req.ctx.ip;
  const key = sha256(`${scope}:${owner}:${raw}`);
  const requestHash = sha256(JSON.stringify(req.body ?? {}));
  const now = svc.now();

  const existing = await svc.db.idempotencyRecord.findUnique({ where: { key } });
  if (existing && existing.expiresAt > now) {
    if (existing.requestHash !== requestHash) throw conflict("idempotency_mismatch", "This key was used for a different request");
    if (existing.status === "DONE") return existing.response as T;
    throw conflict("in_progress", "This request is already being processed");
  }
  if (existing) await svc.db.idempotencyRecord.delete({ where: { key } });

  try {
    await svc.db.idempotencyRecord.create({
      data: { key, scope, requestHash, status: "IN_PROGRESS", expiresAt: new Date(now.getTime() + 24 * 3600_000) },
    });
  } catch {
    throw conflict("in_progress", "This request is already being processed");
  }

  try {
    const result = await run(key);
    await svc.db.idempotencyRecord.update({
      where: { key },
      data: { status: "DONE", response: JSON.parse(JSON.stringify(result ?? null)) },
    });
    return result;
  } catch (err) {
    // A failed attempt may be retried with the same key.
    await svc.db.idempotencyRecord.delete({ where: { key } }).catch(() => undefined);
    throw err;
  }
}
