import type { NextConfig } from "next";

// The API runs as its own service. The browser only ever talks to this origin: /api/v1 and /media
// are passed through to the API, so cookies stay first-party and no API address is exposed.
const API = process.env.API_INTERNAL_URL ?? "http://localhost:4050";
// The admin is a separate app; it is served under this site's /admin so staff stay on one origin.
const ADMIN = process.env.ADMIN_INTERNAL_URL ?? "http://localhost:3060";
// Files robots look for on every website, which this one does not have.
const PROBE_SOURCES = [
  "/:path(.*\\.(?:php\\d?|asp|aspx|jsp|cgi|sql|bak|old|swp))",
  "/:path(\\.(?:env|git|svn|ht|aws|ssh)(?:/.*)?)",
  "/:path(.*(?:wp-admin|wp-login|wp-content|wp-includes|xmlrpc|phpmyadmin|cgi-bin|vendor/phpunit)(?:/.*)?)",
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The floating dev badge would end up in rendered product pictures and test screenshots.
  devIndicators: false,
  // Development only: lets a phone or tablet on the same network open the store (the address is
  // printed when it starts). Without this the page arrives but none of its scripts may run.
  allowedDevOrigins: [
    "192.168.*.*",
    "10.*.*.*",
    "169.254.*.*",
    ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`),
    "**.local",
  ],
  transpilePackages: ["@velours/shared"],
  experimental: {
    optimizePackageImports: ["@velours/shared", "three", "@react-three/drei"],
  },
  // On a platform that runs pages as functions (Vercel), a function carries only the files the build
  // traced: the stylesheets are read at run time to find the typefaces to ask for (lib/font-preload.ts).
  outputFileTracingIncludes: { "/*": ["./.next/static/chunks/*.css"] },
  turbopack: {
    // The AVIF versions of the store's own pictures (npm run assets:avif) are finished files: sent as
    // they are, by address (components/Art.tsx). Next's own picture handling does not read AVIF.
    rules: { "*.avif": { type: "asset" } },
  },
  async rewrites() {
    return {
      // Robots asking for files this store has none of (/.env, *.php, /.git/…) are noted by the API's
      // shield. Pages with a language in front are caught by the proxy (proxy.ts) instead.
      beforeFiles: PROBE_SOURCES.map((source) => ({
        source,
        destination: `${API}/api/v1/shield/probe?path=/:path`,
      })),
      afterFiles: [
        { source: "/api/v1/:path*", destination: `${API}/api/v1/:path*` },
        { source: "/media/:path*", destination: `${API}/media/:path*` },
        { source: "/admin", destination: `${ADMIN}/admin` },
        { source: "/admin/:path*", destination: `${ADMIN}/admin/:path*` },
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // Browsers keep to HTTPS for a year once they have seen the site over HTTPS (production only).
          ...(process.env.NODE_ENV === "production"
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=31536000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default config;
