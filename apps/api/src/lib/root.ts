import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The repository folder (the one whose package.json lists the workspaces), found by walking up from
 * the calling file. Works from the TypeScript source (tsx) and from the bundled dist/ files alike.
 * VELOURS_ROOT overrides it.
 */
export function repoRoot(fromUrl: string): string {
  if (process.env.VELOURS_ROOT) return resolve(process.env.VELOURS_ROOT);
  let dir = dirname(fileURLToPath(fromUrl));
  for (;;) {
    const pkg = resolve(dir, "package.json");
    if (existsSync(pkg)) {
      try {
        if (JSON.parse(readFileSync(pkg, "utf8")).workspaces) return dir;
      } catch {
        // not readable: keep looking
      }
    }
    const up = dirname(dir);
    if (up === dir) return process.cwd();
    dir = up;
  }
}
