import nodemailer, { type Transporter } from "nodemailer";
import { pickText } from "@velours/shared";
import type { Services } from "../../lib/context";
import type { Db, Tx } from "../../lib/db";
import { getContent } from "../content/service";
import type { SiteDoc } from "@velours/shared";
import { render, type TemplateName } from "./templates";

/**
 * Messages are written to the outbox table inside the same transaction as the change that causes
 * them, then sent by the worker. Without an email provider configured, development marks them as
 * "sent to the development outbox" (readable in the admin), and production marks them SKIPPED so
 * the merchant sees that email is not connected yet.
 */
export async function queueMessage(
  db: Db | Tx,
  msg: { channel: "EMAIL" | "SMS"; to: string; template: TemplateName; locale: string; payload: Record<string, unknown>; delayMs?: number },
) {
  return db.outboxMessage.create({
    data: {
      channel: msg.channel,
      to: msg.to,
      template: msg.template,
      locale: msg.locale,
      payload: msg.payload as never,
      sendAfter: new Date(Date.now() + (msg.delayMs ?? 0)),
    },
  });
}

let transporter: Transporter | null = null;

async function sendEmail(svc: Services, to: string, subject: string, text: string, html: string) {
  if (!svc.env.SMTP_URL) return svc.env.isProduction ? "skipped" : "dev";
  transporter ??= nodemailer.createTransport(svc.env.SMTP_URL);
  await transporter.sendMail({ from: svc.env.MAIL_FROM, to, subject, text, html });
  return "sent";
}

async function sendSms(svc: Services, to: string, text: string) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = svc.env;
  if (!sid || !token || !from) return svc.env.isProduction ? "skipped" : "dev";
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Body: text }).toString(),
  });
  if (!res.ok) throw new Error(`Twilio refused the message (${res.status})`);
  return "sent";
}

export async function flushOutbox(svc: Services, limit = 25) {
  const due = await svc.db.outboxMessage.findMany({
    where: { status: "PENDING", sendAfter: { lte: svc.now() } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  if (due.length === 0) return 0;
  const site = await getContent<SiteDoc>(svc.db, "site");
  for (const m of due) {
    // Claim the message so two workers never send it twice.
    const claimed = await svc.db.outboxMessage.updateMany({
      where: { id: m.id, status: "PENDING" },
      data: { status: "SENDING", attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;
    const storeName = pickText(site.storeName, m.locale as "ar") || "Velours";
    try {
      const content = render(m.template as TemplateName, m.locale, m.payload as Record<string, unknown>, storeName);
      const result =
        m.channel === "SMS"
          ? await sendSms(svc, m.to, `${content.subject}\n${content.text}`)
          : await sendEmail(svc, m.to, content.subject, content.text, content.html);
      await svc.db.outboxMessage.update({
        where: { id: m.id },
        data: {
          status: result === "skipped" ? "SKIPPED" : "SENT",
          subject: content.subject,
          sentAt: result === "skipped" ? null : svc.now(),
          lastError:
            result === "skipped"
              ? `No ${m.channel === "SMS" ? "SMS" : "email"} provider is connected`
              : result === "dev"
                ? "Development: kept in the outbox, not delivered"
                : null,
        },
      });
    } catch (err) {
      const failed = m.attempts + 1 >= 5;
      await svc.db.outboxMessage.update({
        where: { id: m.id },
        data: {
          status: failed ? "FAILED" : "PENDING",
          lastError: String((err as Error).message).slice(0, 500),
          sendAfter: new Date(svc.now().getTime() + 2 ** (m.attempts + 1) * 30_000),
        },
      });
      svc.logger.warn({ err, outboxId: m.id }, "message send failed");
    }
  }
  return due.length;
}
