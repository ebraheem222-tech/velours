import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ipMatches, isInternal, parseRule } from "@velours/shared/ip";
import { memoryLimiter } from "../src/lib/rate-limit";
import { clearSettingsCache, saveSetting } from "../src/lib/settings";
import { looksLikeAttack } from "../src/lib/shield";
import { ownerClient, startApi } from "./helpers";

// Real limits and one trusted proxy: visitors can come "from the internet" with X-Forwarded-For.
let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi({ limiter: memoryLimiter(), env: { TRUST_PROXY: "1" } });
});
afterAll(async () => {
  await api?.close();
});

const security = async (patch: Record<string, unknown>) => {
  const owner = await ownerClient(api);
  const current = await owner.get("/api/v1/admin/settings");
  expect(current.status, JSON.stringify(current.body)).toBe(200);
  const r = await owner.put("/api/v1/admin/settings/security", { value: { ...current.body.settings.security, ...patch } });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return owner;
};

describe("addresses", () => {
  it("reads addresses and ranges, and knows the store's own networks", () => {
    expect(parseRule("203.0.113.0/24")).toEqual({ ip: "203.0.113.0", bits: 24 });
    expect(parseRule("2001:db8::1")).toEqual({ ip: "2001:db8::1", bits: 128 });
    for (const bad of ["300.1.1.1", "1.2.3", "1.2.3.4/40", "1.2.3.4/4", "hello", "1.2.3.4/24/1"]) expect(parseRule(bad), bad).toBeNull();
    expect(ipMatches("203.0.113.77", "203.0.113.0/24")).toBe(true);
    expect(ipMatches("203.0.114.1", "203.0.113.0/24")).toBe(false);
    expect(ipMatches("::ffff:198.51.100.4", "198.51.100.4")).toBe(true);
    for (const own of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.9", "::1", "fd00::1"]) expect(isInternal(own), own).toBe(true);
    expect(isInternal("203.0.113.7")).toBe(false);
    expect(looksLikeAttack("/api/v1/products?q=%27%20or%201=1")).toBe(true);
    expect(looksLikeAttack("/api/v1/products?q=../../etc/passwd")).toBe(true);
    expect(looksLikeAttack("/api/v1/products?q=chocolate%20cake")).toBe(false);
  });
});

describe("the shield", () => {
  it("shuts out an address that keeps probing for weak spots, everywhere, until staff let it in", async () => {
    const robot = api.from("203.0.113.9");
    for (const path of ["/.env", "/wp-login.php", "/.git/config", "/phpmyadmin/"]) {
      expect((await robot.get(`/api/v1/shield/probe?path=${encodeURIComponent(path)}`)).status).toBe(404);
    }
    const shut = await robot.get("/api/v1/products?pageSize=1");
    expect(shut.status).toBe(403);
    expect(shut.body.error.code).toBe("blocked");
    // Somebody else is not affected.
    expect((await api.from("203.0.113.10").get("/api/v1/products?pageSize=1")).status).toBe(200);

    const owner = await ownerClient(api);
    const bans = await owner.get("/api/v1/admin/security/bans");
    const ban = bans.body.find((b: { ip: string; active: boolean }) => b.ip === "203.0.113.9" && b.active);
    expect(ban).toMatchObject({ auto: true, reason: "probe" });
    const events = await owner.get("/api/v1/admin/security/events?ip=203.0.113.9");
    expect(events.body.items.map((e: { kind: string }) => e.kind)).toEqual(expect.arrayContaining(["probe", "banned"]));

    expect((await owner.del(`/api/v1/admin/security/bans/${ban.id}`)).status).toBe(200);
    expect((await robot.get("/api/v1/products?pageSize=1")).status).toBe(200);
  });

  it("adds up wrong passwords from one address across accounts", async () => {
    const guesser = api.from("198.51.100.23");
    let last = 0;
    for (let i = 0; i < 20 && last !== 403; i++) {
      last = (await guesser.post("/api/v1/auth/login", { email: `nobody${i}@example.com`, password: "Wrong-password-1" })).status;
    }
    expect(last).toBe(403);
    const owner = await ownerClient(api);
    const bans = await owner.get("/api/v1/admin/security/bans");
    const ban = bans.body.find((b: { ip: string; active: boolean }) => b.ip === "198.51.100.23" && b.active);
    expect(["login_failed", "flood"]).toContain(ban.reason);
    await owner.del(`/api/v1/admin/security/bans/${ban.id}`);
  });

  it("never shuts out the store's own network, however much it probes", async () => {
    const inside = api.from("10.0.0.7");
    for (let i = 0; i < 8; i++) await inside.get("/api/v1/shield/probe?path=/.env");
    expect((await inside.get("/api/v1/products?pageSize=1")).status).toBe(200);
  });

  it("answers bots that fill a form's hidden field as if all went well, and keeps nothing", async () => {
    const bot = api.from("192.0.2.44");
    const before = await api.svc.db.contactMessage.count();
    const r = await bot.post("/api/v1/contact", { name: "Bot", email: "bot@example.com", subject: "Hello there", message: "Buy cheap things here now please", website: "http://spam.example" });
    expect(r.status).toBe(201);
    expect(await api.svc.db.contactMessage.count()).toBe(before);
    expect(await api.svc.db.securityEvent.count({ where: { kind: "honeypot", ip: "192.0.2.44" } })).toBe(1);
  });

  it("notes requests that carry pieces of known attacks", async () => {
    const r = await api.from("192.0.2.80").get(`/api/v1/products?q=${encodeURIComponent("' or 1=1 --")}`);
    expect(r.status).toBe(200);
    expect(await api.svc.db.securityEvent.count({ where: { kind: "attack_pattern", ip: "192.0.2.80" } })).toBe(1);
  });

  it("lets staff shut out addresses, but never their own or the store's network", async () => {
    const owner = await ownerClient(api);
    for (const [ip, code] of [
      ["not an address", "bad_address"],
      ["192.168.1.0/24", "internal_address"],
    ]) {
      const r = await owner.post("/api/v1/admin/security/bans", { ip, minutes: 60 });
      expect(r.status, ip).toBe(400);
      expect(r.body.error.code).toBe(code);
    }
    const r = await owner.post("/api/v1/admin/security/bans", { ip: "203.0.113.128/25", reason: "test", minutes: 60 });
    expect(r.status).toBe(201);
    expect((await api.from("203.0.113.200").get("/api/v1/products?pageSize=1")).status).toBe(403);
    await owner.del(`/api/v1/admin/security/bans/${r.body.id}`);
    expect((await api.from("203.0.113.200").get("/api/v1/products?pageSize=1")).status).toBe(200);
  });
});

describe("staff protection", () => {
  it("keeps the admin to the addresses the owner lists", async () => {
    await security({ adminAllowlist: ["198.51.100.0/24"] });
    try {
      const outside = await api.from("203.0.113.50").get("/api/v1/admin/auth/me");
      expect(outside.status).toBe(403);
      expect(outside.body.error.code).toBe("admin_ip");
      expect((await api.from("198.51.100.7").get("/api/v1/admin/auth/me")).status).toBe(200);
      // The storefront is not affected.
      expect((await api.from("203.0.113.50").get("/api/v1/products?pageSize=1")).status).toBe(200);
    } finally {
      await security({ adminAllowlist: [] });
    }
  });

  it("refuses an address list that would shut out the person saving it", async () => {
    const owner = await ownerClient(api);
    const me = api.from("203.0.113.60");
    // Signed in from the internet: the owner's own address is 203.0.113.60.
    const { inject } = await import("vitest");
    expect((await me.post("/api/v1/admin/auth/login", { email: "owner@velours.test", password: inject("ownerPassword") })).status).toBe(200);
    const current = await owner.get("/api/v1/admin/settings");
    const r = await me.put("/api/v1/admin/settings/security", { value: { ...current.body.settings.security, adminAllowlist: ["198.51.100.0/24"] } });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("allowlist_excludes_you");
  });

  it("when two-step sign-in is required, staff without it can only set it up", async () => {
    const owner = await ownerClient(api);
    // An owner without two-step sign-in cannot require it: they would be shut out too.
    const current = await owner.get("/api/v1/admin/settings");
    const refused = await owner.put("/api/v1/admin/settings/security", { value: { ...current.body.settings.security, requireStaffTwoStep: true } });
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe("two_step_yourself_first");

    const roles = await owner.get("/api/v1/admin/roles");
    const role = roles.body.roles.find((x: { key: string }) => x.key === "baker");
    const email = `baker-${crypto.randomUUID().slice(0, 8)}@velours.test`;
    const password = `Tst-${crypto.randomUUID()}`;
    expect((await owner.post("/api/v1/admin/staff", { name: "Test baker", email, roleId: role.id, password })).status).toBe(201);
    // Required as an owner with two-step sign-in would set it.
    await saveSetting(api.svc.db, "security", { ...current.body.settings.security, requireStaffTwoStep: true });
    clearSettingsCache();
    try {
      const baker = api.visitor();
      expect((await baker.post("/api/v1/admin/auth/login", { email, password })).status).toBe(200);
      const me = await baker.get("/api/v1/admin/auth/me");
      expect(me.body.twoStepRequired).toBe(true);
      const work = await baker.get("/api/v1/admin/production/tasks");
      expect(work.status).toBe(403);
      expect(work.body.error.code).toBe("two_step_required");
      expect((await baker.post("/api/v1/admin/auth/totp/setup")).status).not.toBe(403);
    } finally {
      await saveSetting(api.svc.db, "security", { ...current.body.settings.security, requireStaffTwoStep: false });
      clearSettingsCache();
    }
  });

  it("gives the security page its checklist and counts", async () => {
    const owner = await ownerClient(api);
    const r = await owner.get("/api/v1/admin/security/overview");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.checks.map((c: { key: string }) => c.key)).toEqual(expect.arrayContaining(["owner_two_step", "require_two_step", "auto_ban", "payments"]));
    expect(r.body.score).toBeGreaterThanOrEqual(0);
    expect(r.body.week.probe).toBeGreaterThan(0);
  });
});

describe("scroll frames", () => {
  const png = (hue: string) => sharp({ create: { width: 320, height: 180, channels: 3, background: hue } }).png().toBuffer();

  it("takes frames, keeps their order, and removes the files of frames taken out", async () => {
    const owner = await ownerClient(api);
    const set = await owner.post("/api/v1/admin/frames", { name: "Test film" });
    expect(set.status).toBe(201);
    const form = new FormData();
    for (const [i, hue] of ["#d46a8a", "#7a2a4a", "#f2c9d8"].entries()) form.append("frames", new Blob([new Uint8Array(await png(hue))], { type: "image/png" }), `f${i}.png`);
    const up = await fetch(`${api.base}/api/v1/admin/frames/${set.body.id}/frames`, {
      method: "POST",
      headers: { ...owner.headers, Cookie: [...owner.cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
      body: form,
    });
    expect(up.status).toBe(201);
    const body = (await up.json()) as { frames: { id: string }[]; width: number; height: number };
    expect(body.frames).toHaveLength(3);
    expect([body.width, body.height]).toEqual([320, 180]);
    const [a, b, c] = body.frames.map((f) => f.id);
    const removed = (await api.svc.db.frameSet.findUniqueOrThrow({ where: { id: set.body.id } })).frames as { id: string; key: string }[];
    const keyOfB = removed.find((f) => f.id === b)!.key;

    const edited = await owner.put(`/api/v1/admin/frames/${set.body.id}`, { order: [c, a, a] });
    expect(edited.status).toBe(200);
    expect(edited.body.frames.map((f: { id: string }) => f.id)).toEqual([c, a, a]);
    expect(await api.svc.storage.get(keyOfB, false)).toBeNull();
    expect((await owner.put(`/api/v1/admin/frames/${set.body.id}`, { order: ["nope"] })).status).toBe(400);

    // Played by the story when it has them, before any video.
    const home = await owner.get("/api/v1/admin/content/home");
    const sections = home.body.draft.sections.map((s: { type: string }) => (s.type === "story" ? { ...s, framesId: set.body.id } : s));
    expect((await owner.put("/api/v1/admin/content/home", { data: { sections } })).status).toBe(200);
    try {
      const shown = await owner.get("/api/v1/home?preview=1");
      const story = shown.body.sections.find((s: { type: string }) => s.type === "story");
      expect(story.frames.urls).toHaveLength(3);
      expect(story.frames.small).toHaveLength(3);
      // A set on the website cannot be deleted.
      expect((await owner.del(`/api/v1/admin/frames/${set.body.id}`)).body.error.code).toBe("in_use_content");
    } finally {
      await owner.del("/api/v1/admin/content/home/draft");
    }
    expect((await owner.del(`/api/v1/admin/frames/${set.body.id}`)).status).toBe(200);
  });
});
