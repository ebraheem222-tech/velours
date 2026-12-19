import { describe, expect, it } from "vitest";
import { DEFAULT_BUILDER_SETTINGS, quoteCake, type BuilderCatalog, type BuilderOption, type CakeConfig } from "./cake-builder";

const t = (en: string) => ({ en, ar: en, he: en });
let n = 0;
function opt(group: BuilderOption["group"], key: string, extra: Partial<BuilderOption> = {}): BuilderOption {
  return {
    id: `o${++n}`,
    group,
    key,
    name: t(key),
    active: true,
    sortOrder: n,
    priceMinor: 0,
    perServingMinor: 0,
    perTierMinor: 0,
    leadTimeHours: 0,
    capacityUnits: 0,
    allergens: [],
    ...extra,
  };
}

/** A small builder: three sizes, a few choices with prices, limits and incompatibilities. */
const catalog: BuilderCatalog = {
  settings: { ...DEFAULT_BUILDER_SETTINGS, basePerServingMinor: 1000, tierStructureMinor: 6000, inscriptionMinor: 1500 },
  options: [
    opt("shape", "round"),
    opt("shape", "heart", { priceMinor: 2000, rules: { maxTiers: 1 } }),
    opt("size", "s15", { size: { diameterCm: 15, servings: 8 } }),
    opt("size", "s20", { size: { diameterCm: 20, servings: 14 } }),
    opt("size", "s25", { size: { diameterCm: 25, servings: 22 } }),
    opt("sponge", "vanilla", { allergens: ["gluten", "eggs", "milk"] }),
    opt("sponge", "pistachio", { perServingMinor: 300, allergens: ["gluten", "eggs", "milk", "tree-nuts"], leadTimeHours: 72 }),
    opt("filling", "ganache", { allergens: ["milk"] }),
    opt("filling", "lemon-curd", { rules: { excludes: ["ganache-frosting"] }, allergens: ["eggs"] }),
    opt("frosting", "buttercream"),
    opt("frosting", "ganache-frosting", { perTierMinor: 1500 }),
    opt("frosting", "mirror", { rules: { shapes: ["round"] }, priceMinor: 4000 }),
    opt("color", "ivory"),
    opt("decorColor", "gold"),
    opt("topping", "macarons", { priceMinor: 2500, capacityUnits: 1 }),
    opt("topping", "flowers", { priceMinor: 3000 }),
    opt("topping", "sprinkles", { priceMinor: 500 }),
    opt("topping", "pearls", { priceMinor: 700 }),
    opt("topping", "leaf", { priceMinor: 900 }),
    opt("topping", "retired", { active: false }),
    opt("fruit", "raspberry", { priceMinor: 1200 }),
    opt("chocolate", "shards", { priceMinor: 800 }),
    opt("candles", "none"),
    opt("occasion", "birthday"),
    opt("packaging", "box"),
  ] as BuilderOption[],
};

const base: CakeConfig = {
  shape: "round",
  size: "s20",
  tiers: 1,
  sponge: "vanilla",
  filling: "ganache",
  frosting: "buttercream",
  color: "ivory",
  decorColor: "gold",
  topping: [],
  fruit: [],
  chocolate: [],
  candles: "none",
  occasion: "birthday",
  packaging: "box",
  inscription: "",
  instructions: "",
};

const quote = (patch: Partial<CakeConfig>) => quoteCake({ ...base, ...patch }, catalog);
const errorCodes = (patch: Partial<CakeConfig>) => {
  const q = quote(patch);
  return q.ok ? [] : q.errors.map((e) => e.code);
};

describe("quoteCake: prices", () => {
  it("prices a one-tier cake from its servings", () => {
    const q = quote({});
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(q.servings).toBe(14);
    expect(q.totalMinor).toBe(14 * 1000);
    expect(q.lines).toHaveLength(1);
  });

  it("adds per-serving, per-tier and fixed prices, tier supports and the inscription", () => {
    // Two tiers: 20 cm bottom (14) + 15 cm top (8) = 22 servings.
    const q = quote({ tiers: 2, sponge: "pistachio", frosting: "ganache-frosting", topping: ["macarons"], inscription: "Happy birthday" });
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(q.servings).toBe(22);
    expect(q.tiers.map((x) => x.diameterCm)).toEqual([20, 15]);
    const expected = 22 * 1000 + 22 * 300 + 2 * 1500 + 2500 + 6000 + 1500;
    expect(q.totalMinor).toBe(expected);
    expect(q.lines.reduce((s, l) => s + l.amountMinor, 0)).toBe(q.totalMinor);
  });

  it("is deterministic and leaves out zero-priced lines", () => {
    const a = quote({ topping: ["sprinkles"] });
    const b = quote({ topping: ["sprinkles"] });
    expect(a).toEqual(b);
    if (!a.ok) return;
    expect(a.lines.every((l) => l.amountMinor !== 0)).toBe(true);
  });

  it("takes the longest lead time and adds a day for each tier above two", () => {
    const one = quote({});
    const pist = quote({ sponge: "pistachio" });
    const three = quote({ size: "s25", tiers: 3 });
    expect(one.ok && one.leadTimeHours).toBe(48);
    expect(pist.ok && pist.leadTimeHours).toBe(72);
    expect(three.ok && three.leadTimeHours).toBe(48 + 24);
  });

  it("merges the allergens of every chosen part", () => {
    const q = quote({ sponge: "pistachio" });
    expect(q.ok && q.allergens).toEqual(expect.arrayContaining(["gluten", "eggs", "milk", "tree-nuts"]));
  });
});

describe("quoteCake: rules", () => {
  it("rejects options that do not exist, are switched off or are in the wrong group", () => {
    expect(errorCodes({ sponge: "chocolate-lava" })).toContain("unknown_option");
    expect(errorCodes({ topping: ["retired"] })).toContain("inactive_option");
    expect(errorCodes({ sponge: "ganache" })).toContain("wrong_group");
  });

  it("limits toppings and rejects duplicates", () => {
    expect(errorCodes({ topping: ["macarons", "flowers", "sprinkles", "pearls", "leaf"] })).toContain("too_many");
    expect(errorCodes({ topping: ["macarons", "macarons"] })).toContain("duplicate");
  });

  it("enforces tier limits, including an option's own maximum", () => {
    expect(errorCodes({ tiers: 5 })).toContain("tiers_out_of_range");
    expect(errorCodes({ shape: "heart", tiers: 2 })).toContain("tiers_out_of_range");
  });

  it("needs a bottom tier big enough for the tiers above it", () => {
    expect(errorCodes({ size: "s15", tiers: 2 })).toContain("size_too_small_for_tiers");
    expect(quote({ size: "s25", tiers: 3 }).ok).toBe(true);
  });

  it("blocks shape-limited finishes and incompatible pairs", () => {
    expect(errorCodes({ shape: "heart", frosting: "mirror" })).toContain("shape_not_allowed");
    expect(errorCodes({ filling: "lemon-curd", frosting: "ganache-frosting" })).toContain("incompatible");
  });

  it("checks the inscription's length and characters", () => {
    expect(errorCodes({ inscription: "x".repeat(41) })).toContain("inscription_too_long");
    expect(errorCodes({ inscription: "<script>" })).toContain("inscription_characters");
    expect(quote({ inscription: "عيد ميلاد سعيد يا سارة" }).ok).toBe(true);
    expect(quote({ inscription: "מזל טוב!" }).ok).toBe(true);
  });

  it("refuses a reference picture when the store does not accept them", () => {
    const q = quoteCake({ ...base, referenceImageId: "m1" }, { ...catalog, settings: { ...catalog.settings, allowReferenceImage: false } });
    expect(q.ok ? [] : q.errors.map((e) => e.code)).toContain("reference_not_allowed");
  });
});
