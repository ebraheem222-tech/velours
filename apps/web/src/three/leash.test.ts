import { describe, expect, it } from "vitest";
import { keepNear, LEASH, RUSH } from "./leash";

/** Runs it for a path on which things have moved by `moved(part)`; returns what the view ends up with. */
function follow(moved: (part: number) => number) {
  const parts: number[] = [];
  const urgent = keepNear((part) => {
    parts.push(part);
    return moved(part);
  });
  const part = parts.at(-1)!;
  return { urgent, part, away: moved(part), looks: parts.length };
}

describe("the film's view on its leash", () => {
  it("goes all the way, looking once, while the picture carries", () => {
    expect(follow((p) => p * LEASH * 0.9)).toMatchObject({ urgent: false, part: 1, looks: 1 });
  });

  it("waits near its picture a little further on, without hurrying the next", () => {
    const r = follow((p) => p * RUSH * 0.95);
    expect(r.urgent).toBe(false);
    expect(r.away).toBeLessThanOrEqual(LEASH);
    expect(r.away).toBeGreaterThan(LEASH * 0.8);
  });

  it("never shows a stretched picture, however far and curved the way", () => {
    for (const far of [0.07, 0.13, 0.33, 2]) {
      for (const bend of [0.4, 0.7, 1, 1.6, 3]) {
        const r = follow((p) => far * p ** bend);
        expect(r.urgent).toBe(true);
        expect(r.away).toBeLessThanOrEqual(LEASH);
      }
    }
  });

  it("stays on the picture itself when nothing nearer will do", () => {
    expect(follow((p) => (p === 0 ? 0 : 1))).toMatchObject({ urgent: true, part: 0, away: 0 });
  });
});
