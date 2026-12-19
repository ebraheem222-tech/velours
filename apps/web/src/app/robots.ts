import type { MetadataRoute } from "next";

// Read when requested, not when built: one build serves whichever address the store runs at.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const SITE = process.env.PUBLIC_WEB_URL ?? "http://localhost:3050";
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/*/account", "/*/cart", "/*/checkout", "/*/order/", "/*/sandbox-pay/", "/*/search", "/render/", "/api/"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
