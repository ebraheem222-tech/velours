import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { OWNER_EMAIL, startApi } from "./helpers";

const apiDir = fileURLToPath(new URL("..", import.meta.url));
let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api?.close();
});

/** Runs `npm run staff -- …` against the test database; --print so the test can read the password. */
function staff(...args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn("npx", ["tsx", "src/scripts/staff.ts", ...args], {
      cwd: apiDir,
      shell: process.platform === "win32",
      env: { ...process.env, NODE_ENV: "test", DATABASE_URL: inject("databaseUrl"), LOG_LEVEL: "silent" },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("exit", (code) => resolve({ code: code ?? 1, out }));
  });
}
const passwordIn = (out: string) => /New password for \S+: (\S+)/.exec(out)?.[1];
const signIn = (email: string, password: string) => api.visitor().post("/api/v1/admin/auth/login", { email, password });

describe("staff from the command line", () => {
  it("adds a person, resets their password, switches access off and on", async () => {
    const email = `cli-${crypto.randomUUID().slice(0, 6)}@velours.test`;
    const added = await staff("add", email, "--role", "baker", "--name", "Command Line", "--print");
    expect(added.code, added.out).toBe(0);
    const first = passwordIn(added.out)!;
    expect(first).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
    expect((await signIn(email, first)).status).toBe(200);

    const reset = await staff("reset", email, "--clear-two-step", "--print");
    expect(reset.code, reset.out).toBe(0);
    const second = passwordIn(reset.out)!;
    expect((await signIn(email, first)).status).toBe(401);
    expect((await signIn(email, second)).status).toBe(200);

    expect((await staff("disable", email)).code).toBe(0);
    expect((await signIn(email, second)).status).toBe(401);
    expect((await staff("enable", email)).code).toBe(0);
    expect((await signIn(email, second)).status).toBe(200);

    const log = await api.svc.db.auditLog.findMany({ where: { summary: { contains: "(from the command line)" } } });
    expect(log.length).toBeGreaterThanOrEqual(4);
  });

  it("unlocks a locked account and refuses to switch off the only owner", async () => {
    const owner = await api.svc.db.user.findUniqueOrThrow({ where: { email: OWNER_EMAIL } });
    await api.svc.db.user.update({ where: { id: owner.id }, data: { lockedUntil: new Date(Date.now() + 3_600_000) } });
    expect((await signIn(OWNER_EMAIL, inject("ownerPassword"))).status).toBe(429);
    expect((await staff("unlock", OWNER_EMAIL)).code).toBe(0);
    expect((await signIn(OWNER_EMAIL, inject("ownerPassword"))).status).toBe(200);

    const off = await staff("disable", OWNER_EMAIL);
    expect(off.code).toBe(1);
    expect(off.out).toMatch(/only active owner/);
  });

  it("explains how to use it instead of guessing", async () => {
    const r = await staff("promote", "someone@velours.test");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/Usage:/);
  });
});
