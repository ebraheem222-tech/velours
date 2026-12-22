import { describe, expect, it } from "vitest";
import { EMPTY, newVariant, type Form } from "./product-form";
import { asBefore, changeSizes, changeWay, wayToShow } from "./selling";

const form = (x: Partial<Form> = {}): Form => ({ ...EMPTY, ...x });
const size = (cm: number, price = 0, stockQty: number | null = null) => newVariant({ name: { en: `${cm} cm` }, diameterCm: cm, priceMinor: price, stockQty });
const sold = (p: Form) => ({ base: p.basePriceMinor, was: p.compareAtMinor, count: p.stockQty, sizes: p.variants.map((v) => v.priceMinor) });

describe("another way of selling", () => {
  it("saves nothing that is not seen, and gives everything back", () => {
    const start = form({ basePriceMinor: 10_000, compareAtMinor: 12_000, stockQty: 5 });
    const boxes = changeWay(start, "one", "boxes", {});
    expect(sold(boxes.form)).toEqual({ base: 0, was: null, count: null, sizes: [] });
    const back = changeWay(boxes.form, "boxes", "one", boxes.shelf);
    expect(sold(back.form)).toEqual(sold(start));
  });

  it("keeps the crossed-out price that sizes had, and one that was cleared stays cleared", () => {
    const start = form({ basePriceMinor: 18_000, compareAtMinor: 25_000, variants: [size(16, 18_000), size(20, 24_000)] });
    const one = changeWay(start, "sizes", "one", {});
    expect(sold(one.form)).toEqual({ base: 18_000, was: 25_000, count: null, sizes: [] });
    const cleared = { ...one.form, compareAtMinor: null };
    const again = changeWay(cleared, "one", "sizes", one.shelf);
    expect(sold(again.form)).toMatchObject({ was: 25_000, sizes: [18_000, 24_000] });
    expect(changeWay(again.form, "sizes", "one", again.shelf).form.compareAtMinor).toBeNull();
  });

  it("gives the first size the price and the count that were there", () => {
    const boxes = changeWay(form({ basePriceMinor: 15_000, compareAtMinor: 20_000, stockQty: 4 }), "one", "boxes", {});
    const { form: f } = changeSizes(boxes.form, "boxes", [size(6)], boxes.shelf);
    expect(sold(f)).toEqual({ base: 0, was: null, count: null, sizes: [15_000] });
    expect(f.variants[0]!.stockQty).toBe(4);
  });

  it("changing the only size keeps its price, its count and the crossed-out price", () => {
    const start = form({ basePriceMinor: 18_000, compareAtMinor: 25_000, variants: [size(16, 18_000, 3)] });
    const none = changeSizes(start, "sizes", [], {});
    expect(sold(none.form)).toEqual({ base: 0, was: null, count: null, sizes: [] });
    const other = changeSizes(none.form, "sizes", [size(20)], none.shelf);
    expect(sold(other.form)).toMatchObject({ was: 25_000, sizes: [18_000] });
    expect(other.form.variants[0]!.stockQty).toBe(3);
    // The same when it is then sold at one price.
    expect(sold(changeWay(none.form, "sizes", "one", none.shelf).form)).toEqual({ base: 18_000, was: 25_000, count: 3, sizes: [] });
  });

  it("does not make one count out of the counts of several sizes", () => {
    const start = form({ stockMode: "STOCKED", variants: [size(16, 100, 3), size(20, 200, 5)] });
    expect(changeWay(start, "sizes", "one", {}).form.stockQty).toBeNull();
  });

  it("a product that is hidden while another way is only looked at keeps its price", () => {
    const start = form({ basePriceMinor: 10_000, stockQty: 5 });
    const looked = changeWay(start, "one", "sizes", {});
    expect(sold(asBefore(looked.form, "sizes", looked.shelf))).toEqual(sold(start));
    expect(wayToShow(looked.form, "sizes", looked.shelf)).toBe("one");
    // Nothing was there: nothing comes back.
    expect(wayToShow(form(), "sizes", changeWay(form(), "one", "sizes", {}).shelf)).toBeNull();
  });

  it("keeps its sizes too, however many ways were looked at", () => {
    const start = form({ compareAtMinor: 30_000, variants: [size(16, 18_000), size(20, 26_500)] });
    const boxes = changeWay(start, "sizes", "boxes", {});
    expect(sold(asBefore(boxes.form, "boxes", boxes.shelf))).toEqual(sold(start));
    expect(wayToShow(boxes.form, "boxes", boxes.shelf)).toBe("sizes");
    // By way of the one price, which was only worked out from them.
    const one = changeWay(start, "sizes", "one", {});
    const weight = changeWay(one.form, "one", "weight", one.shelf);
    expect(sold(asBefore(weight.form, "weight", weight.shelf))).toEqual(sold(start));
    // A price somebody wrote there is what counts.
    const written = changeWay({ ...one.form, basePriceMinor: 15_000 }, "one", "weight", one.shelf);
    expect(sold(asBefore(written.form, "weight", written.shelf))).toMatchObject({ base: 15_000, sizes: [] });
  });

  it("does not bring back sizes that were taken away", () => {
    const none = changeSizes(form({ variants: [size(16, 18_000)] }), "sizes", [], {});
    expect(asBefore(none.form, "sizes", none.shelf).variants).toEqual([]);
    expect(wayToShow(none.form, "sizes", none.shelf)).toBe("one");
  });
});
