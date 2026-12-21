// Shared helpers for dev.mjs and start.mjs: read .env.local, check a port, and run the three
// apps side by side with labelled output, stopping all of them together.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));

/** Settings from the repository's .env.local, when there is one. The real environment wins. */
export function loadLocalEnv() {
  const file = `${root}.env.local`;
  if (existsSync(file)) {
    process.loadEnvFile(file);
    console.log("[run] settings read from .env.local");
  }
}

/** True when something already accepts connections on host:port. */
export function portInUse(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.setTimeout(800, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/** The addresses of this computer on the home or office network, for trying the store on a phone. */
export function networkAddresses() {
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/vEthernet|VMware|VirtualBox|WSL|Docker|Loopback|Hyper-V/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => a.address);
}

const colours = { api: 36, web: 35, admin: 33, db: 32, run: 37 };

function label(name, line) {
  const c = process.stdout.isTTY ? colours[name] ?? 37 : null;
  const tag = c ? `\x1b[${c}m[${name}]\x1b[0m` : `[${name}]`;
  return `${tag} ${line}`;
}

/**
 * Runs each app's npm script in its own folder. Ctrl+C (or one app stopping with an error)
 * stops them all, including the processes each one started.
 */
export function runApps(apps, { onStop } = {}) {
  const children = [];
  let stopping = false;
  const stopAll = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    for (const child of children) {
      if (child.exitCode !== null || !child.pid) continue;
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {
          child.kill("SIGTERM");
        }
      }
    }
    await onStop?.();
    process.exit(code);
  };
  for (const app of apps) {
    const child = spawn("npm", ["run", app.script], {
      cwd: `${root}apps/${app.folder}`,
      env: { ...process.env, ...app.env },
      shell: process.platform === "win32",
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);
    for (const stream of [child.stdout, child.stderr]) {
      let rest = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => {
        const lines = (rest + chunk).split(/\r?\n/);
        rest = lines.pop() ?? "";
        for (const line of lines) if (line.trim()) console.log(label(app.name, line));
      });
    }
    child.on("exit", (code) => {
      if (stopping) return;
      console.log(label(app.name, `stopped (exit code ${code})`));
      if (code !== 0) void stopAll(code ?? 1);
    });
  }
  process.on("SIGINT", () => void stopAll(0));
  process.on("SIGTERM", () => void stopAll(0));
  return { stopAll };
}

export { colours, label };
