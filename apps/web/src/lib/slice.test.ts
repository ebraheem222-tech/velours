import { describe, expect, it } from "vitest";
import { cutPlan, sliceStyle } from "./slice";
import type { CakeSubject } from "./types";

const picture = (name: string) => ({ id: name, url: `/uploads/demo/products/${name}.webp`, kind: "IMAGE" });
const cake = (more: object = {}, anatomy: object = {}) =>
  ({
    slug: "test-cake",
    flavours: ["chocolate"],
    image: picture("whole"),
    hoverImage: picture("open"),
    anatomy: {
      shape: "round",
      layers: [
        { kind: "sponge", color: "#5A2E1C", mm: 20 },
        { kind: "mousse", color: "#F6EBD6", mm: 40 },
      ],
      coating: { kind: "glaze", color: "#2A140C", mm: 2 },
      toppings: [],
      ...anatomy,
    },
    ...more,
  }) as unknown as CakeSubject;

/** The numbers of an SVG path, as points. */
const points = (d: string) => (d.match(/-?\d+\.\d+ -?\d+\.\d+/g) ?? []).map((p) => p.split(" ").map(Number) as [number, number]);

describe("the cut through the picture", () => {
  const plan = cutPlan(cake())!;

  it("takes out the same piece as the cards do", () => {
    expect(plan.outline).toBe((sliceStyle(cake()) as Record<string, string>)["--slice"]);
  });

  it("brings the piece from its place straight towards the viewer: lower and larger all the way", () => {
    expect(plan.way[0]).toEqual({ x: 0, y: 0, k: 1 });
    for (let i = 1; i < plan.way.length; i++) {
      expect(plan.way[i]!.y).toBeGreaterThan(plan.way[i - 1]!.y);
      expect(plan.way[i]!.k).toBeGreaterThan(plan.way[i - 1]!.k);
    }
    // At the end its top has all but left the picture.
    const top = plan.cuts[0].edge[0][1] - plan.foot[1];
    const last = plan.way.at(-1)!;
    expect(plan.foot[1] + last.y + top * last.k).toBeGreaterThan(80);
  });

  it("cuts from the middle to either side of the cake, down to its foot", () => {
    const [right, left] = plan.cuts;
    expect(right.edge[0]).toEqual(left.edge[0]);
    expect(right.edge[1][0]).toBeGreaterThan(right.edge[0][0]);
    expect(left.edge[1][0]).toBeLessThan(left.edge[0][0]);
    for (const c of plan.cuts) {
      const [middle, rim, foot] = points(c.seam);
      expect(middle![1]).toBeLessThan(rim![1]);
      expect(foot![1] - rim![1]).toBeCloseTo(c.fall, 1);
      // The edge of the knife rests on the line it is going to cut.
      const heel = points(c.blade).at(-2)!;
      const slope = (rim![1] - middle![1]) / (rim![0] - middle![0]);
      expect(heel[1]).toBeCloseTo(middle![1] + slope * (heel[0] - middle![0]), 0);
    }
  });

  it("cuts a tart at its filling, not at the meringue that stands on it", () => {
    const layers = [{ kind: "crust", color: "#C99A5B", mm: 6 }, { kind: "cremeux", color: "#F2D04B", mm: 18 }];
    const tart = (more: object[]) => cutPlan(cake({}, { shape: "tart", layers: [...layers, ...more], coating: undefined }))!;
    const [bare, topped] = [tart([]), tart([{ kind: "meringue", color: "#F7EBDD", mm: 30 }])];
    // The camera steps back for the taller tart; the cut itself is no deeper for it.
    expect(topped.cuts[0].fall).toBeLessThan(bare.cuts[0].fall * 1.02);
    expect(topped.cuts[0].fall).toBeGreaterThan(bare.cuts[0].fall * 0.7);
    // Where the filling is in the store's own picture of its lemon tart.
    expect(topped.cuts[0].edge[0][1]).toBeCloseTo(49.6, 0);
    expect(topped.cuts[0].edge[1][1]).toBeCloseTo(61.9, 0);
  });

  it("knows the top of the cake beside the piece, where the rest of a message stands", () => {
    const corners = (clip: string) => [...clip.matchAll(/(-?[\d.]+)% (-?[\d.]+)%/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const [piece, rest] = [corners(plan.outline), corners(plan.rest)];
    // Both start in the middle of the cake; from there they share the two cuts.
    expect(rest[0]).toEqual(piece[0]);
    const aside = ([ax, ay]: readonly [number, number], [bx, by]: readonly [number, number], [px, py]: readonly [number, number]) => Math.abs((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / Math.hypot(bx - ax, by - ay);
    expect(aside(piece[0]!, piece[1]!, rest.at(-1)!)).toBeLessThan(0.05);
    expect(aside(piece[0]!, piece.at(-1)!, rest[1]!)).toBeLessThan(0.05);
    // It goes round behind the middle, not over the front of the cake.
    expect(Math.min(...rest.map(([, y]) => y))).toBeLessThan(piece[0]![1] - 5);
    expect(Math.max(...rest.map(([, y]) => y))).toBeLessThan(piece[1]![1] + 0.5);
  });

  it("shows crumbs of the lighter layers", () => {
    expect(plan.crumbs[0]).toBe("#F6EBD6");
  });

  it("leaves alone what it cannot cut", () => {
    expect(cutPlan(cake({ hoverImage: null }))).toBeNull();
    expect(cutPlan(cake({ anatomy: null }))).toBeNull();
    // A bakery's own photographs were taken from who knows where.
    expect(cutPlan(cake({ image: { ...picture("whole"), url: "/uploads/2026/photo.webp" } }))).toBeNull();
    expect(cutPlan(cake({}, { shape: "square" }))).toBeNull();
  });
});
