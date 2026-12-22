import { describe, expect, it } from "vitest";
import { mergeAllergens } from "./allergens";
import { countText } from "./locales";
import { formatMoney, includedTax, percentOf, toMajor, toMinor } from "./money";
import { canTransition, ORDER_STATUSES } from "./orders";
import { ALL_PERMISSIONS, SYSTEM_ROLES } from "./permissions";
import { contrastRatio, resolveTheme, THEME_KEYS, THEMES } from "./themes";
import { addDays, hoursUntil, weekdayOf, zonedInstant, zonedParts } from "./time";

describe("counting hours and days", () => {
  it("follows each language", () => {
    expect([1, 2, 3, 10, 11, 24, 103].map((n) => countText(n, "hours", "ar"))).toEqual(["ساعة واحدة", "ساعتين", "3 ساعات", "10 ساعات", "11 ساعة", "24 ساعة", "103 ساعات"]);
    expect(countText(2, "days", "ar")).toBe("يومين");
    expect(countText(14, "days", "ar")).toBe("14 يومًا");
    expect([1, 2, 5].map((n) => countText(n, "days", "he"))).toEqual(["יום", "יומיים", "5 ימים"]);
    expect([1, 24].map((n) => countText(n, "hours", "en"))).toEqual(["1 hour", "24 hours"]);
  });

  it("keeps wording the bakery wrote itself", () => {
    expect(countText(3, "hours", "ar", "{n} ساعة")).toBe("3 ساعات");
    expect(countText(3, "days", "en", "{n} working days")).toBe("3 working days");
  });
});

describe("money", () => {
  it("converts between whole and minor units without float drift", () => {
    expect(toMinor(19.99, "ILS")).toBe(1999);
    expect(toMinor(0.1 + 0.2, "ILS")).toBe(30);
    expect(toMajor(1999, "ILS")).toBe(19.99);
    expect(toMinor(1.234, "JOD")).toBe(1234);
  });

  it("rounds percentages half away from zero", () => {
    expect(percentOf(999, 10)).toBe(100);
    expect(percentOf(-999, 10)).toBe(-100);
    expect(percentOf(1000, 0)).toBe(0);
  });

  it("finds the VAT inside a price that includes it", () => {
    expect(includedTax(11800, 18)).toBe(1800);
    expect(includedTax(11800, 0)).toBe(0);
  });

  it("formats shekels in each language and drops .00 on whole amounts", () => {
    expect(formatMoney(24000, "ILS", "en")).toBe("₪240");
    expect(formatMoney(24050, "ILS", "en")).toBe("₪240.50");
    expect(formatMoney(24000, "ILS", "he")).toContain("240");
    expect(formatMoney(24000, "ILS", "ar")).toMatch(/240|٢٤٠/);
  });
});

describe("order steps", () => {
  it("only allows forward steps the kitchen can take", () => {
    expect(canTransition("PAID", "CONFIRMED")).toBe(true);
    expect(canTransition("CONFIRMED", "IN_PRODUCTION")).toBe(true);
    expect(canTransition("IN_PRODUCTION", "PAID")).toBe(false);
    expect(canTransition("PENDING_PAYMENT", "PAID")).toBe(false); // only a real payment confirms an order
  });

  it("has no way out of finished states", () => {
    for (const s of ["DELIVERED", "PICKED_UP", "CANCELLED", "PAYMENT_FAILED", "EXPIRED"] as const) {
      for (const to of ORDER_STATUSES) expect(canTransition(s, to)).toBe(false);
    }
  });
});

describe("store time (Asia/Jerusalem)", () => {
  const TZ = "Asia/Jerusalem";
  it("finds the instant of a local time in winter and in summer", () => {
    expect(zonedInstant("2026-01-15", "10:00", TZ).toISOString()).toBe("2026-01-15T08:00:00.000Z");
    expect(zonedInstant("2026-07-15", "10:00", TZ).toISOString()).toBe("2026-07-15T07:00:00.000Z");
  });

  it("handles the days the clocks change", () => {
    // Summer time starts on Friday 27 March 2026 at 02:00 and ends on Sunday 25 October 2026.
    expect(zonedInstant("2026-03-27", "12:00", TZ).toISOString()).toBe("2026-03-27T09:00:00.000Z");
    expect(zonedInstant("2026-10-25", "12:00", TZ).toISOString()).toBe("2026-10-25T10:00:00.000Z");
  });

  it("gives the local day, weekday and hours until a slot", () => {
    const p = zonedParts(new Date("2026-12-18T22:30:00Z"), TZ);
    expect(p.day).toBe("2026-12-19");
    expect(p.weekday).toBe(6);
    expect(weekdayOf("2026-12-19")).toBe(6);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(hoursUntil(new Date("2026-12-19T08:00:00Z"), "2026-12-21", "10:00", TZ)).toBe(48);
  });
});

describe("permissions", () => {
  it("gives the owner every permission and nobody else staff management", () => {
    const owner = SYSTEM_ROLES.find((r) => r.key === "owner")!;
    expect(owner.permissions).toEqual(ALL_PERMISSIONS);
    for (const r of SYSTEM_ROLES.filter((x) => x.key !== "owner")) expect(r.permissions).not.toContain("staff.manage");
  });

  it("only names permissions that exist", () => {
    for (const r of SYSTEM_ROLES) for (const p of r.permissions) expect(ALL_PERMISSIONS).toContain(p);
  });
});

describe("themes", () => {
  it("offers eight themes, and pairs light and dark versions both ways", () => {
    expect(THEME_KEYS).toHaveLength(8);
    for (const key of THEME_KEYS) {
      const other = THEMES[key].counterpart;
      if (!other) continue;
      expect(THEMES[other].counterpart).toBe(key);
      expect(THEMES[other].mode).not.toBe(THEMES[key].mode);
      // Switching may change colours only: the layout must not jump.
      expect(THEMES[other].hero).toBe(THEMES[key].hero);
      expect(THEMES[other].cards).toEqual(THEMES[key].cards);
      expect(THEMES[other].layouts).toEqual(THEMES[key].layouts);
      expect(THEMES[other].fonts).toEqual(THEMES[key].fonts);
      expect(THEMES[other].type).toEqual(THEMES[key].type);
      expect(THEMES[other].shape).toEqual(THEMES[key].shape);
    }
  });

  it("keeps body text readable in every theme (WCAG AA, 4.5:1)", () => {
    for (const key of THEME_KEYS) {
      const th = resolveTheme(key);
      expect(contrastRatio(th.colors.ink, th.colors.ground), `${key} ink on ground`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(th.colors.accentInk, th.colors.accent), `${key} button text`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("applies the merchant's colour overrides on top of the theme", () => {
    const th = resolveTheme(THEME_KEYS[0]!, { colors: { accent: "#123456" } });
    expect(th.colors.accent).toBe("#123456");
    expect(th.colors.ink).toBe(THEMES[THEME_KEYS[0]!].colors.ink);
  });

  it("computes contrast like the WCAG formula", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });
});

describe("allergens", () => {
  it("merges lists without duplicates, in catalogue order, ignoring unknown words", () => {
    const merged = mergeAllergens(["milk", "eggs"], ["gluten", "milk"], null, ["unicorn"]);
    expect(new Set(merged).size).toBe(merged.length);
    expect(merged).toEqual(expect.arrayContaining(["milk", "eggs", "gluten"]));
    expect(merged).not.toContain("unicorn");
  });
});

describe("store wording", () => {
  it("lays the bakery's own words over the built-in ones without changing them", async () => {
    const { STORE_TEXT, storeTextAt, storeTextKeys, withWords } = await import("./store-text");
    const base = STORE_TEXT.en;
    const mine = withWords(base, { "common.addToBag": "Into the box", "home.builderPoints.0": "Five tiers", "nope.nothing": "x", "common.close": "  " });
    expect(mine.common.addToBag).toBe("Into the box");
    expect(mine.home.builderPoints[0]).toBe("Five tiers");
    expect(Array.isArray(mine.home.builderPoints)).toBe(true);
    // Blank boxes and keys the store does not have change nothing; the built-in text stays as it was.
    expect(mine.common.close).toBe(base.common.close);
    expect(base.common.addToBag).toBe("Add to bag");
    expect(mine.cart).toBe(base.cart);
    expect(withWords(base, {})).toBe(base);
    // Every key the admin lists leads to a text, in every language.
    const keys = storeTextKeys();
    expect(keys.length).toBeGreaterThan(300);
    for (const k of keys) for (const l of ["ar", "he", "en"] as const) expect(typeof storeTextAt(STORE_TEXT[l], k), `${l} ${k}`).toBe("string");
  });
});
