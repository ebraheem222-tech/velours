import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// npm test runs every project; the API project needs no database server of its own:
// it starts an in-memory PostgreSQL (PGlite) for the run (see apps/api/test/setup-db.ts).
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "shared",
          root: "packages/shared",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        resolve: { alias: { "@": fileURLToPath(new URL("./apps/web/src", import.meta.url)) } },
        test: {
          // The storefront's own logic that needs no browser (the graphics engine in src/graphics).
          name: "web",
          root: "apps/web",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        resolve: { alias: { "@": fileURLToPath(new URL("./apps/admin/src", import.meta.url)) } },
        test: {
          // What the admin's product forms know, without a browser.
          name: "admin",
          root: "apps/admin",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "api",
          root: "apps/api",
          include: ["test/**/*.test.ts"],
          environment: "node",
          globalSetup: ["test/global-setup.ts"],
          // One database for the whole run: test files take turns.
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
