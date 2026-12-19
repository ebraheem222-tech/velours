import { Router } from "express";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { randomToken } from "../../lib/crypto";
import { conflict, HttpError, notFound } from "../../lib/errors";
import { route } from "../../lib/http";
import { applyPaymentEvent } from "../orders/service";
import { signSandbox } from "./sandbox";

export function paymentRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  // Provider webhooks. The raw body is kept by the JSON parser so signatures can be checked byte for byte.
  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/payments/webhooks/:provider",
      summary: "Payment provider notifications (signature checked, each event applied once)",
      tags: ["Payments"],
      webhook: true,
      params: z.object({ provider: z.string().max(30) }),
    },
    async ({ req, res, params }) => {
      const adapter = svc.payments.get(params.provider);
      if (!adapter || !adapter.configured) throw notFound();
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
      const rawBody = req.rawBody?.toString("utf8") ?? "";
      const result = await adapter.parseWebhook({ headers, rawBody });
      if (result.kind === "rejected") {
        svc.logger.warn({ provider: params.provider, reason: result.reason }, "webhook rejected");
        res.status(result.status).json({ error: { code: "rejected", message: result.reason } });
        return;
      }
      if (result.kind === "ignored") return { received: true, ignored: result.reason };
      const applied = await applyPaymentEvent(svc, adapter.key, result);
      return { received: true, ...applied };
    },
  );

  // ── Development test gateway ──
  // The hosted "payment page" of the sandbox provider lives in the storefront at /sandbox-pay/<id>.

  const sandbox = () => {
    const a = svc.payments.get("sandbox");
    if (!a || !a.configured) throw notFound();
    return a;
  };

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/payments/sandbox/:paymentId", summary: "Test payment details (development only)", tags: ["Payments"], params: z.object({ paymentId: z.string().max(64) }) },
    async ({ params }) => {
      sandbox();
      const p = await db.payment.findFirst({ where: { id: params.paymentId, provider: "sandbox" }, include: { order: true } });
      if (!p) throw notFound();
      return {
        paymentId: p.id,
        status: p.status,
        amountMinor: p.amountMinor,
        currency: p.currency,
        orderNumber: p.order.number,
        locale: p.order.locale,
        orderStatus: p.order.status,
        // Like a real provider's "back to the shop" link.
        cancelUrl: `/${p.order.locale}/order/${p.order.number}?t=${p.order.trackingToken}&cancelled=1`,
      };
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/payments/sandbox/:paymentId/complete",
      summary: "Approve or decline a test payment (development only)",
      tags: ["Payments"],
      limit: "checkout",
      params: z.object({ paymentId: z.string().max(64) }),
      body: z.object({ outcome: z.enum(["succeeded", "failed"]) }),
    },
    async ({ params, body }) => {
      const adapter = sandbox();
      const p = await db.payment.findFirst({ where: { id: params.paymentId, provider: "sandbox" }, include: { order: true } });
      if (!p) throw notFound();
      if (p.status !== "CREATED") throw conflict("payment_closed", "This test payment is already finished");
      // Goes through the same signed-webhook path as a real provider.
      const raw = JSON.stringify({ id: `sbx_evt_${randomToken(10)}`, paymentId: p.id, outcome: body.outcome, amountMinor: p.amountMinor, currency: p.currency });
      const result = await adapter.parseWebhook({ headers: { "x-sandbox-signature": signSandbox(svc.env.appSecret, raw) }, rawBody: raw });
      if (result.kind !== "event") throw new HttpError(500, "sandbox_error", "The test payment could not be recorded");
      await applyPaymentEvent(svc, "sandbox", result);
      const base = `${svc.env.PUBLIC_WEB_URL}/${p.order.locale}/order/${p.order.number}?t=${p.order.trackingToken}`;
      return { redirectUrl: body.outcome === "succeeded" ? `${base}&paid=1` : `${base}&cancelled=1` };
    },
  );

  return r;
}
