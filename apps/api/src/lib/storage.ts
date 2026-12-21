import { createHash, createHmac } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm, writeFile, stat } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import type { AppEnv } from "../config/env";
import type { Db } from "./db";

/**
 * File storage. "local" keeps files on the server's disk (development, single server).
 * "s3" uses any S3-compatible service (Amazon S3, Cloudflare R2, MinIO, Backblaze B2) through a
 * small built-in request signer, with a public bucket for product media served by a CDN and a
 * private bucket for customers' reference photos. "database" keeps them in PostgreSQL, for a small
 * demo on a host that has no disk of its own.
 */
export interface Storage {
  readonly driver: "local" | "s3" | "database";
  put(key: string, data: Buffer, contentType: string, isPrivate?: boolean): Promise<void>;
  /** Stores a file already on this server's disk (a large upload) without holding all of it in memory. */
  putFile(key: string, path: string, contentType: string, isPrivate?: boolean): Promise<void>;
  get(key: string, isPrivate?: boolean): Promise<Buffer | null>;
  /**
   * Opens a file to send it on, whole or one byte range of it. Browsers ask videos for ranges: to
   * start playing before the whole file has arrived, and to jump to any moment of it.
   */
  open(key: string, isPrivate?: boolean, range?: string): Promise<Opened | null>;
  remove(key: string, isPrivate?: boolean): Promise<void>;
  /** Address a browser can load the file from (public files only). */
  publicUrl(key: string): string;
}

/** Bytes start..end, both included; no end means to the end of the file. */
export interface ByteRange {
  start: number;
  end?: number;
}

/** An opened file: the part asked for (the whole file when no range was asked), or a range beyond its end. */
export type Opened =
  | {
      /** Size of the whole file. */
      size: number;
      start: number;
      end: number;
      /** Only part of the file is sent (an answer of 206). */
      partial: boolean;
      body: Readable;
    }
  | { size: number; unsatisfiable: true };

/**
 * Reads an HTTP Range header ("bytes=0-", "bytes=500-999", "bytes=-500") against a file's size.
 * Only one range: browsers ask for one at a time. Returns null for no (or an unusable) header, and
 * "unsatisfiable" when the range lies beyond the end of the file.
 */
export function parseRange(header: string | undefined, size: number): ByteRange | null | "unsatisfiable" {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (suffix === 0) return "unsatisfiable";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (start >= size || end < start) return "unsatisfiable";
  return { start, end };
}

export function safeKey(key: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,200}$/.test(key) || key.includes("..")) throw new Error("bad storage key");
  return key;
}

export function localStorage(env: AppEnv, baseDir: string): Storage {
  const root = resolve(baseDir);
  const pathOf = (key: string, isPrivate = false) => {
    const p = resolve(root, isPrivate ? "private" : "public", safeKey(key));
    if (!p.startsWith(root + sep)) throw new Error("bad storage key");
    return p;
  };
  return {
    driver: "local",
    async put(key, data, _type, isPrivate) {
      const p = pathOf(key, isPrivate);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, data);
    },
    async putFile(key, path, _type, isPrivate) {
      const p = pathOf(key, isPrivate);
      await mkdir(dirname(p), { recursive: true });
      // A rename is instant on the same disk; across disks (another drive) the file is copied.
      await rename(path, p).catch(() => copyFile(path, p));
    },
    async get(key, isPrivate) {
      try {
        const p = pathOf(key, isPrivate);
        await stat(p);
        return await readFile(p);
      } catch {
        return null;
      }
    },
    async open(key, isPrivate, range) {
      let p: string;
      let size: number;
      try {
        p = pathOf(key, isPrivate);
        const st = await stat(p);
        if (!st.isFile()) return null;
        size = st.size;
      } catch {
        return null;
      }
      const want = parseRange(range, size);
      if (want === "unsatisfiable") return { size, unsatisfiable: true };
      const start = want?.start ?? 0;
      const end = want?.end ?? size - 1;
      return { size, start, end, partial: want !== null, body: createReadStream(p, size === 0 ? undefined : { start, end }) };
    },
    async remove(key, isPrivate) {
      await rm(pathOf(key, isPrivate), { force: true });
    },
    publicUrl(key) {
      return env.MEDIA_PUBLIC_URL ? `${env.MEDIA_PUBLIC_URL.replace(/\/$/, "")}/${key}` : `/media/${key}`;
    },
  };
}

// ── AWS Signature Version 4 for S3-compatible services ──

function hash(data: Buffer | string) {
  return createHash("sha256").update(data).digest("hex");
}
function hmacRaw(key: Buffer | string, data: string) {
  return createHmac("sha256", key).update(data).digest();
}

export function signS3Request(opts: {
  method: string;
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  body?: Buffer;
  contentType?: string;
  now?: Date;
}) {
  const now = opts.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = hash(opts.body ?? "");
  const headers: Record<string, string> = {
    host: opts.url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(opts.contentType ? { "content-type": opts.contentType } : {}),
  };
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((k) => `${k}:${headers[k]}\n`)
    .join("");
  const canonicalPath = opts.url.pathname
    .split("/")
    .map((s) => encodeURIComponent(decodeURIComponent(s)))
    .join("/");
  const canonical = [opts.method, canonicalPath, opts.url.searchParams.toString(), canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${opts.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, hash(canonical)].join("\n");
  const kDate = hmacRaw(`AWS4${opts.secretAccessKey}`, date);
  const kSigning = hmacRaw(hmacRaw(hmacRaw(kDate, opts.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${opts.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export function s3Storage(env: AppEnv, fetcher: typeof fetch = fetch): Storage {
  const endpoint = (env.S3_ENDPOINT ?? `https://s3.${env.S3_REGION}.amazonaws.com`).replace(/\/$/, "");
  const bucketFor = (isPrivate?: boolean) => (isPrivate ? env.S3_PRIVATE_BUCKET || env.S3_BUCKET! : env.S3_BUCKET!);
  const call = async (method: string, key: string, isPrivate?: boolean, body?: Buffer, contentType?: string, extra: Record<string, string> = {}) => {
    const url = new URL(`${endpoint}/${bucketFor(isPrivate)}/${safeKey(key)}`);
    const headers = signS3Request({
      method,
      url,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
      body,
      contentType,
    });
    if (method === "PUT") headers["cache-control" as keyof typeof headers] = "public, max-age=31536000, immutable";
    return fetcher(url, { method, headers: { ...headers, ...extra }, body: body ? new Uint8Array(body) : undefined });
  };
  return {
    driver: "s3",
    async put(key, data, contentType, isPrivate) {
      const res = await call("PUT", key, isPrivate, data, contentType);
      if (!res.ok) throw new Error(`storage upload failed (${res.status})`);
    },
    async putFile(key, path, contentType, isPrivate) {
      // Signed with the whole body's checksum, so the file is read once here.
      await this.put(key, await readFile(path), contentType, isPrivate);
    },
    async get(key, isPrivate) {
      const res = await call("GET", key, isPrivate);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`storage read failed (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    },
    async open(key, isPrivate, range) {
      // The service reads the range itself (the same header syntax) and says which bytes it sends.
      const asked: Record<string, string> = range && /^bytes=\d*-\d*$/.test(range.trim()) ? { range: range.trim() } : {};
      const res = await call("GET", key, isPrivate, undefined, undefined, asked);
      const sent = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(res.headers.get("content-range") ?? "");
      if (res.status === 404 || res.status === 416) {
        await res.body?.cancel();
        const total = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1];
        return res.status === 416 ? { size: Number(total ?? 0), unsatisfiable: true } : null;
      }
      if (!res.ok || !res.body) throw new Error(`storage read failed (${res.status})`);
      const length = Number(res.headers.get("content-length") ?? 0);
      const body = Readable.fromWeb(res.body as unknown as WebStream);
      if (res.status === 206 && sent) {
        return { size: sent[3] === "*" ? Number(sent[2]) + 1 : Number(sent[3]), start: Number(sent[1]), end: Number(sent[2]), partial: true, body };
      }
      return { size: length, start: 0, end: length - 1, partial: false, body };
    },
    async remove(key, isPrivate) {
      const res = await call("DELETE", key, isPrivate);
      if (!res.ok && res.status !== 404) throw new Error(`storage delete failed (${res.status})`);
    },
    publicUrl(key) {
      return env.MEDIA_PUBLIC_URL ? `${env.MEDIA_PUBLIC_URL.replace(/\/$/, "")}/${key}` : `/media/${key}`;
    },
  };
}

/**
 * Files as rows. PostgreSQL is not a file store: every byte passes through the database connection, so
 * this suits a demo of some tens of megabytes behind a CDN (each picture is read about once), not a
 * busy store. The table belongs to this driver alone and is made when it is first used, so stores that
 * keep files elsewhere never have it.
 */
export function databaseStorage(db: Db): Storage {
  let made: Promise<unknown> | null = null;
  const table = () =>
    (made ??= db
      .$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "StoredFile" ("key" text NOT NULL, "private" boolean NOT NULL, "type" text NOT NULL, "data" bytea NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY ("key", "private"))`,
      )
      .catch((err: unknown) => {
        made = null; // asked for again by the next file
        throw err;
      }));
  return {
    driver: "database",
    async put(key, data, contentType, isPrivate = false) {
      safeKey(key);
      await table();
      await db.$executeRaw`INSERT INTO "StoredFile" ("key", "private", "type", "data") VALUES (${key}, ${isPrivate}, ${contentType}, ${new Uint8Array(data)})
        ON CONFLICT ("key", "private") DO UPDATE SET "type" = EXCLUDED."type", "data" = EXCLUDED."data"`;
    },
    async putFile(key, path, contentType, isPrivate) {
      await this.put(key, await readFile(path), contentType, isPrivate);
    },
    async get(key, isPrivate = false) {
      safeKey(key);
      await table();
      const rows = await db.$queryRaw<{ data: Uint8Array }[]>`SELECT "data" FROM "StoredFile" WHERE "key" = ${key} AND "private" = ${isPrivate}`;
      return rows[0] ? Buffer.from(rows[0].data) : null;
    },
    async open(key, isPrivate = false, range) {
      if (!range) {
        const data = await this.get(key, isPrivate);
        return data && { size: data.length, start: 0, end: data.length - 1, partial: false, body: Readable.from([data]) };
      }
      safeKey(key);
      await table();
      const found = await db.$queryRaw<{ size: number }[]>`SELECT octet_length("data") AS size FROM "StoredFile" WHERE "key" = ${key} AND "private" = ${isPrivate}`;
      if (!found[0]) return null;
      const size = Number(found[0].size);
      const asked = parseRange(range, size);
      if (asked === "unsatisfiable") return { size, unsatisfiable: true };
      if (!asked) return this.open(key, isPrivate);
      const end = asked.end ?? size - 1;
      const rows = await db.$queryRaw<{ data: Uint8Array }[]>`SELECT substring("data" FROM ${asked.start + 1}::int FOR ${end - asked.start + 1}::int) AS data FROM "StoredFile" WHERE "key" = ${key} AND "private" = ${isPrivate}`;
      return rows[0] ? { size, start: asked.start, end, partial: true, body: Readable.from([Buffer.from(rows[0].data)]) } : null;
    },
    async remove(key, isPrivate = false) {
      safeKey(key);
      await table();
      await db.$executeRaw`DELETE FROM "StoredFile" WHERE "key" = ${key} AND "private" = ${isPrivate}`;
    },
    publicUrl: (key) => `/media/${key}`,
  };
}
