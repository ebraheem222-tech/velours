import type { NextConfig } from "next";

// The admin is its own app, served under the store's address at /admin (the storefront passes
// /admin through to it). Staff stay on one origin, so the "preview unpublished changes" link on the
// storefront sees their sign-in. Calls to /api/v1 and /media go straight to the API.
const API = process.env.API_INTERNAL_URL ?? "http://localhost:4050";

const config: NextConfig = {
  basePath: "/admin",
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // Development only: lets a phone or tablet on the same network open the store (the address is
  // printed when it starts). Without this the page arrives but none of its scripts may run.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "169.254.*.*", ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`), "**.local"],
  transpilePackages: ["@velours/shared"],
  async rewrites() {
    return [
      { source: "/api/v1/:path*", destination: `${API}/api/v1/:path*`, basePath: false },
      { source: "/media/:path*", destination: `${API}/media/:path*`, basePath: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cache-Control", value: "no-store" },
          // Browsers keep to HTTPS for a year once they have seen the site over HTTPS (production only).
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      },
    ];
  },
};

export default config;
