import type { Request } from "express";
import type { Services } from "./context";
import type { Tx } from "./db";

/** Records who did what in the admin. Before/after snapshots omit secrets. */
export async function audit(
  svc: Services,
  req: Request | null,
  entry: { action: string; entity: string; entityId?: string | null; summary?: string; before?: unknown; after?: unknown; actorId?: string },
  tx?: Tx,
) {
  const strip = (v: unknown) => {
    if (!v || typeof v !== "object") return v ?? undefined;
    const copy = JSON.parse(JSON.stringify(v)) as Record<string, unknown>;
    for (const k of ["passwordHash", "totpSecret", "tokenHash", "codeHash"]) delete copy[k];
    return copy;
  };
  await (tx ?? svc.db).auditLog.create({
    data: {
      actorId: entry.actorId ?? req?.ctx.staff?.id ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      summary: entry.summary?.slice(0, 500),
      before: strip(entry.before) as never,
      after: strip(entry.after) as never,
      ip: req?.ctx.ip,
    },
  });
}
