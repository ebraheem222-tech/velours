import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "./db";
import type { Logger } from "./logger";

/** An error the client may see. Anything else becomes a generic 500 without details. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? code);
  }
}

export const badRequest = (code: string, message?: string, details?: unknown) =>
  new HttpError(400, code, message, details);
export const unauthorized = (code = "unauthorized", message = "Sign in to continue") =>
  new HttpError(401, code, message);
export const forbidden = (code = "forbidden", message = "You do not have permission to do this") =>
  new HttpError(403, code, message);
export const notFound = (code = "not_found", message = "Not found") => new HttpError(404, code, message);
export const conflict = (code: string, message?: string, details?: unknown) =>
  new HttpError(409, code, message, details);

export function zodDetails(error: ZodError) {
  return error.issues.map((i) => ({ path: i.path.join("."), message: i.message, code: i.code }));
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: "not_found", message: "No such endpoint" } });
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    if (err instanceof ZodError) {
      res.status(400).json({
        error: { code: "invalid_input", message: "Some fields need attention", details: zodDetails(err) },
      });
      return;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        res.status(409).json({ error: { code: "already_exists", message: "That value is already in use" } });
        return;
      }
      if (err.code === "P2025") {
        res.status(404).json({ error: { code: "not_found", message: "Not found" } });
        return;
      }
    }
    if (err && typeof err === "object" && "type" in err && err.type === "entity.too.large") {
      res.status(413).json({ error: { code: "too_large", message: "The request is too large" } });
      return;
    }
    if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "bad_json", message: "The request body is not valid JSON" } });
      return;
    }
    logger.error({ err, path: req.path, method: req.method, requestId: req.headers["x-request-id"] }, "unhandled error");
    res.status(500).json({ error: { code: "server_error", message: "Something went wrong on our side" } });
  };
}
