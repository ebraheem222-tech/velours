import type { NextConfig } from "next";

// The API runs as its own service. The browser only ever talks to this origin: /api/v1 and /media
// are passed through to the API, so cookies stay first-party and no API address is exposed.
const API = process.env.API_INTERNAL_URL ?? "http://localhost:4050";
// The admin is a separate app; it is served under this site's /admin so staff stay on one origin.
const ADMIN = process.env.ADMIN_INTERNAL_URL ?? "http://localhost:3060";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The floating dev badge would end up in rendered product pictures and test screenshots.
  devIndicators: false,
  transpilePackages: ["@velours/shared"],
  experimental: { optimizePackageImports: ["three", "@react-three/drei", "gsap"] },
  async rewrites() {
    return [
      { source: "/api/v1/:path*", destination: `${API}/api/v1/:path*` },
      { source: "/media/:path*", destination: `${API}/media/:path*` },
      { source: "/admin", destination: `${ADMIN}/admin` },
      { source: "/admin/:path*", destination: `${ADMIN}/admin/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // Browsers keep to HTTPS for a year once they have seen the site over HTTPS (production only).
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      },
    ];
  },
};

export default config;
