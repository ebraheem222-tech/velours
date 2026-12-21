import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createLogger } from "../src/lib/logger";
import { requestJobs } from "../src/lib/queue";
import { databaseStorage, type Opened } from "../src/lib/storage";
import { startApi } from "./helpers";

/** What src/vercel.ts relies on: files in the database, jobs that run with requests, a shared address. */
let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi({ env: { TRUST_PROXY: "1", VISITORS_SHARE_ADDRESS: "true" } });
});
afterAll(async () => {
  await api?.close();
});

const read = async (f: Opened | null) => {
  if (!f || "unsatisfiable" in f) return f;
  const parts: Buffer[] = [];
  for await (const p of f.body) parts.push(Buffer.from(p as Uint8Array));
  return Buffer.concat(parts).toString();
};

describe("files in the database", () => {
  it("keeps, replaces, reads in parts and removes files, private ones apart", async () => {
    const files = databaseStorage(api.svc.db);
    await files.put("library/a.webp", Buffer.from("old"), "image/webp");
    await files.put("library/a.webp", Buffer.from("0123456789"), "image/webp");
    await files.put("library/a.webp", Buffer.from("secret"), "image/webp", true);
    expect((await files.get("library/a.webp"))?.toString()).toBe("0123456789");
    expect((await files.get("library/a.webp", true))?.toString()).toBe("secret");
    expect(await read(await files.open("library/a.webp"))).toBe("0123456789");
    const part = await files.open("library/a.webp", false, "bytes=2-4");
    expect(part).toMatchObject({ size: 10, start: 2, end: 4, partial: true });
    expect(await read(part)).toBe("234");
    expect(await files.open("library/a.webp", false, "bytes=50-")).toEqual({ size: 10, unsatisfiable: true });
    await files.remove("library/a.webp");
    expect(await files.get("library/a.webp")).toBeNull();
    expect(await files.open("library/a.webp")).toBeNull();
    expect((await files.get("library/a.webp", true))?.toString()).toBe("secret");
    await expect(files.put("../x", Buffer.from(""), "text/plain")).rejects.toThrow("bad storage key");
  });
});

describe("jobs where nothing runs between requests", () => {
  it("starts a job at once and hands it to the host to finish; repeated ones run when their time has come", async () => {
    vi.useFakeTimers();
    try {
      const kept: Promise<unknown>[] = [];
      const ran: string[] = [];
      const jobs = requestJobs(createLogger("silent"), (work) => void kept.push(work));
      jobs.register("send", async () => void ran.push("send"));
      jobs.register("fail", async () => Promise.reject(new Error("no")));
      jobs.register("tidy", async () => void ran.push("tidy"));
      await jobs.repeat("tidy", 60_000);
      await jobs.enqueue("send");
      await jobs.enqueue("fail");
      await jobs.enqueue("send", {}, { delayMs: 5000 });
      jobs.tick();
      expect(ran).toEqual(["send"]);
      vi.setSystemTime(Date.now() + 61_000);
      jobs.tick();
      jobs.tick();
      expect(ran).toEqual(["send", "tidy"]);
      await expect(Promise.all(kept)).resolves.toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("visitors behind one address", () => {
  it("notes attacks from it but never shuts everybody out", async () => {
    const everybody = api.from("203.0.113.40");
    for (let i = 0; i < 8; i++) await everybody.get("/api/v1/shield/probe?path=/.env");
    expect((await everybody.get("/api/v1/products?pageSize=1")).status).toBe(200);
    expect(await api.svc.db.securityEvent.count({ where: { kind: "probe" } })).toBeGreaterThan(0);
    expect(await api.svc.db.ipBan.count()).toBe(0);
  });
});
