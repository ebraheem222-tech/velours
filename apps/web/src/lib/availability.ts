import type { Availability } from "./types";

/** Asks for the days on which the kitchen can have the visitor's bag ready. */
export const EARLIEST = "/checkout/availability?fulfillment=PICKUP&days=21";

export const firstOpenDay = (a: Availability): string | null => a.days.find((d) => d.open && d.slots.some((s) => s.available))?.day ?? null;
