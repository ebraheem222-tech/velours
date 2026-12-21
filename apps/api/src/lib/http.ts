import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import type { Permission } from "@velours/shared";
import type { Request, Response, Router } from "express";
import { z, type ZodType } from "zod";
import type { Services } from "./context";
import { forbidden, HttpError, unauthorized } from "./errors";
import { LIMITS, type LimitName } from "./rate-limit";
import { shieldOf } from "./shield";

/**
 * One place to declare an endpoint: method, path, who may call it, rate limit, and the Zod schemas
 * for its input. The same declaration validates requests at runtime and becomes the OpenAPI
 * document served at /api/v1/openapi.json.
 */
export const registry = new OpenAPIRegistry();
const documented = new Set<string>();

type Method = "get" | "post" | "put" | "patch" | "delete";
export type Access = "public" | "customer" | "staff";

export interface RouteSpec<B extends ZodType | undefined, Q extends ZodType | undefined, P extends ZodType | undefined> {
  method: Method;
  path: string;
  summary: string;
  tags: string[];
  access?: Access;
  /** One permission, or a list where any one is enough. */
  permission?: Permission | readonly Permission[];
  /** Staff must have confirmed their password in the last 10 minutes. */
  sensitive?: boolean;
  limit?: LimitName;
  body?: B;
  query?: Q;
  params?: P;
  status?: number;
  /** Skip the CSRF header check (signed webhooks only). */
  webhook?: boolean;
}

type Infer<T> = T extends ZodType ? z.infer<T> : undefined;

export interface HandlerArgs<B, Q, P> {
  req: Request;
  res: Response;
  body: B;
  query: Q;
  params: P;
  svc: Services;
}

export const ok = { ok: true } as const;

function clientKey(req: Request): string {
  return req.ctx.staff?.id ?? req.ctx.customer?.id ?? req.ctx.ip;
}

export function route<
  B extends ZodType | undefined = undefined,
  Q extends ZodType | undefined = undefined,
  P extends ZodType | undefined = undefined,
>(
  router: Router,
  svc: Services,
  spec: RouteSpec<B, Q, P>,
  handler: (args: HandlerArgs<Infer<B>, Infer<Q>, Infer<P>>) => Promise<unknown> | unknown,
) {
  const access = spec.access ?? "public";
  const key = `${spec.method} ${spec.path}`;
  if (!documented.has(key)) {
    documented.add(key);
    registry.registerPath({
      method: spec.method,
      path: spec.path.replace(/:(\w+)/g, "{$1}"),
      summary: spec.summary,
      ...(spec.permission || spec.sensitive
        ? {
            description: [
              spec.permission ? `Staff permission: ${typeof spec.permission === "string" ? spec.permission : spec.permission.join(" or ")}.` : "",
              spec.sensitive ? "Needs a password confirmation in the last 10 minutes (POST /api/v1/admin/auth/confirm)." : "",
            ]
              .filter(Boolean)
              .join(" "),
          }
        : {}),
      tags: spec.tags,
      security: access === "public" ? [] : [{ [access === "staff" ? "staffSession" : "customerSession"]: [] }],
      request: {
        ...(spec.body ? { body: { content: { "application/json": { schema: spec.body } } } } : {}),
        ...(spec.query ? { query: spec.query as never } : {}),
        ...(spec.params ? { params: spec.params as never } : {}),
      },
      responses: {
        [spec.status ?? 200]: { description: "Success" },
        400: { description: "Invalid input" },
        ...(access !== "public" ? { 401: { description: "Not signed in" }, 403: { description: "Not allowed" } } : {}),
        ...(spec.limit ? { 429: { description: "Too many requests" } } : {}),
      },
    });
  }

  router[spec.method](spec.path, async (req, res) => {
    if (access === "customer" && !req.ctx.customer) throw unauthorized();
    if (access === "staff") {
      const staff = req.ctx.staff;
      if (!staff) throw unauthorized("staff_unauthorized", "Sign in to the admin to continue");
      if (spec.permission) {
        const need = typeof spec.permission === "string" ? [spec.permission] : spec.permission;
        if (!need.some((p) => staff.permissions.has(p))) throw forbidden();
      }
      if (spec.sensitive) {
        const until = req.ctx.staffElevatedUntil;
        if (!until || until.getTime() < svc.now().getTime()) {
          throw new HttpError(403, "confirm_password", "Confirm your password to continue");
        }
      }
    }
    const limitName = spec.limit ?? (access === "staff" ? "staff" : "general");
    const limit = LIMITS[limitName];
    const room = svc.env.VISITORS_SHARE_ADDRESS && limitName === "general" ? 20 : 1;
    const hit = await svc.limiter.hit(`${limitName}:${clientKey(req)}`, limit.limit * room, limit.window);
    if (!hit.ok) {
      // Somebody who keeps hitting the limit is flooding the store.
      void shieldOf(svc).strike(req, "flood", { detail: limitName });
      res.setHeader("Retry-After", String(hit.retryAfterSeconds));
      throw new HttpError(429, "rate_limited", "Too many requests. Try again in a moment.");
    }
    const body = spec.body ? spec.body.parse(req.body ?? {}) : undefined;
    const query = spec.query ? spec.query.parse(req.query) : undefined;
    const params = spec.params ? spec.params.parse(req.params) : undefined;
    const result = await handler({
      req,
      res,
      body: body as Infer<B>,
      query: query as Infer<Q>,
      params: params as Infer<P>,
      svc,
    });
    if (res.headersSent) return;
    if (result === undefined) {
      res.status(spec.status ?? 204).end();
      return;
    }
    res.status(spec.status ?? 200).json(result);
  });
}

/**
 * Adds a route that is not declared with route() (file uploads and downloads, which do not take
 * JSON) to the OpenAPI document, so the reference stays complete.
 */
export function describeRoute(spec: {
  method: "get" | "post";
  path: string;
  summary: string;
  tags: string[];
  access: "public" | "customer" | "staff";
  description?: string;
  /** Multipart form fields; "file" is the uploaded file. */
  upload?: string[];
  /** The type of a successful answer when it is not JSON. */
  produces?: string;
  status?: number;
}) {
  const key = `${spec.method} ${spec.path}`;
  if (documented.has(key)) return;
  documented.add(key);
  registry.registerPath({
    method: spec.method,
    path: spec.path.replace(/:(\w+)/g, "{$1}"),
    summary: spec.summary,
    ...(spec.description ? { description: spec.description } : {}),
    tags: spec.tags,
    security: spec.access === "public" ? [] : [{ [spec.access === "staff" ? "staffSession" : "customerSession"]: [] }],
    request: spec.upload
      ? {
          body: {
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: Object.fromEntries(spec.upload.map((f) => [f, f === "file" ? { type: "string", format: "binary" } : { type: "string" }])),
                },
              },
            },
          },
        }
      : {},
    responses: {
      [spec.status ?? 200]: { description: "Success", ...(spec.produces ? { content: { [spec.produces]: { schema: { type: "string", format: "binary" } } } } : {}) },
      ...(spec.upload ? { 400: { description: "No file, a file type that is not accepted, or a file that cannot be read" } } : {}),
      ...(spec.access !== "public" ? { 401: { description: "Not signed in" }, 403: { description: "Not allowed" } } : {}),
      429: { description: "Too many requests" },
    },
  });
}

export function openApiDocument(serverUrl: string) {
  registry.registerComponent("securitySchemes", "customerSession", {
    type: "apiKey",
    in: "cookie",
    name: "vl_sid",
  });
  registry.registerComponent("securitySchemes", "staffSession", {
    type: "apiKey",
    in: "cookie",
    name: "vl_staff",
  });
  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Velours API",
      version: "1.0.0",
      description:
        "REST API of the Velours patisserie store. Unsafe requests from browsers must send the header " +
        "`X-Velours: 1` and come from the store's own origin. Amounts are integers in minor units (agorot).",
    },
    servers: [{ url: serverUrl }],
  });
}

// Common parameter schemas.
export const idParams = z.object({ id: z.string().min(1).max(64) });
export const slugParams = z.object({ slug: z.string().min(1).max(120) });
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

export function paginate<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}
