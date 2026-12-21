import type { NextFunction, Request, Response } from "express";
import { ipMatches, isInternal, parseRule, plainIp, PROBE_PATH } from "@velours/shared/ip";
import type { Services } from "./context";
import { getSetting } from "./settings";

/*
 * The store's shield against attacks. Every address collects points for what attackers do (wrong
 * passwords, looking for well-known weak spots, flooding, forged requests, filling a form's hidden
 * field); an address with too many points within ten minutes is shut out of the whole store for a
 * while. Staff see it all on the security page and can shut out or let in any address themselves.
 *
 * Addresses of this computer and of private networks are never shut out by the shield: behind a
 * misconfigured proxy every visitor would seem to come from one of them, and shutting it out would
 * close the store to everybody.
 */

export { ipMatches, isInternal, parseRule, plainIp };

/** What earns an address points, and how many. */
export const STRIKES = {
  login_failed: 1,
  code_failed: 1,
  flood: 1,
  forged: 2,
  attack_pattern: 3,
  probe: 4,
  honeypot: 4,
} as const;
export type StrikeKind = keyof typeof STRIKES;
export type EventKind = StrikeKind | "banned" | "blocked" | "login_ok" | "new_device" | "two_step_required" | "admin_ip";

/** Pieces of well-known attacks in an address: climbing out of folders, database tricks, script tags. */
const ATTACK = /(\.\.\/|\.\.%2f|%2e%2e|%00|<script|%3cscript|union(\s|%20|\+)+select|('|%27)(\s|%20|\+)*or(\s|%20|\+)+1=1|sleep\(\d|benchmark\(|information_schema|\/proc\/self|\$\{jndi:)/i;

export function looksLikeProbe(path: string) {
  return PROBE_PATH.test(path);
}
export function looksLikeAttack(url: string) {
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // A broken escape is itself suspicious, but the raw form is checked too.
  }
  return ATTACK.test(url) || ATTACK.test(decoded);
}

interface Ban {
  id: string;
  ip: string;
  expiresAt: Date | null;
}

export interface Shield {
  /** The ban that keeps this address out, if any. */
  bannedFor(ip: string): Ban | null;
  /** Adds points to an address for something attackers do, and writes it down. */
  strike(req: Request, kind: StrikeKind, detail?: { email?: string | null; detail?: string | null }): Promise<void>;
  /** Writes down something worth a look, without points. */
  note(req: Request, kind: EventKind, detail?: { userId?: string | null; email?: string | null; detail?: string | null }): Promise<void>;
  /** Reads the bans again (after staff change them). */
  reload(): Promise<void>;
  stop(): void;
}

const shields = new WeakMap<Services, Shield>();

export function shieldOf(svc: Services): Shield {
  let s = shields.get(svc);
  if (!s) {
    s = createShield(svc);
    shields.set(svc, s);
  }
  return s;
}

function createShield(svc: Services): Shield {
  let bans: Ban[] = [];
  let loaded = 0;
  const hits = new Map<string, number>();

  const reload = async () => {
    const now = svc.now();
    // Requests refused since the last look are counted on their ban.
    const counted = [...hits.entries()];
    hits.clear();
    for (const [id, n] of counted) await svc.db.ipBan.updateMany({ where: { id }, data: { hits: { increment: n } } }).catch(() => undefined);
    bans = await svc.db.ipBan.findMany({ where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true, ip: true, expiresAt: true } });
    loaded = Date.now();
  };
  const timer = setInterval(() => void reload().catch(() => undefined), 20_000);
  timer.unref?.();
  void reload().catch(() => undefined);

  const write = async (req: Request, kind: EventKind, d: { userId?: string | null; email?: string | null; detail?: string | null } = {}) => {
    const ip = plainIp(req.ctx?.ip ?? req.ip ?? "");
    // At most 30 notes of one kind from one address in ten minutes: a flood fills no database.
    const quota = await svc.limiter.hit(`note:${kind}:${ip}`, 30, 600);
    if (!quota.ok) return;
    await svc.db.securityEvent
      .create({ data: { kind, ip: ip || null, userId: d.userId ?? null, email: d.email?.slice(0, 200) ?? null, path: req.originalUrl?.slice(0, 300) ?? null, detail: d.detail?.slice(0, 300) ?? null } })
      .catch(() => undefined);
  };

  return {
    bannedFor(ip) {
      if (Date.now() - loaded > 60_000) void reload().catch(() => undefined);
      const now = svc.now();
      const ban = bans.find((b) => (!b.expiresAt || b.expiresAt > now) && ipMatches(ip, b.ip)) ?? null;
      if (ban) hits.set(ban.id, (hits.get(ban.id) ?? 0) + 1);
      return ban;
    },
    async strike(req, kind, d = {}) {
      const ip = plainIp(req.ctx?.ip ?? req.ip ?? "");
      await write(req, kind, d);
      if (!ip || isInternal(ip)) return;
      const settings = await getSetting(svc.db, "security");
      // Where visitors share an address, shutting it out would shut out everybody.
      if (!settings.autoBan || svc.env.VISITORS_SHARE_ADDRESS) return;
      // Heavier deeds count several points.
      let points = await svc.limiter.hit(`strike:${ip}`, settings.banThreshold, 600);
      for (let i = 1; i < STRIKES[kind]; i++) points = await svc.limiter.hit(`strike:${ip}`, settings.banThreshold, 600);
      if (points.ok || bans.some((b) => b.ip === ip)) return;
      const expiresAt = new Date(svc.now().getTime() + settings.banMinutes * 60_000);
      await svc.db.ipBan.create({ data: { ip, reason: kind, auto: true, expiresAt } });
      await svc.limiter.reset(`strike:${ip}`);
      await write(req, "banned", { detail: `${kind}, ${settings.banMinutes} min` });
      await reload();
    },
    note: write,
    reload,
    stop: () => clearInterval(timer),
  };
}

/**
 * First thing for every request: shut-out addresses get a short refusal, robots looking for weak
 * spots and requests carrying pieces of known attacks earn points, and the admin answers only the
 * addresses the owner allowed (when the owner has made such a list).
 */
export function shieldMiddleware(svc: Services) {
  const shield = shieldOf(svc);
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ip = plainIp(req.ctx.ip);
      if (shield.bannedFor(ip)) {
        res.setHeader("Cache-Control", "no-store");
        res.status(403).json({ error: { code: "blocked", message: "Access from your address is paused. Try again later." } });
        return;
      }
      if (looksLikeAttack(req.originalUrl)) void shield.strike(req, "attack_pattern");
      if (req.path.startsWith("/api/v1/admin/") && !isInternal(ip)) {
        const settings = await getSetting(svc.db, "security");
        if (settings.adminAllowlist.length && !settings.adminAllowlist.some((rule) => ipMatches(ip, rule))) {
          void shield.note(req, "admin_ip");
          res.status(403).json({ error: { code: "admin_ip", message: "The admin cannot be reached from this address." } });
          return;
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
