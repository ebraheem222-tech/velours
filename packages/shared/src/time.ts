/**
 * Date helpers that work in the store's own time zone. A "day key" is the calendar date in that
 * zone, written YYYY-MM-DD. Production capacity, closed days and delivery slots all use day keys.
 */
export type DayKey = string;

const partsCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    partsCache.set(timeZone, f);
  }
  return f;
}

export interface ZonedParts {
  day: DayKey;
  hour: number;
  minute: number;
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: WEEKDAYS.indexOf(parts.weekday ?? "Sun"),
  };
}

export function isDayKey(v: unknown): v is DayKey {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export function addDays(day: DayKey, n: number): DayKey {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekdayOf(day: DayKey): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

export function compareDays(a: DayKey, b: DayKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Minutes since midnight from "HH:MM". */
export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * The instant at which a given local day and time happen in a time zone. Works by guessing and
 * correcting with the zone's offset, which handles daylight saving changes.
 */
export function zonedInstant(day: DayKey, hhmm: string, timeZone: string): Date {
  const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
  const target = minutesOf(hhmm);
  let guess = Date.UTC(y, mo - 1, d, Math.floor(target / 60), target % 60);
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    const gotDay = p.day;
    const dayDiff = gotDay === day ? 0 : gotDay < day ? 1 : -1;
    const diff = dayDiff * 1440 + (target - (p.hour * 60 + p.minute));
    if (diff === 0) break;
    guess += diff * 60_000;
  }
  return new Date(guess);
}

/** Whole hours between now and a local day and time in the store's zone. */
export function hoursUntil(now: Date, day: DayKey, hhmm: string, timeZone: string): number {
  return (zonedInstant(day, hhmm, timeZone).getTime() - now.getTime()) / 3_600_000;
}
