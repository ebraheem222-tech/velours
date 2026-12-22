import type { CakeAnatomy } from "@velours/shared";
import { expect, it } from "vitest";
import { productSpec } from "./spec";

const layers: CakeAnatomy = { shape: "round", layers: [{ kind: "sponge", color: "#4a2a1c", mm: 20 }, { kind: "cream", color: "#f6ebd6", mm: 8 }], toppings: [] } as CakeAnatomy;
const spec = (slug: string, anatomy: CakeAnatomy | null, category = "birthday-cakes") => productSpec({ slug, anatomy, flavours: [], category: { slug: category } } as never);

it("draws a cake with layers as that cake, whatever words its address has", () => {
  for (const slug of ["cake-chocolate-macarons", "cake-baklava", "cake-maamoul", "truffle-cake"]) {
    expect(spec(slug, layers).form, slug).toBe("cake");
    expect(spec(slug, layers).tiers, slug).toHaveLength(1);
  }
});

it("still knows a tray of small things by its address when nothing else says what it is", () => {
  expect(spec("baklava-assortment", null, "dessert-boxes")).toMatchObject({ form: "assortment", assortment: "baklava" });
  expect(spec("macarons-box", { ...layers, shape: "piece" }, "macarons")).toMatchObject({ form: "assortment", assortment: "macarons" });
});
