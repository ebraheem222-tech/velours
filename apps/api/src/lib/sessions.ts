import type { Request, Response } from "express";
import { isLocale, isPermission, type Permission } from "@velours/shared";
import { UserKind } from "../generated/prisma/enums";
import type { Services } from "./context";
import { clearCookie, cookieOptions, COOKIES, readCookies } from "./cookies";
import { randomToken, sha256 } from "./crypto";

export const CUSTOMER_SESSION_DAYS = 30;
export const STAFF_SESSION_HOURS = 12;
export const STAFF_IDLE_MINUTES = 120;

export async function createSession(
  svc: Services,
  req: Request,
  res: Response,
  userId: string,
  kind: UserKind,
): Promise<string> {
  const token = randomToken(32);
  const now = svc.now();
  const lifetime = kind === "STAFF" ? STAFF_SESSION_HOURS * 3600_000 : CUSTOMER_SESSION_DAYS * 86_400_000;
  const session = await svc.db.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      kind,
      expiresAt: new Date(now.getTime() + lifetime),
      ip: req.ctx.ip,
      userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300),
      // A staff member who just typed their password counts as confirmed for sensitive actions.
      elevatedUntil: kind === "STAFF" ? new Date(now.getTime() + 10 * 60_000) : null,
    },
  });
  res.cookie(
    kind === "STAFF" ? COOKIES.staff : COOKIES.customer,
    token,
    cookieOptions(svc.env, lifetime, kind === "STAFF" ? "strict" : "lax"),
  );
  return session.id;
}

export async function endSession(svc: Services, req: Request, res: Response, kind: UserKind) {
  const id = kind === "STAFF" ? req.ctx.staffSessionId : req.ctx.customerSessionId;
  if (id) await svc.db.session.update({ where: { id }, data: { revokedAt: svc.now() } }).catch(() => undefined);
  clearCookie(res, svc.env, kind === "STAFF" ? COOKIES.staff : COOKIES.customer);
}

/** Loads the customer and staff behind the request's cookies into req.ctx. */
export async function loadSessions(svc: Services, req: Request, res: Response) {
  const cookies = readCookies(req);
  req.ctx.guestToken = cookies[COOKIES.guest] && /^[\w-]{20,80}$/.test(cookies[COOKIES.guest]!) ? cookies[COOKIES.guest] : undefined;
  const now = svc.now();

  const customerToken = cookies[COOKIES.customer];
  if (customerToken) {
    const s = await svc.db.session.findUnique({ where: { tokenHash: sha256(customerToken) }, include: { user: true } });
    if (s && s.kind === "CUSTOMER" && !s.revokedAt && s.expiresAt > now && s.user.isActive) {
      req.ctx.customer = { id: s.user.id, email: s.user.email, name: s.user.name, locale: s.user.locale };
      req.ctx.customerSessionId = s.id;
      if (isLocale(s.user.locale)) req.ctx.locale = s.user.locale;
      // Sliding expiry, written at most every 10 minutes.
      if (now.getTime() - s.lastSeenAt.getTime() > 10 * 60_000) {
        const lifetime = CUSTOMER_SESSION_DAYS * 86_400_000;
        await svc.db.session.update({
          where: { id: s.id },
          data: { lastSeenAt: now, expiresAt: new Date(now.getTime() + lifetime) },
        });
        res.cookie(COOKIES.customer, customerToken, cookieOptions(svc.env, lifetime));
      }
    } else {
      clearCookie(res, svc.env, COOKIES.customer);
    }
  }

  const staffToken = cookies[COOKIES.staff];
  if (staffToken) {
    const s = await svc.db.session.findUnique({
      where: { tokenHash: sha256(staffToken) },
      include: { user: { include: { role: true } } },
    });
    const idle = s ? now.getTime() - s.lastSeenAt.getTime() > STAFF_IDLE_MINUTES * 60_000 : true;
    if (s && s.kind === "STAFF" && !s.revokedAt && s.expiresAt > now && !idle && s.user.isActive && s.user.kind === "STAFF" && s.user.role) {
      const permissions = new Set<Permission>(s.user.role.permissions.filter(isPermission));
      req.ctx.staff = {
        id: s.user.id,
        email: s.user.email,
        name: s.user.name,
        locale: s.user.locale,
        roleKey: s.user.role.key,
        roleName: s.user.role.name,
        permissions,
        totpEnabled: Boolean(s.user.totpEnabledAt),
      };
      req.ctx.staffSessionId = s.id;
      req.ctx.staffElevatedUntil = s.elevatedUntil;
      if (now.getTime() - s.lastSeenAt.getTime() > 60_000) {
        await svc.db.session.update({ where: { id: s.id }, data: { lastSeenAt: now } });
      }
    } else {
      clearCookie(res, svc.env, COOKIES.staff);
    }
  }
}

/** The visitor's anonymous id, created on first use. */
export function ensureGuestToken(svc: Services, req: Request, res: Response): string {
  if (req.ctx.guestToken) return req.ctx.guestToken;
  const token = randomToken(24);
  req.ctx.guestToken = token;
  res.cookie(COOKIES.guest, token, cookieOptions(svc.env, 365 * 86_400_000));
  return token;
}
