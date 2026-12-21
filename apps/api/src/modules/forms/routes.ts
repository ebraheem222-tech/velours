import { Router } from "express";
import { z } from "zod";
import { contactSchema, emailSchema, inquirySchema, newsletterSchema } from "@velours/shared";
import type { Request } from "express";
import type { Services } from "../../lib/context";
import { shieldOf } from "../../lib/shield";
import { safeEqual } from "../../lib/crypto";
import { badRequest } from "../../lib/errors";
import { ok, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { newsletterToken, subscribeNewsletter } from "../account/routes";
import { queueMessage } from "../notifications/outbox";

export function formRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  const caught = async (req: Request) => {
    await shieldOf(svc).strike(req, "honeypot");
    return ok;
  };
  const tellOwner = async (subject: string, body: string) => {
    const n = await getSetting(db, "notifications");
    if (!n.ownerEmail) return;
    await queueMessage(db, { channel: "EMAIL", to: n.ownerEmail, template: "owner_message", locale: "en", payload: { subject, body } });
  };

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/newsletter", summary: "Subscribe (a confirmation email is sent first)", tags: ["Forms"], limit: "forms", body: newsletterSchema },
    async ({ req, body }) => {
      // Bots fill the hidden field; they get the same answer, nothing is stored, and their address earns points.
      if (body.website) return caught(req);
      await subscribeNewsletter(svc, body.email, body.locale, "form");
      return ok;
    },
  );

  const tokenBody = z.object({ email: emailSchema, token: z.string().min(10).max(64) });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/newsletter/confirm", summary: "Confirm a subscription from the email link", tags: ["Forms"], limit: "forms", body: tokenBody },
    async ({ body }) => {
      if (!safeEqual(body.token, newsletterToken(svc.env.appSecret, body.email))) throw badRequest("link_invalid", "This link is not valid");
      const n = await db.newsletterSubscriber.updateMany({
        where: { email: body.email, status: { not: "ACTIVE" } },
        data: { status: "ACTIVE", confirmedAt: svc.now(), unsubscribedAt: null },
      });
      return { ok: true, changed: n.count > 0 };
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/newsletter/unsubscribe", summary: "Leave the newsletter", tags: ["Forms"], limit: "forms", body: tokenBody },
    async ({ body }) => {
      if (!safeEqual(body.token, newsletterToken(svc.env.appSecret, body.email))) throw badRequest("link_invalid", "This link is not valid");
      await db.newsletterSubscriber.updateMany({ where: { email: body.email }, data: { status: "UNSUBSCRIBED", unsubscribedAt: svc.now() } });
      await db.user.updateMany({ where: { email: body.email }, data: { marketingOptIn: false } });
      return ok;
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/contact", summary: "Send a message to the patisserie", tags: ["Forms"], limit: "forms", body: contactSchema, status: 201 },
    async ({ req, body }) => {
      if (body.website) return caught(req);
      await db.contactMessage.create({ data: { name: body.name, email: body.email, phone: body.phone || null, subject: body.subject, message: body.message } });
      await tellOwner(`Contact form: ${body.subject}`, `${body.name} <${body.email}>\n\n${body.message}`);
      void svc.jobs.enqueue("outbox:flush");
      return ok;
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/inquiries", summary: "Ask about a wedding, event or corporate order", tags: ["Forms"], limit: "forms", body: inquirySchema, status: 201 },
    async ({ req, body }) => {
      if (body.website) return caught(req);
      await db.inquiry.create({
        data: {
          kind: body.kind,
          name: body.name,
          email: body.email,
          phone: body.phone,
          eventDate: body.eventDate,
          guests: body.guests,
          budget: body.budget || null,
          venue: body.venue || null,
          message: body.message,
        },
      });
      await queueMessage(db, { channel: "EMAIL", to: body.email, template: "inquiry_received", locale: req.ctx.locale, payload: { name: body.name, day: body.eventDate } });
      await tellOwner(`${body.kind} request for ${body.eventDate} (${body.guests} guests)`, `${body.name} <${body.email}> ${body.phone}\n\n${body.message}`);
      void svc.jobs.enqueue("outbox:flush");
      return ok;
    },
  );

  return r;
}
