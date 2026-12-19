import { direction, formatMoney, isLocale, pickText, type Currency, type Locale, type LocalizedText } from "@velours/shared";

/**
 * Message wording. Each template returns subject, plain text and simple HTML for one language.
 * Values are escaped; nothing from the customer is ever inserted as HTML.
 */
type Vars = Record<string, unknown>;

export const TEMPLATES = [
  "order_received",
  "order_status",
  "payment_failed",
  "design_decision",
  "password_reset",
  "newsletter_confirm",
  "inquiry_received",
  "owner_new_order",
  "owner_message",
  "gift_card",
  "order_message",
  "campaign",
] as const;
export type TemplateName = (typeof TEMPLATES)[number];

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const T = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

const COPY: Record<TemplateName, { subject: LocalizedText; lines: LocalizedText[] }> = {
  order_received: {
    subject: T("We have your order {number}", "وصلنا طلبك {number}", "קיבלנו את הזמנה {number}"),
    lines: [
      T("Thank you, {name}.", "شكرًا لك يا {name}.", "תודה, {name}."),
      T(
        "Order {number} is confirmed for {day}, {slot}. Total paid: {total}.",
        "الطلب {number} مؤكد ليوم {day}، {slot}. المبلغ المدفوع: {total}.",
        "הזמנה {number} מאושרת ליום {day}, {slot}. סכום ששולם: {total}.",
      ),
      T("Follow your order here: {link}", "تابع طلبك من هنا: {link}", "אפשר לעקוב אחרי ההזמנה כאן: {link}"),
    ],
  },
  order_status: {
    subject: T("Order {number}: {status}", "الطلب {number}: {status}", "הזמנה {number}: {status}"),
    lines: [
      T("Your order {number} is now: {status}.", "حالة طلبك {number} الآن: {status}.", "הזמנה {number} כעת: {status}."),
      T("Details: {link}", "التفاصيل: {link}", "פרטים: {link}"),
    ],
  },
  payment_failed: {
    subject: T("Payment for order {number} did not go through", "لم يكتمل الدفع للطلب {number}", "התשלום להזמנה {number} לא עבר"),
    lines: [
      T(
        "The payment was not completed. Your order is held until {expires}. You can try again here: {link}",
        "لم يكتمل الدفع. طلبك محجوز حتى {expires}. يمكنك المحاولة مجددًا من هنا: {link}",
        "התשלום לא הושלם. ההזמנה שמורה עד {expires}. אפשר לנסות שוב כאן: {link}",
      ),
    ],
  },
  design_decision: {
    subject: T("Your custom cake design, order {number}", "تصميم كعكتك، الطلب {number}", "עיצוב העוגה שלך, הזמנה {number}"),
    lines: [T("{decision}", "{decision}", "{decision}"), T("{note}", "{note}", "{note}"), T("Details: {link}", "التفاصيل: {link}", "פרטים: {link}")],
  },
  password_reset: {
    subject: T("Reset your password", "إعادة تعيين كلمة المرور", "איפוס סיסמה"),
    lines: [
      T(
        "Use this link within one hour to choose a new password: {link}",
        "استخدم هذا الرابط خلال ساعة لاختيار كلمة مرور جديدة: {link}",
        "השתמשו בקישור הזה תוך שעה כדי לבחור סיסמה חדשה: {link}",
      ),
      T("If you did not ask for this, ignore this email.", "إن لم تطلب ذلك، تجاهل هذه الرسالة.", "אם לא ביקשתם זאת, התעלמו מהמייל."),
    ],
  },
  newsletter_confirm: {
    subject: T("Confirm your subscription", "أكّد اشتراكك", "אשרו את ההרשמה"),
    lines: [T("Confirm with this link: {link}", "أكّد من خلال هذا الرابط: {link}", "אשרו בקישור הזה: {link}")],
  },
  inquiry_received: {
    subject: T("We received your event request", "وصلنا طلب المناسبة", "קיבלנו את בקשת האירוע"),
    lines: [
      T(
        "Thank you, {name}. We will reply within two working days about {day}.",
        "شكرًا لك يا {name}. سنرد خلال يومي عمل بخصوص {day}.",
        "תודה, {name}. נחזור אליכם תוך שני ימי עבודה לגבי {day}.",
      ),
    ],
  },
  owner_new_order: {
    subject: T("New order {number} for {day}", "طلب جديد {number} ليوم {day}", "הזמנה חדשה {number} ליום {day}"),
    lines: [T("{name}, {total}. Open: {link}", "{name}، {total}. افتح: {link}", "{name}, {total}. פתיחה: {link}")],
  },
  owner_message: {
    subject: T("{subject}", "{subject}", "{subject}"),
    lines: [T("{body}", "{body}", "{body}")],
  },
  gift_card: {
    subject: T("A {store} gift card for you", "بطاقة هدية من {store} لك", "כרטיס מתנה מ{store} בשבילך"),
    lines: [
      T("{from} sent you a gift card worth {amount}.", "أرسل لك {from} بطاقة هدية بقيمة {amount}.", "{from} שלח/ה לך כרטיס מתנה בשווי {amount}."),
      T("Your code: {code}", "رمزك: {code}", "הקוד שלך: {code}"),
      T("{message}", "{message}", "{message}"),
    ],
  },
  order_message: {
    subject: T("About your order {number}", "بخصوص طلبك {number}", "לגבי ההזמנה שלך {number}"),
    lines: [T("{body}", "{body}", "{body}"), T("Details: {link}", "التفاصيل: {link}", "פרטים: {link}")],
  },
  campaign: {
    subject: T("{subject}", "{subject}", "{subject}"),
    lines: [
      T("{body}", "{body}", "{body}"),
      T("To stop receiving these emails: {unsubscribe}", "لإيقاف هذه الرسائل: {unsubscribe}", "להפסקת קבלת המיילים האלה: {unsubscribe}"),
    ],
  },
};

function fill(text: string, vars: Vars, locale: Locale): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    if (v && typeof v === "object" && "minor" in (v as object)) {
      const m = v as { minor: number; currency: Currency };
      return formatMoney(m.minor, m.currency, locale);
    }
    if (v && typeof v === "object") return pickText(v as LocalizedText, locale);
    return String(v ?? "");
  });
}

export function render(template: TemplateName, localeRaw: string, vars: Vars, storeName: string) {
  const locale: Locale = isLocale(localeRaw) ? localeRaw : "en";
  const copy = COPY[template];
  vars = { store: storeName, ...vars };
  const subject = fill(pickText(copy.subject, locale), vars, locale);
  const lines = copy.lines.map((l) => fill(pickText(l, locale), vars, locale)).filter((l) => l.trim().length > 0);
  const text = `${lines.join("\n\n")}\n\n${storeName}`;
  const dir = direction(locale);
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#f6f1ea;font-family:Arial,sans-serif;color:#2b1712">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;text-align:${dir === "rtl" ? "right" : "left"}">
<p style="font-size:22px;margin:0 0 24px">${esc(storeName)}</p>
${lines.map((l) => `<p style="font-size:16px;line-height:1.6;margin:0 0 16px">${esc(l).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#8a565b">$1</a>')}</p>`).join("\n")}
</div></body></html>`;
  return { subject, text, html };
}
