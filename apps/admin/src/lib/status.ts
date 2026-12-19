import type { OrderStatus } from "@velours/shared";

/** How each order status reads at a glance. */
export function statusTone(s: OrderStatus | string): "ok" | "warn" | "bad" | "info" | "ink" | undefined {
  switch (s) {
    case "AWAITING_APPROVAL":
    case "PENDING_PAYMENT":
      return "warn";
    case "PAID":
    case "CONFIRMED":
    case "IN_PRODUCTION":
      return "info";
    case "READY":
    case "OUT_FOR_DELIVERY":
      return "ink";
    case "DELIVERED":
    case "PICKED_UP":
      return "ok";
    case "CANCELLED":
    case "PAYMENT_FAILED":
    case "REFUNDED":
      return "bad";
    default:
      return undefined;
  }
}
