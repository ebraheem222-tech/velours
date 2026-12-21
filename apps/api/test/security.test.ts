import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { memoryLimiter } from "../src/lib/rate-limit";
import { MAX_FAILED_LOGINS } from "../src/modules/account/routes";
import { idem, OWNER_EMAIL, ownerClient, placeTestOrder, startApi, testClock, WEB } from "./helpers";

const clock = testClock();
let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi({ now: clock.now });
});
afterAll(async () => {
  await api?.close();
});

const strongPassword = () => `Tst-${crypto.randomUUID()}`;

/** The owner adds a staff member with a built-in role; returns that person's signed-in client. */
async function staffWithRole(roleKey: string) {
  const owner = await ownerClient(api);
  const roles = await owner.get("/api/v1/admin/roles");
  const role = roles.body.roles.find((r: { key: string }) => r.key === roleKey);
  const email = `${roleKey}-${crypto.randomUUID().slice(0, 8)}@velours.test`;
  const password = strongPassword();
  const added = await owner.post("/api/v1/admin/staff", { name: `Test ${roleKey}`, email, roleId: role.id, password });
  expect(added.status).toBe(201);
  const c = api.visitor();
  const login = await c.post("/api/v1/admin/auth/login", { email, password });
  expect(login.status).toBe(200);
  return { c, id: added.body.id as string, email, password, owner };
}

describe("forged requests", () => {
  it("refuses changes without the store's own header or from another site", async () => {
    const c = api.visitor();
    const noHeader = await c.post("/api/v1/cart/day", { day: null }, { "X-Velours": "0" });
    expect(noHeader.status).toBe(403);
    expect(noHeader.body.error.code).toBe("csrf");
    const otherSite = await c.post("/api/v1/cart/day", { day: null }, { Origin: "https://evil.example" });
    expect(otherSite.status).toBe(403);
    const ok = await c.put("/api/v1/cart/day", { day: null });
    expect(ok.status).toBe(200);
  });

  it("lets a phone on the same network try a store that runs on this computer, and nobody else", async () => {
    const c = api.visitor();
    const port = new URL(WEB).port;
    const from = async (origin: string) => (await c.put("/api/v1/cart/day", { day: null }, { Origin: origin })).status;
    expect(await from(`http://192.168.10.3:${port}`)).toBe(200);
    expect(await from(`http://172.20.10.2:${port}`)).toBe(200);
    for (const other of [`http://192.168.10.3:8080`, `https://192.168.10.3:${port}`, `http://172.32.0.1:${port}`, `http://8.8.8.8:${port}`, `http://192.168.10.3.evil.example:${port}`, `http://10.evil.example:${port}`, "null"]) {
      expect(await from(other), other).toBe(403);
    }
  });

  it("sets session cookies that scripts cannot read", async () => {
    const c = api.visitor();
    const res = await fetch(`${api.base}/api/v1/admin/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Velours": "1", Origin: WEB },
      body: JSON.stringify({ email: OWNER_EMAIL, password: inject("ownerPassword") }),
    });
    expect(res.status).toBe(200);
    const cookie = res.headers.getSetCookie().find((s) => s.startsWith("vl_staff="));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=(Lax|Strict)/i);
    void c;
  });
});

describe("staff permissions", () => {
  it("keeps signed-out visitors and shop customers out of the admin", async () => {
    const visitor = api.visitor();
    expect((await visitor.get("/api/v1/admin/orders")).status).toBe(401);

    const shopper = api.visitor();
    const email = `shopper-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const reg = await shopper.post("/api/v1/auth/register", { name: "Shop Customer", email, password: strongPassword(), locale: "en" });
    expect(reg.status).toBe(201);
    expect((await shopper.get("/api/v1/admin/orders")).status).toBe(401);
    // A customer account cannot sign in to the admin either.
    const asStaff = await shopper.post("/api/v1/admin/auth/login", { email, password: "whatever-it-is" });
    expect(asStaff.status).toBe(401);
  });

  it("lets a baker see orders but not refund, see customers, change settings or manage staff", async () => {
    const { c } = await staffWithRole("baker");
    expect((await c.get("/api/v1/admin/orders")).status).toBe(200);
    const o = await placeTestOrder(api, "perm");
    const refund = await c.post(`/api/v1/admin/orders/${o.orderId}/refund`, { amountMinor: 100, reason: "Not allowed" }, idem());
    expect(refund.status).toBe(403);
    expect(refund.body.error.code).toBe("forbidden");
    expect((await c.get("/api/v1/admin/customers")).status).toBe(403);
    expect((await c.put("/api/v1/admin/settings/checkout", {})).status).toBe(403);
    expect((await c.get("/api/v1/admin/staff")).status).toBe(403);
    expect((await c.post("/api/v1/admin/roles", { name: "Sneaky", permissions: ["staff.manage"] })).status).toBe(403);
    const me = await c.get("/api/v1/admin/auth/me");
    expect(me.body.staff.permissions).not.toContain("orders.refund");
  });

  it("signs a person out everywhere when their access is switched off or their role changes", async () => {
    const { c, id, owner } = await staffWithRole("delivery");
    expect((await c.get("/api/v1/admin/orders")).status).toBe(200);
    const off = await owner.patch(`/api/v1/admin/staff/${id}`, { isActive: false });
    expect(off.status).toBe(200);
    expect((await c.get("/api/v1/admin/orders")).status).toBe(401);

    const second = await staffWithRole("customer-service");
    const roles = await owner.get("/api/v1/admin/roles");
    const baker = roles.body.roles.find((r: { key: string }) => r.key === "baker");
    await second.owner.patch(`/api/v1/admin/staff/${second.id}`, { roleId: baker.id });
    expect((await second.c.get("/api/v1/admin/orders")).status).toBe(401);
  });

  it("does not let anyone change their own role or switch off their own access", async () => {
    const owner = await ownerClient(api);
    const me = await owner.get("/api/v1/admin/auth/me");
    const r = await owner.patch(`/api/v1/admin/staff/${me.body.staff.id}`, { isActive: false });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("self_change");
  });

  it("protects the owner role and built-in roles", async () => {
    const owner = await ownerClient(api);
    const roles = (await owner.get("/api/v1/admin/roles")).body.roles as { id: string; key: string }[];
    const ownerRole = roles.find((r) => r.key === "owner")!;
    const edit = await owner.put(`/api/v1/admin/roles/${ownerRole.id}`, { name: "Owner", permissions: ["orders.view"] });
    expect(edit.body.error.code).toBe("owner_role");
    const builtIn = roles.find((r) => r.key === "manager")!;
    const del = await owner.del(`/api/v1/admin/roles/${builtIn.id}`);
    expect(del.body.error.code).toBe("system_role");
    const unknown = await owner.post("/api/v1/admin/roles", { name: "Made up", permissions: ["orders.view", "launch.rockets"] });
    expect(unknown.status).toBe(400);
  });
});

describe("password confirmation for sensitive actions", () => {
  it("asks again after 10 minutes, and only the right password opens a new window", async () => {
    const owner = await ownerClient(api);
    const o = await placeTestOrder(api, "elevate");
    await o.c.post(`/api/v1/payments/sandbox/${o.paymentId}/complete`, { outcome: "succeeded" });

    clock.advance(11);
    const refund = () => owner.post(`/api/v1/admin/orders/${o.orderId}/refund`, { amountMinor: 100, reason: "Window test" }, idem());
    const asked = await refund();
    expect(asked.status).toBe(403);
    expect(asked.body.error.code).toBe("confirm_password");

    const wrong = await owner.post("/api/v1/admin/auth/confirm", { password: "not-the-password" });
    expect(wrong.status).toBe(400);
    expect((await refund()).body.error.code).toBe("confirm_password");

    const right = await owner.post("/api/v1/admin/auth/confirm", { password: inject("ownerPassword") });
    expect(right.status).toBe(200);
    expect((await refund()).status).toBe(200);
  });
});

describe("sign-in protection", () => {
  it("locks an account after repeated wrong passwords, without revealing whether it exists", async () => {
    const { email, password } = await staffWithRole("baker");
    const c = api.visitor();
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      const r = await c.post("/api/v1/admin/auth/login", { email, password: "wrong-password-123" });
      expect(r.status).toBe(401);
    }
    const locked = await c.post("/api/v1/admin/auth/login", { email, password });
    expect(locked.status).toBe(429);
    const nobody = await c.post("/api/v1/admin/auth/login", { email: "nobody@velours.test", password: "wrong-password-123" });
    expect(nobody.status).toBe(401);
    expect(nobody.body.error.code).toBe("invalid_credentials");
  });

  it("slows down a flood of sign-in attempts from one address", async () => {
    const limited = await startApi({ limiter: memoryLimiter() });
    try {
      const c = limited.visitor();
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) codes.push((await c.post("/api/v1/admin/auth/login", { email: `x${i}@velours.test`, password: "wrong-password-123" })).status);
      expect(codes).toContain(429);
      expect(codes.indexOf(429)).toBeGreaterThan(5);
    } finally {
      await limited.close();
    }
  });
});

describe("customer privacy", () => {
  it("never shows one customer another customer's order", async () => {
    const a = api.visitor();
    await a.post("/api/v1/auth/register", { name: "Customer A", email: `a-${crypto.randomUUID().slice(0, 8)}@example.com`, password: strongPassword(), locale: "en" });
    const o = await placeTestOrder(api, "other");
    const peek = await a.get(`/api/v1/account/orders/${o.number}`);
    expect(peek.status).toBe(404);
    const viaTrack = await a.get(`/api/v1/orders/${o.number}`);
    expect(viaTrack.status).toBe(404);
  });

  it("keeps password hashes out of every response and the security log", async () => {
    const owner = await ownerClient(api);
    const staff = await owner.get("/api/v1/admin/staff");
    expect(JSON.stringify(staff.body)).not.toMatch(/passwordHash|totpSecret|\$argon2|\$2[aby]\$/);
    const log = await owner.get("/api/v1/admin/audit?pageSize=100");
    expect(JSON.stringify(log.body)).not.toMatch(/passwordHash|totpSecret|\$argon2|\$2[aby]\$/);
  });
});

describe("uploads", () => {
  const MARKER = "HIDDEN-NOTE-7f3a";

  it("accepts a real photo and stores a clean re-encoded copy, without its hidden details", async () => {
    const owner = await ownerClient(api);
    const jpeg = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#7a4a2a" } })
      .jpeg()
      .withExif({ IFD0: { ImageDescription: MARKER, Artist: MARKER } })
      .toBuffer();
    expect(jpeg.includes(MARKER)).toBe(true);
    const r = await owner.upload("/api/v1/admin/media", { name: "cake.jpg", type: "image/jpeg", bytes: jpeg }, { alt: "Test cake" });
    expect(r.status).toBe(201);
    const media = await api.svc.db.media.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(media.mime).toBe("image/webp");
    const stored = await api.svc.storage.get(media.storageKey, false);
    expect(stored).toBeTruthy();
    expect(Buffer.from(stored!).includes(MARKER)).toBe(false);
  });

  it("refuses files that only pretend to be pictures", async () => {
    const owner = await ownerClient(api);
    const text = new TextEncoder().encode("this is not a picture at all, just text pretending");
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const html = new TextEncoder().encode("<!doctype html><html><body><script>alert(1)</script></body></html>");
    for (const f of [
      { name: "photo.png", type: "image/png", bytes: text },
      { name: "logo.svg", type: "image/svg+xml", bytes: svg },
      { name: "page.jpg", type: "image/jpeg", bytes: html },
    ]) {
      const r = await owner.upload("/api/v1/admin/media", f);
      expect(r.status, f.name).toBe(400);
      expect(r.body.error.code, f.name).toBe("file_type");
    }
    // Starts like a PNG but is broken inside: refused as unreadable, not a server error.
    const broken = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode("garbage after the signature")]);
    const r = await owner.upload("/api/v1/admin/media", { name: "broken.png", type: "image/png", bytes: broken });
    expect(r.status).toBe(400);
  });

  it("lets only staff who edit products or pages upload", async () => {
    const { c } = await staffWithRole("delivery");
    const jpeg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).jpeg().toBuffer();
    expect((await c.upload("/api/v1/admin/media", { name: "x.jpg", type: "image/jpeg", bytes: jpeg })).status).toBe(403);
    expect((await api.visitor().upload("/api/v1/admin/media", { name: "x.jpg", type: "image/jpeg", bytes: jpeg })).status).toBe(401);
  });

  it("keeps a customer's reference photo private: staff can open it, nobody else", async () => {
    const shopper = api.visitor();
    const photo = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#e0b0c0" } }).png().toBuffer();
    const up = await shopper.upload("/api/v1/builder/reference", { name: "idea.png", type: "image/png", bytes: photo });
    expect(up.status).toBe(201);
    const media = await api.svc.db.media.findUniqueOrThrow({ where: { id: up.body.mediaId } });
    expect(media.isPrivate).toBe(true);
    // Not on the public picture path, not through the admin to a visitor.
    expect((await fetch(`${api.base}/media/${media.storageKey}`)).status).toBe(404);
    expect((await api.visitor().get(`/api/v1/admin/media/${media.id}/file`)).status).toBe(401);
    const owner = await ownerClient(api);
    const asStaff = await fetch(`${api.base}/api/v1/admin/media/${media.id}/file`, { headers: { Cookie: [...owner.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
    expect(asStaff.status).toBe(200);
    expect(asStaff.headers.get("content-type")).toContain("image/webp");
  });
});
