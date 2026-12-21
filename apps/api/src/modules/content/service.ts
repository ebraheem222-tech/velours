import { contentSchemaFor, type PageDoc } from "@velours/shared";
import type { Db } from "../../lib/db";
import { badRequest } from "../../lib/errors";
import { DEFAULT_BANNERS, DEFAULT_HOME, DEFAULT_SITE, DEFAULT_THEME } from "./defaults";

const DEFAULTS: Record<string, unknown> = {
  site: DEFAULT_SITE,
  theme: DEFAULT_THEME,
  home: DEFAULT_HOME,
  banners: DEFAULT_BANNERS,
  words: { overrides: {} },
};

const EMPTY_PAGE: PageDoc = { title: {}, intro: {}, blocks: [], seo: { title: {}, description: {} } };

function defaultFor(key: string): unknown {
  return DEFAULTS[key] ?? (key.startsWith("page:") ? EMPTY_PAGE : null);
}

const cache = new Map<string, { at: number; value: unknown }>();
const TTL = 10_000;

function parse(key: string, value: unknown) {
  const schema = contentSchemaFor(key);
  if (!schema) throw badRequest("unknown_content", "Unknown content");
  const r = schema.safeParse(value);
  return r.success ? r.data : schema.parse(defaultFor(key));
}

export async function getContent<T>(db: Db, key: string, draft = false): Promise<T> {
  const cacheKey = `${draft ? "d" : "p"}:${key}`;
  const hit = cache.get(cacheKey);
  if (!draft && hit && Date.now() - hit.at < TTL) return hit.value as T;
  const row = await db.contentDocument.findUnique({ where: { key } });
  const raw = draft ? (row?.draft ?? row?.published ?? defaultFor(key)) : (row?.published ?? defaultFor(key));
  const value = parse(key, raw) as T;
  if (!draft) cache.set(cacheKey, { at: Date.now(), value });
  return value;
}

export async function saveDraft(db: Db, key: string, data: unknown, actorId: string) {
  const schema = contentSchemaFor(key);
  if (!schema) throw badRequest("unknown_content", "Unknown content");
  const value = schema.parse(data);
  await db.contentDocument.upsert({
    where: { key },
    create: { key, draft: value as never, draftUpdatedAt: new Date(), draftUpdatedById: actorId },
    update: { draft: value as never, draftUpdatedAt: new Date(), draftUpdatedById: actorId },
  });
  return value;
}

export async function publish(db: Db, key: string, actorId: string) {
  const row = await db.contentDocument.findUnique({ where: { key } });
  if (!row?.draft) throw badRequest("nothing_to_publish", "There are no unpublished changes");
  const value = parse(key, row.draft);
  const version = row.version + 1;
  await db.$transaction([
    db.contentDocument.update({
      where: { key },
      data: { published: value as never, draft: null as never, publishedAt: new Date(), publishedById: actorId, version },
    }),
    db.contentRevision.create({ data: { key, version, data: value as never, publishedById: actorId } }),
  ]);
  cache.clear();
  return { version };
}

export async function discardDraft(db: Db, key: string) {
  await db.contentDocument.updateMany({ where: { key }, data: { draft: null as never, draftUpdatedAt: null } });
}

/** Restore an older published version into the draft, for review before publishing again. */
export async function restoreRevision(db: Db, key: string, version: number, actorId: string) {
  const rev = await db.contentRevision.findFirst({ where: { key, version } });
  if (!rev) throw badRequest("no_such_version", "That version does not exist");
  return saveDraft(db, key, rev.data, actorId);
}

export function clearContentCache() {
  cache.clear();
}
