import { Router } from "express";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, notFound } from "../../lib/errors";
import { idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { ipMatches, isInternal, parseRule, plainIp, shieldOf } from "../../lib/shield";

type Level = "ok" | "warn" | "bad" | "info";

/**
 * The admin's security page: how well the store is protected (a checklist with what to do), what
 * attackers tried lately, the addresses shut out, and a button that signs everybody out.
 */
export function securityRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: security"];
  const shield = shieldOf(svc);

  route(r, svc, { method: "get", path: "/api/v1/admin/security/overview", summary: "Protection checklist and what attackers tried lately", tags: T, access: "staff", permission: "audit.view" }, async ({ req }) => {
    const now = svc.now();
    const day = new Date(now.getTime() - 24 * 3600_000);
    const week = new Date(now.getTime() - 7 * 24 * 3600_000);
    const [settings, store, staff, dayCounts, weekCounts, activeBans, top] = await Promise.all([
      getSetting(db, "security"),
      getSetting(db, "store"),
      db.user.findMany({ where: { kind: "STAFF", isActive: true }, select: { id: true, name: true, email: true, totpEnabledAt: true, lastLoginAt: true, role: { select: { key: true } } } }),
      db.securityEvent.groupBy({ by: ["kind"], where: { createdAt: { gte: day } }, _count: { _all: true } }),
      db.securityEvent.groupBy({ by: ["kind"], where: { createdAt: { gte: week } }, _count: { _all: true } }),
      db.ipBan.count({ where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
      db.securityEvent.groupBy({ by: ["ip"], where: { createdAt: { gte: week }, kind: { notIn: ["login_ok", "new_device"] }, ip: { not: null } }, _count: { _all: true }, orderBy: { _count: { ip: "desc" } }, take: 8 }),
    ]);
    const env = svc.env;
    const https = env.PUBLIC_WEB_URL.startsWith("https://");
    const owners = staff.filter((s) => s.role?.key === "owner");
    const noTwoStep = staff.filter((s) => !s.totpEnabledAt);
    const stale = staff.filter((s) => !s.lastLoginAt || s.lastLoginAt.getTime() < now.getTime() - 90 * 24 * 3600_000);
    const sandbox = svc.payments.available().some((p) => p.key === "sandbox");
    const checks: { key: string; level: Level; names?: string[] }[] = [
      { key: "owner_two_step", level: owners.every((o) => o.totpEnabledAt) ? "ok" : "bad", names: owners.filter((o) => !o.totpEnabledAt).map((o) => o.name) },
      { key: "staff_two_step", level: noTwoStep.length === 0 ? "ok" : settings.requireStaffTwoStep ? "warn" : "warn", names: noTwoStep.map((s) => s.name) },
      { key: "require_two_step", level: settings.requireStaffTwoStep ? "ok" : "warn" },
      { key: "https", level: https ? "ok" : env.isProduction ? "bad" : "info" },
      { key: "auto_ban", level: settings.autoBan ? "ok" : "warn" },
      { key: "payments", level: sandbox ? (env.isProduction && !env.DEMO_SITE ? "bad" : "info") : "ok" },
      { key: "demo_mode", level: env.DEMO_SITE ? "info" : store.demoMode ? "warn" : "ok" },
      { key: "stale_staff", level: stale.length ? "warn" : "ok", names: stale.map((s) => s.name) },
      { key: "proxy", level: env.isProduction && env.TRUST_PROXY === 0 ? "warn" : "ok" },
      { key: "admin_allowlist", level: settings.adminAllowlist.length ? "ok" : "info" },
    ];
    const count = (rows: { kind: string; _count: { _all: number } }[]) => Object.fromEntries(rows.map((x) => [x.kind, x._count._all]));
    return {
      checks,
      score: Math.round((checks.filter((c) => c.level === "ok").length / checks.filter((c) => c.level !== "info").length) * 100),
      day: count(dayCounts),
      week: count(weekCounts),
      activeBans,
      top: top.map((x) => ({ ip: x.ip, count: x._count._all })),
      settings,
      yourIp: plainIp(req.ctx.ip),
    };
  });

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/security/events",
      summary: "Security events: sign-ins, probes, floods, forged requests, bans",
      tags: T,
      access: "staff",
      permission: "audit.view",
      query: pageQuery.extend({ kind: z.string().max(40).optional(), ip: z.string().max(64).optional() }),
    },
    async ({ query }) => {
      const where = { ...(query.kind ? { kind: query.kind } : {}), ...(query.ip ? { ip: query.ip } : {}) };
      const [rows, total] = await Promise.all([
        db.securityEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.securityEvent.count({ where }),
      ]);
      return paginate(rows, total, query.page, query.pageSize);
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/security/bans", summary: "Addresses shut out, now and lately", tags: T, access: "staff", permission: "audit.view" }, async () => {
    const now = svc.now();
    const rows = await db.ipBan.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return rows.map((b) => ({ ...b, active: !b.expiresAt || b.expiresAt > now }));
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/security/bans",
      summary: "Shut an address or a range out of the store",
      tags: T,
      access: "staff",
      permission: "staff.manage",
      body: z.object({ ip: z.string().trim().min(3).max(64), reason: z.string().trim().max(200).default(""), minutes: z.number().int().min(5).max(60 * 24 * 365).nullable().default(null) }),
      status: 201,
    },
    async ({ req, body }) => {
      const rule = parseRule(body.ip);
      if (!rule) throw badRequest("bad_address", "Write an address such as 203.0.113.7 or a range such as 203.0.113.0/24");
      if (isInternal(rule.ip)) throw badRequest("internal_address", "This is an address of the store's own network: shutting it out could close the store to everybody");
      if (ipMatches(plainIp(req.ctx.ip), body.ip)) throw badRequest("own_address", "That is your own address: you would shut yourself out");
      const ban = await db.ipBan.create({
        data: { ip: body.ip, reason: body.reason || "manual", auto: false, expiresAt: body.minutes ? new Date(svc.now().getTime() + body.minutes * 60_000) : null, createdById: req.ctx.staff!.id },
      });
      await shield.reload();
      await audit(svc, req, { action: "security.ban", entity: "IpBan", entityId: ban.id, after: { ip: body.ip, minutes: body.minutes } });
      return ban;
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/admin/security/bans/:id", summary: "Let an address in again", tags: T, access: "staff", permission: "staff.manage", params: idParams }, async ({ req, params }) => {
    const ban = await db.ipBan.findUnique({ where: { id: params.id } });
    if (!ban) throw notFound();
    await db.ipBan.delete({ where: { id: ban.id } });
    await svc.limiter.reset(`strike:${plainIp(ban.ip)}`);
    await shield.reload();
    await audit(svc, req, { action: "security.unban", entity: "IpBan", entityId: ban.id, after: { ip: ban.ip } });
    return ok;
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/security/sign-out-all",
      summary: "Sign every other staff member out (and, if asked, every customer)",
      tags: T,
      access: "staff",
      permission: "staff.manage",
      sensitive: true,
      body: z.object({ customers: z.boolean().default(false) }),
    },
    async ({ req, body }) => {
      const now = svc.now();
      const staff = await db.session.updateMany({ where: { kind: "STAFF", revokedAt: null, NOT: { id: req.ctx.staffSessionId } }, data: { revokedAt: now } });
      const customers = body.customers ? await db.session.updateMany({ where: { kind: "CUSTOMER", revokedAt: null }, data: { revokedAt: now } }) : { count: 0 };
      await audit(svc, req, { action: "security.signout", entity: "Session", after: { staff: staff.count, customers: customers.count } });
      return { staff: staff.count, customers: customers.count };
    },
  );

  return r;
}
