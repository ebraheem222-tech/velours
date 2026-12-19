import type { LocalizedText } from "./locales";

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "AWAITING_APPROVAL",
  "CONFIRMED",
  "IN_PRODUCTION",
  "READY",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "PICKED_UP",
  "CANCELLED",
  "PAYMENT_FAILED",
  "EXPIRED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["UNPAID", "PAID", "PARTIALLY_REFUNDED", "REFUNDED", "FAILED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PRODUCTION_STATUSES = ["NOT_STARTED", "BAKING", "FILLING", "DECORATING", "PACKED"] as const;
export type ProductionStatus = (typeof PRODUCTION_STATUSES)[number];

/** Which status changes staff may make by hand. Payment-driven changes happen in the API only. */
export const STAFF_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ["CANCELLED"],
  PAID: ["CONFIRMED", "AWAITING_APPROVAL", "CANCELLED"],
  AWAITING_APPROVAL: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PRODUCTION", "CANCELLED"],
  IN_PRODUCTION: ["READY", "CANCELLED"],
  READY: ["OUT_FOR_DELIVERY", "PICKED_UP", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "READY"],
  DELIVERED: [],
  PICKED_UP: [],
  CANCELLED: [],
  PAYMENT_FAILED: [],
  EXPIRED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return STAFF_TRANSITIONS[from].includes(to);
}

/** The steps a customer sees on the tracking page, in order. */
export const TRACKING_STEPS: OrderStatus[] = ["PAID", "CONFIRMED", "IN_PRODUCTION", "READY", "OUT_FOR_DELIVERY", "DELIVERED"];

export const ORDER_STATUS_NAMES: Record<OrderStatus, LocalizedText> = {
  PENDING_PAYMENT: { en: "Waiting for payment", ar: "بانتظار الدفع", he: "ממתין לתשלום" },
  PAID: { en: "Paid", ar: "مدفوع", he: "שולם" },
  AWAITING_APPROVAL: { en: "Design being reviewed", ar: "التصميم قيد المراجعة", he: "העיצוב בבדיקה" },
  CONFIRMED: { en: "Confirmed", ar: "مؤكد", he: "אושר" },
  IN_PRODUCTION: { en: "Being made", ar: "قيد التحضير", he: "בהכנה" },
  READY: { en: "Ready", ar: "جاهز", he: "מוכן" },
  OUT_FOR_DELIVERY: { en: "Out for delivery", ar: "في الطريق إليك", he: "בדרך אליך" },
  DELIVERED: { en: "Delivered", ar: "تم التوصيل", he: "נמסר" },
  PICKED_UP: { en: "Picked up", ar: "تم الاستلام", he: "נאסף" },
  CANCELLED: { en: "Cancelled", ar: "ملغى", he: "בוטל" },
  PAYMENT_FAILED: { en: "Payment failed", ar: "فشل الدفع", he: "התשלום נכשל" },
  EXPIRED: { en: "Expired before payment", ar: "انتهت المهلة قبل الدفع", he: "פג תוקף לפני תשלום" },
};

/** Statuses that hold a slot in the daily production capacity. */
export const CAPACITY_HOLDING: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "AWAITING_APPROVAL",
  "CONFIRMED",
  "IN_PRODUCTION",
  "READY",
  "OUT_FOR_DELIVERY",
];
