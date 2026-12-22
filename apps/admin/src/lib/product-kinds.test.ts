import { anatomySchema } from "@velours/shared";
import { describe, expect, it } from "vitest";
import { EMPTY, missing, newOption, newVariant, pickForm, priceFrom, toBody, uploadId, type Form, type Picture } from "./product-form";
import {
  addPicture,
  amountName,
  amountOf,
  anatomyOf,
  asInside,
  asMain,
  BASES,
  categoriesFor,
  COATS,
  easyKind,
  FILLINGS,
  fillPlaces,
  fillPrices,
  freeKey,
  isAutoName,
  makeVariant,
  PLAIN,
  READY,
  READY_GROUPS,
  recipeAllergens,
  recipeOf,
  SERVED,
  servedKeys,
  servedText,
  toggleAmount,
  TOPPINGS,
  typedAmount,
  usualCategory,
  wayOf,
  WAYS,
  writeOver,
  type Kind,
  type Recipe,
} from "./product-kinds";

const form = (f: Partial<Form>): Form => ({ ...EMPTY, ...f });

describe("sizes, trays and boxes", () => {
  it("reads back every amount it names", () => {
    for (const way of ["sizes", "boxes", "trays", "weight", "sml"] as const)
      for (const n of [...READY[way], ...(way === "sml" ? [] : [1, 2, 3, 11, 100]), ...(way === "weight" ? [1250, 1500] : [])]) {
        const v = makeVariant(way, n);
        expect(amountOf(way, v), `${way} ${n}`).toBe(n);
        expect(isAutoName(way, v)).toBe(true);
      }
  });

  it("counts pieces as Arabic does", () => {
    expect(amountName("trays", 24).ar).toBe("صينية 24 قطعة");
    expect(amountName("trays", 2).ar).toBe("صينية قطعتين");
    expect(amountName("boxes", 1).ar).toBe("قطعة واحدة");
    expect(amountName("boxes", 2).ar).toBe("علبة قطعتين");
    expect(amountName("boxes", 6).ar).toBe("علبة 6 قطع");
    expect(amountName("boxes", 103).ar).toBe("علبة 103 قطع");
    expect(amountName("weight", 1500).ar).toBe("1.5 كغ");
  });

  it("puts sizes in from small to large and leaves the ones named by hand alone", () => {
    const own = newVariant({ name: { ar: "قالب العيلة" }, priceMinor: 9000 });
    let list = toggleAmount("sizes", [own], 24);
    list = toggleAmount("sizes", list, 16);
    expect(list.map((v) => v.diameterCm)).toEqual([16, 24, null]);
    expect(toggleAmount("sizes", list, 16).map((v) => v.diameterCm)).toEqual([24, null]);
  });

  it("knows how a product is sold", () => {
    expect(wayOf("cake", [])).toBe("one");
    expect(wayOf("cake", [makeVariant("sizes", 20)])).toBe("sizes");
    expect(wayOf("cake", [makeVariant("weight", 500)])).toBe("weight");
    expect(wayOf("appetizer", [makeVariant("trays", 24)])).toBe("trays");
    expect(wayOf("appetizer", [makeVariant("boxes", 6)])).toBe("boxes");
    expect(wayOf("gift", [makeVariant("sml", 2)])).toBe("sml");
    // Named by hand: the kind's usual way, with the names kept.
    expect(wayOf("appetizer", [newVariant({ name: { ar: "للعزومة" } })])).toBe("trays");
    expect(isAutoName("sizes", newVariant({ name: { ar: "كبيرة" }, diameterCm: 20 }))).toBe(false);
  });

  it("works out the other prices from the first, and never touches one that is there", () => {
    const list = [16, 20, 24].map((n) => makeVariant("sizes", n));
    expect(fillPrices("sizes", list)).toEqual(list);
    list[0]!.priceMinor = 20000;
    const filled = fillPrices("sizes", list).map((v) => v.priceMinor);
    expect(filled[0]).toBe(20000);
    expect(filled[1]).toBeGreaterThan(27000);
    expect(filled[1]).toBeLessThan(31000);
    expect(filled[2]).toBeGreaterThan(filled[1]!);
    expect(filled.every((p) => p % 500 === 0)).toBe(true);
    expect(fillPrices("sizes", [{ ...list[0]! }, { ...list[1]!, priceMinor: 99900 }])[1]!.priceMinor).toBe(99900);
    const trays = [48, 12].map((n) => makeVariant("trays", n));
    trays[0]!.priceMinor = 20000;
    expect(fillPrices("trays", trays)[1]!.priceMinor).toBeLessThan(7000);
  });

  it("never makes a bigger amount dearer by the piece, or a smaller one cheaper", () => {
    for (const way of ["boxes", "trays", "weight"] as const)
      for (const start of [600, 1200, 2400, 3500, 9500, 10_000, 30_000])
        for (const n0 of READY[way]) {
          const list = READY[way].map((n) => ({ ...makeVariant(way, n), priceMinor: n === n0 ? start : 0 }));
          const each = fillPrices(way, list).map((v, i) => v.priceMinor / READY[way][i]!);
          // READY goes from small to large.
          each.forEach((x, i) => i > 0 && expect(x, `${way} ${start} for ${n0}`).toBeLessThanOrEqual(each[i - 1]! + 1e-9));
        }
  });

  it("reads an amount typed by hand, small weights as kilos", () => {
    expect(typedAmount("weight", "1.5")).toBe(1500);
    expect(typedAmount("weight", "3")).toBe(3000);
    expect(typedAmount("weight", "750")).toBe(750);
    expect(typedAmount("boxes", "10")).toBe(10);
    for (const bad of ["", "0", "-4", "x", "100000"]) expect(typedAmount("boxes", bad), bad).toBeNull();
    // What was added is found again by its name.
    for (const n of [1.25, 1.255, 2.5]) expect(amountOf("weight", makeVariant("weight", typedAmount("weight", String(n))!))).toBe(typedAmount("weight", String(n)));
  });


  it("offers ways for every kind, starting with the usual one", () => {
    expect(WAYS.cake[0]).toBe("sizes");
    expect(WAYS.appetizer[0]).toBe("trays");
    expect(WAYS.gift[0]).toBe("one");
  });
});

describe("what is inside a cake", () => {
  it("puts sponge between the fillings, and biscuit only below", () => {
    expect(anatomyOf({ ...PLAIN, base: "vanilla", fillings: ["cream", "strawberries"] })!.layers.map((l) => l.kind)).toEqual(["sponge", "cream", "sponge", "fruit", "sponge"]);
    expect(anatomyOf({ ...PLAIN, base: "biscuit", fillings: ["cheesecake"] })!.layers.map((l) => l.kind)).toEqual(["crust", "cheesecake"]);
    expect(anatomyOf(PLAIN)).toBeNull();
  });

  it("makes layers the store accepts, and finds the same choices again in them", () => {
    for (const base of [null, ...BASES.map((b) => b.key)])
      for (const f of FILLINGS)
        for (const coat of [null, ...COATS.map((c) => c.key)]) {
          const r: Recipe = { shape: "heart", base, fillings: [f.key, "ganache"].filter((k, i, l) => l.indexOf(k) === i), coat, coatColor: "#F1C9CF", toppings: ["candles"] };
          const a = anatomyOf(r)!;
          expect(anatomySchema.safeParse(a).success).toBe(true);
          expect(recipeOf(a)).toEqual({ ...r, coatColor: coat ? r.coatColor : PLAIN.coatColor });
        }
  });

  it("leaves layers written by hand to the full form", () => {
    const a = anatomyOf({ ...PLAIN, base: "vanilla", fillings: ["cream"] })!;
    expect(recipeOf({ ...a, layers: a.layers.map((l, i) => (i === 1 ? { ...l, mm: 9 } : l)) })).toBeNull();
    expect(recipeOf({ ...a, layers: [...a.layers, { kind: "mousse", color: "#123456", mm: 5 }] })).toBeNull();
    expect(recipeOf(null)).toEqual(PLAIN);
  });

  it("knows which allergens come along", () => {
    expect(recipeAllergens({ ...PLAIN, base: "pistachio", fillings: ["ganache"], toppings: ["hazelnuts"] })).toEqual(["gluten", "eggs", "milk", "tree-nuts", "soy"]);
    expect(recipeAllergens(PLAIN)).toEqual([]);
  });

  it("names everything in the three languages", () => {
    const names = [...BASES, ...FILLINGS, ...COATS, ...TOPPINGS].map((p) => p.name).concat(SERVED.map((s) => s.text), Object.values(READY_GROUPS).flat().flatMap((g) => [g.name, ...g.options.map((o) => o.name)]));
    for (const n of names) expect(Object.values(n).filter(Boolean)).toHaveLength(3);
  });
});

describe("the rest of the form", () => {
  it("reads the serving buttons back from the note, and leaves a note written by hand", () => {
    expect(servedKeys(servedText(["hot", "spicy"]))).toEqual(["hot", "spicy"]);
    expect(servedKeys(null)).toEqual([]);
    expect(servedKeys({ ar: "تكفي 4" })).toBeNull();
    expect(servedText([])).toBeNull();
  });

  describe("photos", () => {
    const video = (id: string) => id.startsWith("v");
    const add = (kind: Kind | null, ...ids: string[]) => ids.reduce<Picture[]>((list, id) => addPicture(kind, list, id, video), []);
    const show = (list: Picture[]) => list.map((m) => `${m.mediaId}:${m.role}`).join(" ");

    it("gives the first photo to the product and a cake's second to its inside, and never a video", () => {
      expect(show(add("cake", "a", "v", "b", "c"))).toBe("a:HERO v:VIDEO b:HOVER c:GALLERY");
      expect(show(add("appetizer", "a", "b"))).toBe("a:HERO b:GALLERY");
      expect(show(add("cake", "v", "a"))).toBe("v:VIDEO a:HERO");
    });

    it("leaves what somebody chose when one is added or taken away", () => {
      const chosen: Picture[] = [{ mediaId: "a", role: "GALLERY" }, { mediaId: "b", role: "GALLERY" }, { mediaId: "c", role: "HERO" }];
      expect(show(addPicture(null, chosen, "d", video))).toBe("a:GALLERY b:GALLERY c:HERO d:GALLERY");
      expect(show(fillPlaces("cake", chosen.slice(1), video))).toBe("b:HOVER c:HERO");
      // A video stored before with another role is still no photo.
      expect(show(fillPlaces("cake", [{ mediaId: "v", role: "GALLERY" }, { mediaId: "a", role: "GALLERY" }], video))).toBe("a:HERO v:GALLERY");
    });

    it("fills the main photo's place, with the inside only when nothing else is left", () => {
      const all = add("cake", "a", "b", "c");
      expect(show(fillPlaces("cake", all.slice(1), video))).toBe("c:HERO b:HOVER");
      expect(show(fillPlaces("cake", all.slice(1, 2), video))).toBe("b:HERO");
      expect(fillPlaces("cake", [], video)).toEqual([]);
    });

    it("moves a photo to the front or to the inside", () => {
      const all = add("cake", "a", "b", "c");
      expect(show(asMain(all, "c"))).toBe("c:HERO a:GALLERY b:HOVER");
      expect(show(asMain(all, "b"))).toBe("b:HERO a:HOVER c:GALLERY");
      expect(show(asInside(all, "c"))).toBe("a:HERO c:HOVER b:GALLERY");
      expect(show(asInside(all, "a"))).toBe(show(all));
    });
  });

  it("forgets what was made for a ready answer once it is written over, and knows it again", () => {
    const sauce = READY_GROUPS.appetizer.find((g) => g.key === "filling")!;
    const cheese = sauce.options[0]!;
    expect(cheese.allergens).toEqual(["milk"]);
    const over = writeOver("appetizer", sauce, 0, { ...cheese.name, ar: "بطاطا" }, "ar");
    expect(over).toEqual({ name: { ar: "بطاطا" }, color: null, allergens: [] });
    // Correcting another language touches nothing else.
    expect(writeOver("appetizer", sauce, 0, { ...cheese.name, he: "גבינה לבנה" }, "ar")).toEqual({ name: { ...cheese.name, he: "גבינה לבנה" } });
    const written = { ...sauce, options: [{ ...cheese, name: { ar: "جبن" }, allergens: [] }] };
    expect(writeOver("appetizer", written, 0, { ar: "جبنة" }, "ar")).toEqual({ name: cheese.name, color: null, allergens: ["milk"] });
    // An answer of the bakery's own keeps its translations while it is edited.
    const own = { ...sauce, options: [{ ...cheese, name: { ar: "بطاطا", he: "תפוח אדמה" } }] };
    expect(writeOver("appetizer", own, 0, { ar: "بطاطا حلوة", he: "תפוח אדמה" }, "ar")).toEqual({ name: { ar: "بطاطا حلوة", he: "תפוח אדמה" } });
    expect(writeOver("appetizer", sauce, null, { ...sauce.name, ar: "النوع" }, "ar")).toEqual({ name: { ar: "النوع" } });
  });

  it("offers the categories of the kind first, then empty ones", () => {
    const c = (slug: string, kinds: string[], products = 1) => ({ id: slug, slug, name: {}, products, kinds, isActive: true });
    const all = [c("birthday", ["cake"]), c("gift-boxes", ["gift"]), c("new", [], 0), c("appetizers", [], 0)];
    expect(categoriesFor("cake", all).first.map((x) => x.slug)).toEqual(["birthday", "new"]);
    expect(categoriesFor("appetizer", all).first.map((x) => x.slug)).toEqual(["appetizers", "new"]);
    expect(categoriesFor("gift", all).rest.map((x) => x.slug)).toEqual(["birthday", "appetizers"]);
    // Chosen by itself: the only one there is, or the gift boxes among several.
    expect(usualCategory("cake", all)?.slug).toBe("birthday");
    expect(usualCategory("gift", [c("packages", ["gift"]), ...all])?.slug).toBe("gift-boxes");
    expect(usualCategory("cake", [c("weddings", ["cake"]), ...all])).toBeUndefined();
    // An answer from before categories said what they hold.
    expect(categoriesFor("cake", [{ ...all[0]!, kinds: undefined as never }]).first).toEqual([]);
  });

  it("asks a draft for its name only, and the store for a price", () => {
    expect(missing(form({}), false)).toEqual(["name"]);
    expect(missing(form({ name: { ar: "كعكة" } }), false)).toEqual([]);
    expect(missing(form({ name: { ar: "كعكة" } }), true)).toEqual(["price"]);
    expect(missing(form({ name: { ar: "كعكة" }, basePriceMinor: 100 }), true)).toEqual([]);
    expect(missing(form({ name: { ar: "كعكة" }, variants: [newVariant({ name: { ar: "كبيرة" }, priceMinor: 100 }), newVariant({ name: {} })] }), true)).toEqual(["sizeName", "price"]);
    // A size that is not on sale needs no price.
    expect(missing(form({ name: { ar: "كعكة" }, variants: [newVariant({ name: { ar: "كبيرة" }, priceMinor: 100 }), newVariant({ name: { ar: "صغيرة" }, isActive: false })] }), true)).toEqual([]);
  });

  it("asks how many there are when they are counted, and for a name on every answer", () => {
    const counted = (more: Partial<Form>) => missing(form({ name: { ar: "كعكة" }, basePriceMinor: 100, stockMode: "STOCKED", ...more }), true);
    expect(counted({})).toEqual(["stock"]);
    expect(counted({ stockQty: 0 })).toEqual([]);
    const size = (stockQty: number | null, isActive = true) => newVariant({ name: { ar: "كبيرة" }, priceMinor: 100, stockQty, isActive });
    expect(counted({ stockQty: 5, variants: [size(3), size(null)] })).toEqual(["stock"]);
    expect(counted({ variants: [size(3), size(null, false)] })).toEqual([]);
    expect(missing(form({ name: { ar: "كعكة" }, stockMode: "STOCKED" }), false)).toEqual([]);
    const group = { key: "choice", name: { ar: "النوع" }, kind: "SINGLE" as const, required: true, options: [newOption({ name: { ar: "أ" } }), newOption()] };
    expect(missing(form({ name: { ar: "كعكة" }, optionGroups: [group] }), false)).toEqual(["answers"]);
  });

  it("sends emptied texts as nothing, one usual size, and no photo that is still on its way", () => {
    const b = toBody(form({ subtitle: { ar: "  " }, description: { ar: "نص" }, media: [{ mediaId: uploadId(1), role: "HERO" }, { mediaId: "m1", role: "GALLERY" }], variants: [newVariant({ isDefault: true, isActive: false }), newVariant({ isDefault: true }), newVariant({ isDefault: true })] }));
    expect([b.subtitle, b.description]).toEqual([null, { ar: "نص" }]);
    expect(b.media).toEqual([{ mediaId: "m1", role: "GALLERY" }]);
    expect(b.variants.map((v) => v.isDefault)).toEqual([false, true, false]);
  });

  it("shows the cheapest size's price", () => {
    expect(priceFrom(form({ basePriceMinor: 500 }))).toEqual({ minor: 500, more: false });
    expect(priceFrom(form({ variants: [newVariant({ priceMinor: 900 }), newVariant({ priceMinor: 700 }), newVariant({ priceMinor: 100, isActive: false })] }))).toEqual({ minor: 700, more: true });
  });

  it("takes from a kept draft only what a form holds", () => {
    const f = pickForm({ name: { ar: "كعكة" }, somethingElse: 1, variants: null });
    expect(f.name).toEqual({ ar: "كعكة" });
    expect(f.variants).toEqual([]);
    expect("somethingElse" in f).toBe(false);
  });

  it("knows which products the easy form can edit, and never gives two questions one key", () => {
    expect(["STANDARD", "APPETIZER", "GIFT_BOX", "CUSTOM_CAKE", "BUNDLE", "GIFT_CARD"].map(easyKind)).toEqual(["cake", "appetizer", "gift", null, null, null]);
    const g = READY_GROUPS.cake[0]!;
    expect(freeKey([g, { ...g, key: "filling-2" }], "filling")).toBe("filling-3");
  });
});
