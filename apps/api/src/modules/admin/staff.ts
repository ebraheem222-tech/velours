import type { Request } from "express";
import { Router } from "express";
import { z } from "zod";
import { emailSchema, isPermission, nameSchema, PERMISSIONS, passwordSchema, staffLoginSchema } from "@velours/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { decrypt, encrypt, hashPassword, verifyPassword } from "../../lib/crypto";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { createSession, endSession } from "../../lib/sessions";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp";
import { checkLogin } from "../account/routes";
import { getSetting } from "../../lib/settings";
import { shieldOf } from "../../lib/shield";
import { queueMessage } from "../notifications/outbox";

export function staffView(req: Request) {
  const s = req.ctx.staff;
  if (!s) return null;
  return {
    id: s.id,
    email: s.email,
    name: s.name,
    locale: s.locale,
    role: { key: s.roleKey, name: s.roleName },
    permissions: [...s.permissions],
    totpEnabled: s.totpEnabled,
    elevatedUntil: req.ctx.staffElevatedUntil ?? null,
  };
}

const permissionList = z.array(z.string().refine(isPermission, "Unknown permission")).max(60);

export function staffRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: staff"];

  // ── Signing in ──

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/login", summary: "Staff sign-in (password, then the 6-digit code when two-step is on)", tags: T, limit: "login", body: staffLoginSchema }, async ({ req, res, body }) => {
    const shield = shieldOf(svc);
    const user = await checkLogin(svc, body.email, body.password, "STAFF").catch(async (err: unknown) => {
      await shield.strike(req, "login_failed", { email: body.email, detail: "admin" });
      throw err;
    });
    if (user.totpEnabledAt && user.totpSecret) {
      if (!body.code) throw new HttpError(401, "code_required", "Enter the 6-digit code from your authenticator app");
      if (!verifyTotp(decrypt(svc.env.appSecret, user.totpSecret), body.code, svc.now().getTime())) {
        await db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } } });
        await shield.strike(req, "code_failed", { email: user.email });
        throw new HttpError(401, "code_invalid", "That code is not right");
      }
    }
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: svc.now() } });
    // A device this person has not signed in from before: written down, and the owner is told.
    const agent = String(req.headers["user-agent"] ?? "").slice(0, 300);
    const known = await db.session.count({ where: { userId: user.id, kind: "STAFF", OR: [{ ip: req.ctx.ip }, { userAgent: agent }] } });
    const earlier = await db.session.count({ where: { userId: user.id, kind: "STAFF" } });
    if (req.ctx.staffSessionId) await endSession(svc, req, res, "STAFF");
    await createSession(svc, req, res, user.id, "STAFF");
    await audit(svc, req, { action: "staff.login", entity: "User", entityId: user.id, actorId: user.id });
    await shield.note(req, "login_ok", { userId: user.id, email: user.email });
    if (earlier > 0 && known === 0) {
      await shield.note(req, "new_device", { userId: user.id, email: user.email, detail: agent.slice(0, 200) });
      const [security, notifications] = await Promise.all([getSetting(db, "security"), getSetting(db, "notifications")]);
      if (security.alertNewDevice && notifications.ownerEmail) {
        await queueMessage(db, {
          channel: "EMAIL",
          to: notifications.ownerEmail,
          template: "owner_message",
          locale: "en",
          payload: {
            subject: `New sign-in to the admin: ${user.name}`,
            body: `${user.name} <${user.email}> signed in to the Velours admin from a device not seen before.\n\nAddress: ${req.ctx.ip}\nDevice: ${agent || "unknown"}\nTime: ${svc.now().toISOString()}\n\nIf this was not them, sign the device out on the security page and change their password.`,
          },
        });
        void svc.jobs.enqueue("outbox:flush");
      }
    }
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/logout", summary: "Staff sign-out", tags: T }, async ({ req, res }) => {
    await endSession(svc, req, res, "STAFF");
    return ok;
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/auth/me", summary: "The signed-in staff member", tags: T }, async ({ req }) => ({
    staff: staffView(req),
    // The owner requires two-step sign-in and this person has not set it up: the admin asks for it first.
    twoStepRequired: Boolean(req.ctx.staff && !req.ctx.staff.totpEnabled && (await getSetting(db, "security")).requireStaffTwoStep),
  }));

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/auth/confirm", summary: "Confirm the password before a sensitive action (valid 10 minutes)", tags: T, access: "staff", limit: "login", body: z.object({ password: z.string().min(1).max(200) }) },
    async ({ req, body }) => {
      const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
      if (!(await verifyPassword(body.password, u.passwordHash))) throw badRequest("wrong_password", "That password is not right");
      const until = new Date(svc.now().getTime() + 10 * 60_000);
      await db.session.update({ where: { id: req.ctx.staffSessionId! }, data: { elevatedUntil: until } });
      return { elevatedUntil: until };
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/auth/password", summary: "Change own password", tags: T, access: "staff", limit: "login", body: z.object({ current: z.string().min(1).max(200), password: passwordSchema }) },
    async ({ req, body }) => {
      const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
      if (!(await verifyPassword(body.current, u.passwordHash))) throw badRequest("wrong_password", "Your current password is not right");
      await db.$transaction([
        db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(body.password), passwordChangedAt: svc.now() } }),
        db.session.updateMany({ where: { userId: u.id, revokedAt: null, NOT: { id: req.ctx.staffSessionId } }, data: { revokedAt: svc.now() } }),
      ]);
      await audit(svc, req, { action: "staff.password", entity: "User", entityId: u.id });
      return ok;
    },
  );

  // Two-step sign-in with an authenticator app (TOTP).
  route(r, svc, { method: "post", path: "/api/v1/admin/auth/totp/setup", summary: "Start two-step setup: returns the secret to scan", tags: T, access: "staff", sensitive: true }, async ({ req }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
    if (u.totpEnabledAt) throw conflict("already_enabled", "Two-step sign-in is already on");
    const secret = newTotpSecret();
    await db.user.update({ where: { id: u.id }, data: { totpSecret: encrypt(svc.env.appSecret, secret) } });
    return { secret, url: otpauthUrl(secret, u.email, "Velours admin") };
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/auth/totp/enable", summary: "Finish two-step setup with a code", tags: T, access: "staff", limit: "login", body: z.object({ code: z.string().regex(/^\d{6}$/) }) },
    async ({ req, body }) => {
      const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
      if (!u.totpSecret || u.totpEnabledAt) throw conflict("no_setup", "Start the setup first");
      if (!verifyTotp(decrypt(svc.env.appSecret, u.totpSecret), body.code, svc.now().getTime())) throw badRequest("code_invalid", "That code is not right");
      await db.user.update({ where: { id: u.id }, data: { totpEnabledAt: svc.now() } });
      await audit(svc, req, { action: "staff.totp.enable", entity: "User", entityId: u.id });
      return ok;
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/auth/totp/disable", summary: "Turn off two-step sign-in", tags: T, access: "staff", sensitive: true, limit: "login", body: z.object({ code: z.string().regex(/^\d{6}$/) }) },
    async ({ req, body }) => {
      const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
      if (!u.totpSecret || !u.totpEnabledAt) return ok;
      if (!verifyTotp(decrypt(svc.env.appSecret, u.totpSecret), body.code, svc.now().getTime())) throw badRequest("code_invalid", "That code is not right");
      await db.user.update({ where: { id: u.id }, data: { totpEnabledAt: null, totpSecret: null } });
      await audit(svc, req, { action: "staff.totp.disable", entity: "User", entityId: u.id });
      return ok;
    },
  );

  // ── Sessions ──

  const sessionView = (s: { id: string; createdAt: Date; lastSeenAt: Date; ip: string | null; userAgent: string | null; user?: { name: string; email: string } }, current?: string) => ({
    id: s.id,
    createdAt: s.createdAt,
    lastSeenAt: s.lastSeenAt,
    ip: s.ip,
    userAgent: s.userAgent,
    user: s.user,
    current: s.id === current,
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/sessions", summary: "Signed-in staff devices", tags: T, access: "staff", permission: "audit.view" }, async ({ req }) => {
    const rows = await db.session.findMany({
      where: { kind: "STAFF", revokedAt: null, expiresAt: { gt: svc.now() } },
      orderBy: { lastSeenAt: "desc" },
      include: { user: { select: { name: true, email: true } } },
      take: 200,
    });
    return rows.map((s) => sessionView(s, req.ctx.staffSessionId));
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/auth/sessions", summary: "My signed-in devices", tags: T, access: "staff" }, async ({ req }) => {
    const rows = await db.session.findMany({ where: { userId: req.ctx.staff!.id, revokedAt: null, expiresAt: { gt: svc.now() } }, orderBy: { lastSeenAt: "desc" } });
    return rows.map((s) => sessionView(s, req.ctx.staffSessionId));
  });

  route(r, svc, { method: "delete", path: "/api/v1/admin/sessions/:id", summary: "Sign a device out", tags: T, access: "staff", params: idParams }, async ({ req, params }) => {
    const s = await db.session.findUnique({ where: { id: params.id } });
    if (!s || s.kind !== "STAFF") throw notFound();
    const own = s.userId === req.ctx.staff!.id;
    if (!own && !req.ctx.staff!.permissions.has("staff.manage")) throw new HttpError(403, "forbidden", "You can only sign out your own devices");
    await db.session.update({ where: { id: s.id }, data: { revokedAt: svc.now() } });
    await audit(svc, req, { action: "session.revoke", entity: "Session", entityId: s.id });
    return ok;
  });

  // ── Staff members ──

  route(r, svc, { method: "get", path: "/api/v1/admin/staff", summary: "Staff members", tags: T, access: "staff", permission: "staff.manage" }, async () => {
    const rows = await db.user.findMany({ where: { kind: "STAFF" }, include: { role: true }, orderBy: { createdAt: "asc" } });
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      isActive: u.isActive,
      role: u.role ? { id: u.role.id, key: u.role.key, name: u.role.name } : null,
      totpEnabled: Boolean(u.totpEnabledAt),
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    }));
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/staff/assignable", summary: "Staff who can be given production tasks", tags: T, access: "staff", permission: "production.view" }, async () =>
    db.user.findMany({ where: { kind: "STAFF", isActive: true }, select: { id: true, name: true, role: { select: { name: true } } }, orderBy: { name: "asc" } }),
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/staff",
      summary: "Add a staff member with a temporary password",
      tags: T,
      access: "staff",
      permission: "staff.manage",
      sensitive: true,
      body: z.object({ name: nameSchema, email: emailSchema, roleId: z.string().max(64), password: passwordSchema }),
      status: 201,
    },
    async ({ req, body }) => {
      const role = await db.role.findUnique({ where: { id: body.roleId } });
      if (!role) throw badRequest("role_invalid", "Choose a role");
      if (await db.user.findUnique({ where: { email: body.email } })) throw conflict("email_taken", "This email is already used by an account");
      const u = await db.user.create({
        data: { kind: "STAFF", name: body.name, email: body.email, roleId: role.id, passwordHash: await hashPassword(body.password), passwordChangedAt: svc.now() },
      });
      await audit(svc, req, { action: "staff.create", entity: "User", entityId: u.id, summary: u.email, after: { email: u.email, role: { key: role.key, name: role.name } } });
      return { id: u.id };
    },
  );

  async function ownersLeft(exceptUserId: string) {
    return db.user.count({ where: { kind: "STAFF", isActive: true, role: { key: "owner" }, NOT: { id: exceptUserId } } });
  }

  route(
    r,
    svc,
    {
      method: "patch",
      path: "/api/v1/admin/staff/:id",
      summary: "Change a staff member's name, role or access",
      tags: T,
      access: "staff",
      permission: "staff.manage",
      sensitive: true,
      params: idParams,
      body: z.object({ name: nameSchema.optional(), roleId: z.string().max(64).optional(), isActive: z.boolean().optional() }),
    },
    async ({ req, params, body }) => {
      const u = await db.user.findFirst({ where: { id: params.id, kind: "STAFF" }, include: { role: true } });
      if (!u) throw notFound();
      if (u.id === req.ctx.staff!.id && (body.isActive === false || (body.roleId && body.roleId !== u.roleId))) {
        throw badRequest("self_change", "Ask another owner to change your own role or access");
      }
      const role = body.roleId ? await db.role.findUnique({ where: { id: body.roleId } }) : null;
      if (body.roleId && !role) throw badRequest("role_invalid", "Choose a role");
      const losingOwner = u.role?.key === "owner" && ((role && role.key !== "owner") || body.isActive === false);
      if (losingOwner && (await ownersLeft(u.id)) === 0) throw badRequest("last_owner", "The store needs at least one active owner");
      await db.user.update({
        where: { id: u.id },
        data: { ...(body.name ? { name: body.name } : {}), ...(role ? { roleId: role.id } : {}), ...(body.isActive !== undefined ? { isActive: body.isActive } : {}) },
      });
      if (body.isActive === false || role) {
        await db.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: svc.now() } });
      }
      await audit(svc, req, { action: "staff.update", entity: "User", entityId: u.id, before: { roleId: u.roleId, isActive: u.isActive, name: u.name }, after: body });
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/staff/:id/reset",
      summary: "Set a new temporary password (and optionally clear two-step) for a staff member",
      tags: T,
      access: "staff",
      permission: "staff.manage",
      sensitive: true,
      params: idParams,
      body: z.object({ password: passwordSchema, clearTwoStep: z.boolean().default(false) }),
    },
    async ({ req, params, body }) => {
      const u = await db.user.findFirst({ where: { id: params.id, kind: "STAFF" } });
      if (!u) throw notFound();
      await db.$transaction([
        db.user.update({
          where: { id: u.id },
          data: {
            passwordHash: await hashPassword(body.password),
            passwordChangedAt: svc.now(),
            failedLogins: 0,
            lockedUntil: null,
            ...(body.clearTwoStep ? { totpSecret: null, totpEnabledAt: null } : {}),
          },
        }),
        db.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: svc.now() } }),
      ]);
      await audit(svc, req, { action: "staff.reset", entity: "User", entityId: u.id, summary: body.clearTwoStep ? "password and two-step" : "password", after: { clearTwoStep: body.clearTwoStep } });
      return ok;
    },
  );

  // ── Roles ──

  route(r, svc, { method: "get", path: "/api/v1/admin/roles", summary: "Roles and their permissions", tags: T, access: "staff", permission: "staff.manage" }, async () => {
    const roles = await db.role.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { users: true } } } });
    return { roles: roles.map((r) => ({ ...r, users: r._count.users, _count: undefined })), permissions: PERMISSIONS };
  });

  const roleBody = z.object({
    name: z.string().trim().min(2).max(60),
    description: z.string().trim().max(200).optional().default(""),
    permissions: permissionList,
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/roles", summary: "Create a role", tags: T, access: "staff", permission: "staff.manage", sensitive: true, body: roleBody, status: 201 }, async ({ req, body }) => {
    const key = body.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `role-${Date.now().toString(36)}`;
    const role = await db.role.create({ data: { key: `${key}-${Date.now().toString(36).slice(-4)}`, name: body.name, description: body.description, permissions: body.permissions } });
    await audit(svc, req, { action: "role.create", entity: "Role", entityId: role.id, after: role });
    return role;
  });

  route(
    r,
    svc,
    { method: "put", path: "/api/v1/admin/roles/:id", summary: "Edit a role", tags: T, access: "staff", permission: "staff.manage", sensitive: true, params: idParams, body: roleBody },
    async ({ req, params, body }) => {
      const role = await db.role.findUnique({ where: { id: params.id } });
      if (!role) throw notFound();
      if (role.key === "owner") throw badRequest("owner_role", "The owner role always has every permission");
      const updated = await db.role.update({ where: { id: role.id }, data: { name: body.name, description: body.description, permissions: body.permissions } });
      await audit(svc, req, { action: "role.update", entity: "Role", entityId: role.id, before: role, after: updated });
      return updated;
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/admin/roles/:id", summary: "Delete an unused role", tags: T, access: "staff", permission: "staff.manage", sensitive: true, params: idParams }, async ({ req, params }) => {
    const role = await db.role.findUnique({ where: { id: params.id }, include: { _count: { select: { users: true } } } });
    if (!role) throw notFound();
    if (role.isSystem) throw badRequest("system_role", "Built-in roles can be edited but not deleted");
    if (role._count.users > 0) throw badRequest("role_in_use", "Move the staff in this role to another role first");
    await db.role.delete({ where: { id: role.id } });
    await audit(svc, req, { action: "role.delete", entity: "Role", entityId: role.id, before: role });
    return ok;
  });

  // ── Audit log ──

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/audit",
      summary: "Who changed what",
      tags: T,
      access: "staff",
      permission: "audit.view",
      query: pageQuery.extend({ entity: z.string().max(40).optional(), entityId: z.string().max(64).optional(), actorId: z.string().max(64).optional(), action: z.string().max(60).optional() }),
    },
    async ({ query }) => {
      const where = {
        ...(query.entity ? { entity: query.entity } : {}),
        ...(query.entityId ? { entityId: query.entityId } : {}),
        ...(query.actorId ? { actorId: query.actorId } : {}),
        ...(query.action ? { action: { startsWith: query.action } } : {}),
      };
      const [rows, total] = await Promise.all([
        db.auditLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: { actor: { select: { name: true, email: true } } },
        }),
        db.auditLog.count({ where }),
      ]);
      return paginate(rows, total, query.page, query.pageSize);
    },
  );

  return r;
}
