import { Router } from "express";
import { z } from "zod";
import { contentSchemaFor, PAGE_SLUGS, SETTING_SCHEMAS, type Permission, type SettingKey } from "@velours/shared";
import type { Services } from "../../lib/context";
import { recomputeRating } from "./marketing";
import { audit } from "../../lib/audit";
import { badRequest, HttpError } from "../../lib/errors";
import { ok, route } from "../../lib/http";
import { clearSettingsCache, getSetting, saveSetting } from "../../lib/settings";
import { clearContentCache, discardDraft, getContent, publish, restoreRevision, saveDraft } from "../content/service";

const CONTENT_KEYS = ["site", "theme", "home", "banners", ...PAGE_SLUGS.map((s) => `page:${s}`)];

/** Who may change each settings group. */
const SETTING_PERMISSION: Record<SettingKey, Permission> = {
  store: "settings.edit",
  tax: "settings.edit",
  checkout: "settings.edit",
  notifications: "settings.edit",
  hours: "delivery.edit",
  builder: "builder.edit",
};

export function contentRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: content"];
  const keyParams = z.object({ key: z.string().refine((k) => CONTENT_KEYS.includes(k), "Unknown content") });

  route(r, svc, { method: "get", path: "/api/v1/admin/content", summary: "Editable content and whether each has unpublished changes", tags: T, access: "staff", permission: "content.edit" }, async () => {
    const rows = await db.contentDocument.findMany();
    return CONTENT_KEYS.map((key) => {
      const row = rows.find((x) => x.key === key);
      return {
        key,
        version: row?.version ?? 0,
        hasDraft: Boolean(row?.draft),
        draftUpdatedAt: row?.draftUpdatedAt ?? null,
        publishedAt: row?.publishedAt ?? null,
      };
    });
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/content/:key", summary: "Draft, published copy and history of one document", tags: T, access: "staff", permission: "content.edit", params: keyParams }, async ({ params }) => {
    const [draft, published, row, revisions] = await Promise.all([
      getContent(db, params.key, true),
      getContent(db, params.key, false),
      db.contentDocument.findUnique({ where: { key: params.key } }),
      db.contentRevision.findMany({ where: { key: params.key }, orderBy: { version: "desc" }, take: 20, select: { version: true, publishedAt: true, publishedById: true } }),
    ]);
    return { key: params.key, draft, published, hasDraft: Boolean(row?.draft), version: row?.version ?? 0, revisions };
  });

  route(
    r,
    svc,
    { method: "put", path: "/api/v1/admin/content/:key", summary: "Save a draft (the storefront keeps the published copy until you publish)", tags: T, access: "staff", permission: "content.edit", params: keyParams, body: z.object({ data: z.unknown() }) },
    async ({ req, params, body }) => {
      const schema = contentSchemaFor(params.key);
      if (!schema) throw badRequest("unknown_content");
      if (params.key === "theme" && !req.ctx.staff!.permissions.has("content.publish")) {
        throw new HttpError(403, "forbidden", "Changing the theme needs the publish permission");
      }
      const data = schema.parse(body.data);
      await saveDraft(db, params.key, data, req.ctx.staff!.id);
      return ok;
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/content/:key/publish", summary: "Publish the draft", tags: T, access: "staff", permission: "content.publish", params: keyParams }, async ({ req, params }) => {
    const result = await publish(db, params.key, req.ctx.staff!.id);
    clearContentCache();
    await audit(svc, req, { action: "content.publish", entity: "Content", entityId: params.key });
    return result ?? ok;
  });

  route(r, svc, { method: "delete", path: "/api/v1/admin/content/:key/draft", summary: "Throw away the draft", tags: T, access: "staff", permission: "content.edit", params: keyParams }, async ({ params }) => {
    await discardDraft(db, params.key);
    return ok;
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/content/:key/restore", summary: "Bring back an earlier published version as the draft", tags: T, access: "staff", permission: "content.publish", params: keyParams, body: z.object({ version: z.number().int().min(1) }) },
    async ({ req, params, body }) => {
      await restoreRevision(db, params.key, body.version, req.ctx.staff!.id);
      await audit(svc, req, { action: "content.restore", entity: "Content", entityId: params.key, summary: `version ${body.version}`, after: { version: body.version } });
      return ok;
    },
  );

  // ── Settings ──

  route(r, svc, { method: "get", path: "/api/v1/admin/settings", summary: "Store settings", tags: ["Admin: settings"], access: "staff" }, async ({ req }) => {
    const keys = Object.keys(SETTING_SCHEMAS) as SettingKey[];
    const visible = keys.filter((k) => req.ctx.staff!.permissions.has(SETTING_PERMISSION[k]));
    const values = await Promise.all(visible.map((k) => getSetting(db, k)));
    return {
      settings: Object.fromEntries(visible.map((k, i) => [k, values[i]])),
      // What is connected, without revealing any key.
      services: {
        payments: svc.payments.available().map((p) => ({ key: p.key, label: p.label })),
        email: Boolean(svc.env.SMTP_URL),
        sms: Boolean(svc.env.TWILIO_ACCOUNT_SID && svc.env.TWILIO_AUTH_TOKEN),
        storage: svc.storage.driver,
        jobs: svc.jobs.kind,
      },
    };
  });

  route(
    r,
    svc,
    {
      method: "put",
      path: "/api/v1/admin/settings/:key",
      summary: "Save a settings group",
      tags: ["Admin: settings"],
      access: "staff",
      // Anyone with none of the settings permissions is refused before their input is even read;
      // the handler then checks the one this settings group needs.
      permission: [...new Set(Object.values(SETTING_PERMISSION))],
      params: z.object({ key: z.enum(Object.keys(SETTING_SCHEMAS) as [SettingKey, ...SettingKey[]]) }),
      body: z.object({ value: z.unknown() }),
    },
    async ({ req, params, body }) => {
      const needed = SETTING_PERMISSION[params.key];
      if (!req.ctx.staff!.permissions.has(needed)) throw new HttpError(403, "forbidden");
      // Money and tax settings change what customers pay: they need a fresh password confirmation.
      if ((params.key === "store" || params.key === "tax") && (!req.ctx.staffElevatedUntil || req.ctx.staffElevatedUntil < svc.now())) {
        throw new HttpError(403, "confirm_password", "Confirm your password to continue");
      }
      const before = await getSetting(db, params.key);
      const value = SETTING_SCHEMAS[params.key].parse(body.value);
      await saveSetting(db, params.key, value, req.ctx.staff!.id);
      clearSettingsCache();
      // Leaving (or re-entering) demo mode hides (or shows) the example reviews, so ratings change too.
      if (params.key === "store" && (before as { demoMode: boolean }).demoMode !== (value as { demoMode: boolean }).demoMode) {
        const rated = await db.review.findMany({ where: { isDemo: true }, distinct: ["productId"], select: { productId: true } });
        for (const { productId } of rated) await recomputeRating(svc, productId, (value as { demoMode: boolean }).demoMode);
      }
      await audit(svc, req, { action: "settings.update", entity: "Setting", entityId: params.key, before, after: value });
      return value;
    },
  );

  return r;
}
