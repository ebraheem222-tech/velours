import { NextResponse, type NextRequest } from "next/server";

/** Pictures and films may also come from the media CDN (MEDIA_PUBLIC_URL), when one is set. */
function mediaHost(): string {
  try {
    return process.env.MEDIA_PUBLIC_URL ? ` ${new URL(process.env.MEDIA_PUBLIC_URL).origin}` : "";
  } catch {
    return "";
  }
}

/**
 * Whether visitors reach this site over https. Only then may the browser be told to fetch everything
 * over https: on a plain http address (a phone on the same network, trying the built store) that
 * would hide every picture and style.
 */
function overHttps(req: NextRequest): boolean {
  if (process.env.PUBLIC_WEB_URL?.startsWith("https:")) return true;
  return (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https");
}

/** A fresh nonce per request: only Next's own scripts may run. The admin is never framed. */
export function proxy(req: NextRequest) {
  const dev = process.env.NODE_ENV === "development";
  const nonce = btoa(crypto.randomUUID());
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${mediaHost()}`,
    "font-src 'self'",
    "connect-src 'self'",
    `media-src 'self' blob:${mediaHost()}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(overHttps(req) ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  return res;
}

export const config = { matcher: ["/", { source: "/((?!_next/|api/|media/|favicon.ico|icon).*)" }] };
