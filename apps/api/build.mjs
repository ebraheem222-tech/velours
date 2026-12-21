// Builds the API for production into dist/: the server and the command-line tools, each one file.
// Installed packages stay outside the bundle (node_modules is shipped with the API); the workspace's
// own TypeScript (@velours/shared and the generated database client) is compiled in.
import { build } from "esbuild";
import { rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });

const keepPackagesOutside = {
  name: "packages-outside",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === "entry-point" || /^[A-Za-z]:[\\/]/.test(args.path)) return undefined;
      if (args.path.startsWith("@velours/")) return undefined;
      return { path: args.path, external: true };
    });
  },
};

await build({
  entryPoints: {
    server: "src/server.ts",
    vercel: "src/vercel.ts",
    seed: "src/scripts/seed.ts",
    staff: "src/scripts/staff.ts",
    openapi: "src/scripts/openapi.ts",
  },
  outdir: "dist",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: true,
  // Some installed packages still use require(); give the ES module bundle one.
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  plugins: [keepPackagesOutside],
  logLevel: "info",
});
