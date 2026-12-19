import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import type { AppEnv } from "../config/env";

/**
 * File storage. "local" keeps files on the server's disk (development, single server).
 * "s3" uses any S3-compatible service (Amazon S3, Cloudflare R2, MinIO, Backblaze B2) through a
 * small built-in request signer, with a public bucket for product media served by a CDN and a
 * private bucket for customers' reference photos.
 */
export interface Storage {
  readonly driver: "local" | "s3";
  put(key: string, data: Buffer, contentType: string, isPrivate?: boolean): Promise<void>;
  get(key: string, isPrivate?: boolean): Promise<Buffer | null>;
  remove(key: string, isPrivate?: boolean): Promise<void>;
  /** Address a browser can load the file from (public files only). */
  publicUrl(key: string): string;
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
    async get(key, isPrivate) {
      try {
        const p = pathOf(key, isPrivate);
        await stat(p);
        return await readFile(p);
      } catch {
        return null;
      }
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
  const call = async (method: string, key: string, isPrivate?: boolean, body?: Buffer, contentType?: string) => {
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
    return fetcher(url, { method, headers, body: body ? new Uint8Array(body) : undefined });
  };
  return {
    driver: "s3",
    async put(key, data, contentType, isPrivate) {
      const res = await call("PUT", key, isPrivate, data, contentType);
      if (!res.ok) throw new Error(`storage upload failed (${res.status})`);
    },
    async get(key, isPrivate) {
      const res = await call("GET", key, isPrivate);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`storage read failed (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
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
