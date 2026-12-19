import {
  addDays,
  CAPACITY_HOLDING,
  hoursUntil,
  weekdayOf,
  zonedParts,
  type DayKey,
  type HoursSettings,
  type LocalizedText,
} from "@velours/shared";
import type { Services } from "../../lib/context";
import type { Db, Tx } from "../../lib/db";
import { getSetting } from "../../lib/settings";

/**
 * Production capacity. Every product uses some "capacity units" (a small cake 1, a tiered wedding
 * cake many). Each day has a limit (default, per weekday, or a day override). Orders that are paid
 * or still within their payment window hold units; expired unpaid orders release them.
 */
export function capacityFor(day: DayKey, hours: HoursSettings, override?: { isClosed: boolean; capacityUnits: number | null } | null) {
  const weekday = weekdayOf(day);
  const weekly = hours.weekly.find((w) => w.weekday === weekday);
  if (override?.isClosed) return { closed: true, reason: "closed_day" as const, units: 0 };
  if (!override && weekly?.closed) return { closed: true, reason: "closed_weekday" as const, units: 0 };
  const units = override?.capacityUnits ?? hours.capacityByWeekday?.[weekday] ?? hours.defaultCapacityUnits;
  return { closed: units <= 0, reason: units <= 0 ? ("no_capacity" as const) : null, units };
}

function holdingWhere(day: DayKey, now: Date) {
  return {
    day,
    status: { in: [...CAPACITY_HOLDING] },
    NOT: { status: "PENDING_PAYMENT" as const, expiresAt: { lt: now } },
  };
}

export async function usedUnits(db: Db | Tx, day: DayKey, now: Date): Promise<number> {
  const r = await db.order.aggregate({ where: holdingWhere(day, now), _sum: { capacityUnits: true } });
  return r._sum.capacityUnits ?? 0;
}

export async function ordersInSlot(db: Db | Tx, day: DayKey, slotKey: string, now: Date): Promise<number> {
  return db.order.count({ where: { ...holdingWhere(day, now), slotKey } });
}

export interface SlotAvailability {
  key: string;
  label: LocalizedText;
  start: string;
  end: string;
  available: boolean;
  reason: "lead_time" | "full" | null;
}

export interface DayAvailability {
  day: DayKey;
  open: boolean;
  reason: "closed_day" | "closed_weekday" | "no_capacity" | "full" | "lead_time" | "no_slots" | null;
  remainingUnits: number;
  slots: SlotAvailability[];
}

export async function availability(
  svc: Services,
  opts: { units: number; leadHours: number; fulfillment: "DELIVERY" | "PICKUP"; from?: DayKey; days?: number },
): Promise<DayAvailability[]> {
  const db = svc.db;
  const [store, hours] = await Promise.all([getSetting(db, "store"), getSetting(db, "hours")]);
  const now = svc.now();
  const today = zonedParts(now, store.timezone).day;
  const start = opts.from && opts.from > today ? opts.from : today;
  const count = Math.min(opts.days ?? 42, hours.bookingWindowDays);
  const last = addDays(today, hours.bookingWindowDays);
  const days: DayKey[] = [];
  for (let i = 0; i < count; i++) {
    const d = addDays(start, i);
    if (d > last) break;
    days.push(d);
  }
  if (days.length === 0) return [];

  const [overrides, slots, held] = await Promise.all([
    db.dayOverride.findMany({ where: { day: { in: days } } }),
    db.timeSlot.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    db.order.groupBy({
      by: ["day", "slotKey"],
      where: {
        day: { in: days },
        status: { in: [...CAPACITY_HOLDING] },
        NOT: { status: "PENDING_PAYMENT", expiresAt: { lt: now } },
      },
      _sum: { capacityUnits: true },
      _count: { _all: true },
    }),
  ]);
  const overrideByDay = new Map(overrides.map((o) => [o.day, o]));

  return days.map((day) => {
    const cap = capacityFor(day, hours, overrideByDay.get(day));
    const dayHeld = held.filter((h) => h.day === day);
    const used = dayHeld.reduce((s, h) => s + (h._sum.capacityUnits ?? 0), 0);
    const remaining = Math.max(0, cap.units - used);
    const weekday = weekdayOf(day);
    const slotList: SlotAvailability[] = slots
      .filter((s) => s.weekdays.includes(weekday) && (s.fulfillment === "BOTH" || s.fulfillment === opts.fulfillment))
      .map((s) => {
        const leadOk = hoursUntil(now, day, s.start, store.timezone) >= opts.leadHours;
        const inSlot = dayHeld.find((h) => h.slotKey === s.key)?._count._all ?? 0;
        const full = s.maxOrders !== null && inSlot >= s.maxOrders;
        return {
          key: s.key,
          label: s.label as LocalizedText,
          start: s.start,
          end: s.end,
          available: leadOk && !full,
          reason: !leadOk ? ("lead_time" as const) : full ? ("full" as const) : null,
        };
      });
    let reason: DayAvailability["reason"] = cap.reason;
    if (!reason && remaining < opts.units) reason = "full";
    if (!reason && slotList.length === 0) reason = "no_slots";
    if (!reason && !slotList.some((s) => s.available)) reason = slotList.every((s) => s.reason === "lead_time") ? "lead_time" : "full";
    return { day, open: reason === null, reason, remainingUnits: remaining, slots: slotList };
  });
}
