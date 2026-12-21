import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRange } from "../src/lib/storage";
import { ownerClient, startApi } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api?.close();
});

/** The first bytes of a video container, then filler: enough for the upload to recognise it. */
function fakeVideo(head: readonly number[] | string, size = 64 * 1024) {
  const start = typeof head === "string" ? Buffer.from(head, "latin1") : Buffer.from(head);
  const out = Buffer.alloc(size);
  start.copy(out);
  for (let i = start.length; i < size; i++) out[i] = i % 251;
  return new Uint8Array(out);
}
const mp4Box = (brand: string) => [0, 0, 0, 0x20, ...Buffer.from(`ftyp${brand}`, "latin1")];

describe("videos", () => {
  it("takes a phone's MOV, an MP4 and an MKV as videos, keeping the size the admin measured", async () => {
    const owner = await ownerClient(api);
    for (const [name, head, mime] of [
      ["clip.mov", mp4Box("qt  "), "video/mp4"],
      ["clip.mp4", mp4Box("isom"), "video/mp4"],
      ["clip.mkv", [0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88, ...Buffer.from("matroska", "latin1")], "video/webm"],
    ] as const) {
      const r = await owner.upload("/api/v1/admin/media", { name, type: "application/octet-stream", bytes: fakeVideo(head) }, { width: "1920", height: "1080" });
      expect(r.status, name).toBe(201);
      expect(r.body.kind).toBe("VIDEO");
      expect(r.body.mime).toBe(mime);
      expect([r.body.width, r.body.height]).toEqual([1920, 1080]);
    }
  });

  it("says plainly that an AVI cannot play in browsers, and refuses a HEIC photo as a video", async () => {
    const owner = await ownerClient(api);
    const avi = await owner.upload("/api/v1/admin/media", { name: "old.avi", type: "video/x-msvideo", bytes: fakeVideo("RIFF\u0000\u0000\u0000\u0000AVI LIST") });
    expect(avi.status).toBe(400);
    expect(avi.body.error.code).toBe("video_format");
    const heic = await owner.upload("/api/v1/admin/media", { name: "photo.heic", type: "image/heic", bytes: fakeVideo(mp4Box("heic")) });
    expect(heic.status).toBe(400);
    expect(heic.body.error.code).toBe("file_type");
  });

  it("sends a video in the byte ranges browsers ask for", async () => {
    const owner = await ownerClient(api);
    const bytes = fakeVideo(mp4Box("mp42"), 200_000);
    const up = await owner.upload("/api/v1/admin/media", { name: "range.mp4", type: "video/mp4", bytes });
    expect(up.status).toBe(201);
    const url = `${api.base}${up.body.url}`;

    const whole = await fetch(url);
    expect(whole.status).toBe(200);
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(Buffer.from(await whole.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true);

    const part = await fetch(url, { headers: { Range: "bytes=1000-1999" } });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 1000-1999/200000");
    expect(Buffer.from(await part.arrayBuffer()).equals(Buffer.from(bytes.subarray(1000, 2000)))).toBe(true);

    const tail = await fetch(url, { headers: { Range: "bytes=-100" } });
    expect(tail.status).toBe(206);
    expect((await tail.arrayBuffer()).byteLength).toBe(100);

    const beyond = await fetch(url, { headers: { Range: "bytes=500000-" } });
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get("content-range")).toBe("bytes */200000");
  });

  it("reads range headers the way browsers write them", () => {
    expect(parseRange("bytes=0-", 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=2-4", 10)).toEqual({ start: 2, end: 4 });
    expect(parseRange("bytes=8-50", 10)).toEqual({ start: 8, end: 9 });
    expect(parseRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(parseRange("bytes=10-", 10)).toBe("unsatisfiable");
    expect(parseRange("bytes=5-2", 10)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-1,4-5", 10)).toBeNull();
    expect(parseRange(undefined, 10)).toBeNull();
  });

  it("keeps a file the website shows (even in a draft) from being deleted", async () => {
    const owner = await ownerClient(api);
    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#d46a8a" } }).png().toBuffer();
    const up = await owner.upload("/api/v1/admin/media", { name: "poster.png", type: "image/png", bytes: png });
    expect(up.status).toBe(201);
    const home = await owner.get("/api/v1/admin/content/home");
    const sections = (home.body.draft.sections as { type: string; posterMediaId?: string | null }[]).map((s) => (s.type === "hero" ? { ...s, posterMediaId: up.body.id } : s));
    expect((await owner.put("/api/v1/admin/content/home", { data: { sections } })).status).toBe(200);
    try {
      const del = await owner.del(`/api/v1/admin/media/${up.body.id}`);
      expect(del.status).toBe(400);
      expect(del.body.error.code).toBe("in_use_content");
    } finally {
      await owner.del("/api/v1/admin/content/home/draft");
    }
    expect((await owner.del(`/api/v1/admin/media/${up.body.id}`)).status).toBe(200);
  });
});

describe("scenes and wording", () => {
  it("shows a cinematic scene only once it has a video, with its poster", async () => {
    const owner = await ownerClient(api);
    const video = await owner.upload("/api/v1/admin/media", { name: "scene.mp4", type: "video/mp4", bytes: fakeVideo(mp4Box("isom")) });
    const home = await owner.get("/api/v1/admin/content/home");
    const scene = { id: "cinema-test", type: "cinema", enabled: true, title: { en: "From our kitchen" }, videoMediaId: null };
    const put = (videoMediaId: string | null) => owner.put("/api/v1/admin/content/home", { data: { sections: [...home.body.draft.sections, { ...scene, videoMediaId }] } });
    try {
      expect((await put(null)).status).toBe(200);
      let shown = await owner.get("/api/v1/home?preview=1");
      expect(shown.body.sections.some((s: { id: string }) => s.id === "cinema-test")).toBe(false);
      expect((await put(video.body.id)).status).toBe(200);
      shown = await owner.get("/api/v1/home?preview=1");
      const s = shown.body.sections.find((x: { id: string }) => x.id === "cinema-test");
      expect(s.video.url).toBe(video.body.url);
      // Filled in from the schema: plays by itself, across the screen, words in the middle.
      expect([s.mode, s.size, s.align, s.shade, s.sound]).toEqual(["play", "screen", "center", 35, false]);
    } finally {
      await owner.del("/api/v1/admin/content/home/draft");
    }
  });

  it("lays the bakery's wording over the store's, one language at a time", async () => {
    const owner = await ownerClient(api);
    const words = { overrides: { "common.addToBag": { ar: "حطّها بالسلة" }, "common.from": { en: "Only {price}" } } };
    expect((await owner.put("/api/v1/admin/content/words", { data: words })).status).toBe(200);
    expect((await owner.post("/api/v1/admin/content/words/publish")).status).toBe(200);
    try {
      const ar = await api.visitor().get("/api/v1/bootstrap", { "x-locale": "ar" });
      expect(ar.body.words).toEqual({ "common.addToBag": "حطّها بالسلة" });
      const en = await api.visitor().get("/api/v1/bootstrap", { "x-locale": "en" });
      expect(en.body.words).toEqual({ "common.from": "Only {price}" });
      // A key that is not a text of the store is refused.
      expect((await owner.put("/api/v1/admin/content/words", { data: { overrides: { "../secret": { en: "x" } } } })).status).toBe(400);
    } finally {
      await owner.put("/api/v1/admin/content/words", { data: { overrides: {} } });
      await owner.post("/api/v1/admin/content/words/publish");
    }
  });
});
