import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@velours/shared";
import type { Services } from "./lib/context";
import { errorHandler, HttpError, notFoundHandler } from "./lib/errors";
import { openApiDocument } from "./lib/http";
import { isPrivateAddress } from "./lib/origin";
import { loadSessions } from "./lib/sessions";
import { getSetting } from "./lib/settings";
import { isInternal, plainIp, shieldMiddleware, shieldOf } from "./lib/shield";
import { accountRoutes } from "./modules/account/routes";
import { adminRoutes } from "./modules/admin/routes";
import { builderRoutes } from "./modules/builder/routes";
import { cartRoutes } from "./modules/cart/routes";
import { catalogRoutes } from "./modules/catalog/routes";
import { checkoutRoutes } from "./modules/checkout/routes";
import { formRoutes } from "./modules/forms/routes";
import { mediaRoutes } from "./modules/media/routes";
import { paymentRoutes } from "./modules/payments/routes";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const WEBHOOKS = "/api/v1/payments/webhooks/";

function pickLocale(req: Request): Locale {
  const h = req.headers["x-locale"];
  if (typeof h === "string" && isLocale(h)) return h;
  const accept = String(req.headers["accept-language"] ?? "").toLowerCase();
  for (const part of accept.split(",")) {
    const code = part.trim().slice(0, 2);
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}

export function createApp(svc: Services) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", svc.env.TRUST_PROXY);
  app.set("query parser", "simple");

  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], imgSrc: ["'self'", "data:"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
      strictTransportSecurity: svc.env.isProduction ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  // Request id, client address, language and a one-line access log.
  app.use((req, res, next) => {
    const given = req.headers["x-request-id"];
    const requestId = typeof given === "string" && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    req.ctx = { requestId, ip: req.ip ?? "0.0.0.0", locale: pickLocale(req) };
    res.setHeader("X-Request-Id", requestId);
    const started = process.hrtime.bigint();
    res.on("finish", () => {
      if (req.path === "/api/health") return;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const line = { requestId, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms) };
      if (res.statusCode >= 500) svc.logger.error(line, "request");
      else if (req.path.startsWith("/media/")) svc.logger.debug(line, "request");
      else svc.logger.info(line, "request");
    });
    next();
  });

  // Shut-out addresses go no further; probes and known attack patterns earn points.
  app.use(shieldMiddleware(svc));
  // Robots looking for weak spots that this store does not have (/.env, /wp-admin, *.php): the
  // storefront passes them here, so their address is noted and it earns points.
  app.all("/api/v1/shield/probe", async (req, res) => {
    await shieldOf(svc)
      .strike(req, "probe", { detail: String(req.query.path ?? "").slice(0, 200) })
      .catch(() => undefined);
    res.status(404).end();
  });
  // The storefront asks which addresses are shut out, to keep them off its pages too. Only from the
  // store's own servers: a request that came through a proxy carries the visitor's address.
  app.get("/api/v1/shield/blocked", async (req, res) => {
    if (req.headers["x-forwarded-for"] || !isInternal(plainIp(req.socket.remoteAddress ?? ""))) {
      res.status(404).end();
      return;
    }
    const rows = await svc.db.ipBan.findMany({ where: { OR: [{ expiresAt: null }, { expiresAt: { gt: svc.now() } }] }, select: { ip: true } });
    res.setHeader("Cache-Control", "no-store");
    res.json({ rules: rows.map((r) => r.ip) });
  });

  // Webhooks keep their exact bytes for signature checks.
  app.use(WEBHOOKS, express.raw({ type: "*/*", limit: "1mb" }), (req, _res, next) => {
    req.rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    req.body = {};
    next();
  });
  app.use(express.json({ limit: "256kb" }));

  // Forged-request protection: unsafe browser requests must carry a header only our own pages set
  // (a cross-site form cannot add it), and the Origin, when present, must be the store's own.
  const home = new URL(svc.env.PUBLIC_WEB_URL);
  const allowedOrigins = new Set([home.origin, new URL(svc.env.API_PUBLIC_URL).origin]);
  // A store that runs on this computer (its address is localhost) is also opened from a phone on the
  // same network, by the computer's private address. A store with a real address never allows this.
  const onThisComputer = !svc.env.isProduction && home.hostname === "localhost";
  // The admin is reached through the store (/admin), and on this computer also at its own port
  // (http://localhost:3060/admin): signing in there must work too.
  const adminPort = new URL(svc.env.ADMIN_INTERNAL_URL).port;
  const ownOrigin = (origin: string) =>
    allowedOrigins.has(origin) || (onThisComputer && (isPrivateAddress(origin, home.port) || (adminPort !== "" && isPrivateAddress(origin, adminPort))));
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (!UNSAFE.has(req.method) || !req.path.startsWith("/api/") || req.path.startsWith(WEBHOOKS)) return next();
    if (req.headers["x-velours"] !== "1") {
      void shieldOf(svc).strike(req, "forged", { detail: "missing header" });
      return next(new HttpError(403, "csrf", "Missing request header"));
    }
    const origin = req.headers.origin;
    if (origin && !ownOrigin(origin)) {
      void shieldOf(svc).strike(req, "forged", { detail: origin.slice(0, 100) });
      return next(new HttpError(403, "csrf", "Request from another site"));
    }
    next();
  });

  app.get("/api/health", async (_req, res) => {
    try {
      await svc.db.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: "up", jobs: svc.jobs.kind, storage: svc.storage.driver });
    } catch {
      res.status(503).json({ ok: false, db: "down" });
    }
  });

  app.use(mediaRoutes(svc));

  // Sessions are loaded for API calls only (media and health do not need them).
  app.use("/api", async (req, res, next) => {
    try {
      await loadSessions(svc, req, res);
      res.setHeader("Cache-Control", "no-store");
      next();
    } catch (err) {
      next(err);
    }
  });

  // When the owner requires two-step sign-in, staff without it may only set it up (and sign out).
  app.use("/api/v1/admin", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff || staff.totpEnabled || req.path.startsWith("/auth/")) return next();
      if (!(await getSetting(svc.db, "security")).requireStaffTwoStep) return next();
      void shieldOf(svc).note(req, "two_step_required", { userId: staff.id, email: staff.email });
      res.status(403).json({ error: { code: "two_step_required", message: "Turn on two-step sign-in to continue" } });
    } catch (err) {
      next(err);
    }
  });

  app.use(catalogRoutes(svc));
  app.use(builderRoutes(svc));
  app.use(cartRoutes(svc));
  app.use(checkoutRoutes(svc));
  app.use(accountRoutes(svc));
  app.use(formRoutes(svc));
  app.use(paymentRoutes(svc));
  app.use(adminRoutes(svc));

  const spec = openApiDocument(svc.env.API_PUBLIC_URL);
  app.get("/api/v1/openapi.json", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(spec);
  });

  app.use(notFoundHandler);
  app.use(errorHandler(svc.logger));
  return app;
}
