import { NextResponse, type NextRequest } from "next/server";
import { ipMatches, isInternal, PROBE_PATH } from "@velours/shared/ip";

const LOCALES = ["ar", "he", "en"] as const;
const DEFAULT_LOCALE = "ar";
type Locale = (typeof LOCALES)[number];

function preferredLocale(req: NextRequest): Locale {
  const saved = req.cookies.get("vl_locale")?.value;
  if (saved && (LOCALES as readonly string[]).includes(saved)) return saved as Locale;
  const header = req.headers.get("accept-language") ?? "";
  for (const part of header.split(",")) {
    const tag = part.split(";")[0]!.trim().slice(0, 2).toLowerCase();
    if (tag === "iw") return "he";
    if ((LOCALES as readonly string[]).includes(tag)) return tag as Locale;
  }
  return DEFAULT_LOCALE;
}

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

function contentSecurityPolicy(nonce: string, https: boolean): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    // Only scripts this server marked with the nonce (and what they load). Development adds eval for
    // fast refresh; the built store allows none.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${mediaHost()}`,
    "font-src 'self'",
    "connect-src 'self'",
    `media-src 'self' blob:${mediaHost()}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4050";

/*
 * The store's shield, at the door of its pages: addresses the API has shut out (after repeated
 * attacks, or by staff) see a short page instead. The list is asked for again in the background
 * every 15 seconds, so no visitor waits for it.
 */
const shutOut = { at: 0, rules: [] as string[] };
function blockedRules(): string[] {
  if (Date.now() - shutOut.at > 15_000) {
    shutOut.at = Date.now();
    fetch(`${API}/api/v1/shield/blocked`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { rules?: string[] } | null) => {
        if (Array.isArray(body?.rules)) shutOut.rules = body.rules;
      })
      .catch(() => undefined);
  }
  return shutOut.rules;
}

/** The visitor's address as the proxy in front (Caddy) gives it; none on this computer. */
function visitorIp(req: NextRequest): string | null {
  const given = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || req.headers.get("x-real-ip")?.trim();
  return given && !isInternal(given) ? given : null;
}

const PAUSED = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex"><title>403</title>
<body style="font-family:system-ui;max-width:32rem;margin:15vh auto;padding:1rem;line-height:1.6;color:#3f0a1f">
<p>الوصول من عنوانك متوقف مؤقتًا. حاول لاحقًا.</p><p lang="he" dir="rtl">הגישה מהכתובת שלכם הושהתה זמנית. נסו שוב מאוחר יותר.</p><p lang="en" dir="ltr">Access from your address is paused. Please try again later.</p></body></html>`;

export function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const first = pathname.split("/")[1] ?? "";

  const ip = visitorIp(req);
  if (ip && blockedRules().some((rule) => ipMatches(ip, rule))) {
    return new NextResponse(PAUSED, { status: 403, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  // Robots looking for weak spots this store does not have (/wp-admin, /.env, *.php): the API notes
  // the address, which earns points towards being shut out.
  if (PROBE_PATH.test(pathname)) {
    return NextResponse.rewrite(new URL(`/api/v1/shield/probe?path=${encodeURIComponent(pathname.slice(0, 200))}`, API));
  }

  // Every page lives under a language prefix; send bare paths to the visitor's language.
  if (!(LOCALES as readonly string[]).includes(first)) {
    const url = req.nextUrl.clone();
    url.pathname = `/${preferredLocale(req)}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce, overHttps(req));
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  requestHeaders.set("x-pathname", pathname);
  // Staff open the storefront with ?preview=1 to see unpublished drafts (the API checks they are staff).
  // The cookie is applied to this request too, so the first page already shows the draft.
  const preview = searchParams.get("preview");
  // Development only: ?theme=<key> shows the store in another theme without publishing it (for
  // checking every theme); ?theme=off returns to the published one.
  const devTheme = process.env.NODE_ENV !== "production" ? searchParams.get("theme") : null;
  let jar = (req.headers.get("cookie") ?? "").split(/;\s*/).filter(Boolean);
  if (preview) jar = jar.filter((c) => !c.startsWith("vl_preview="));
  if (preview === "1") jar.push("vl_preview=1");
  if (devTheme) jar = jar.filter((c) => !c.startsWith("vl_dev_theme="));
  if (devTheme && devTheme !== "off") jar.push(`vl_dev_theme=${encodeURIComponent(devTheme)}`);
  if (preview || devTheme) requestHeaders.set("cookie", jar.join("; "));

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("content-security-policy", csp);
  if (req.cookies.get("vl_locale")?.value !== first) {
    res.cookies.set("vl_locale", first, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  if (preview === "1") res.cookies.set("vl_preview", "1", { path: "/", httpOnly: true, sameSite: "strict" });
  if (preview === "0") res.cookies.delete("vl_preview");
  if (devTheme === "off") res.cookies.delete("vl_dev_theme");
  else if (devTheme) res.cookies.set("vl_dev_theme", devTheme, { path: "/", sameSite: "lax" });
  return res;
}

export const config = {
  matcher: [
    {
      source: "/((?!api/|media/|_next/|render/|admin|favicon.ico|icon|apple-icon|robots.txt|sitemap.xml|manifest.webmanifest|.*\\.[a-z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
