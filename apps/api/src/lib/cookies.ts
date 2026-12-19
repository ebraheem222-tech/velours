import type { CookieOptions, Request, Response } from "express";
import type { AppEnv } from "../config/env";

export const COOKIES = {
  customer: "vl_sid",
  staff: "vl_staff",
  guest: "vl_guest",
} as const;

export function readCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k || k in out) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function cookieOptions(env: AppEnv, maxAgeMs: number, sameSite: "lax" | "strict" = "lax"): CookieOptions {
  return { httpOnly: true, secure: env.cookieSecure, sameSite, path: "/", maxAge: maxAgeMs };
}

export function clearCookie(res: Response, env: AppEnv, name: string) {
  res.clearCookie(name, { httpOnly: true, secure: env.cookieSecure, sameSite: "lax", path: "/" });
}
