import { describe, expect, it } from "vitest";
import { compareImages, failures, luminance, temporalStability, toLab, type RawImage } from "./similarity";

/** A cake-like test picture: a soft disc with crumbs on a plain background. */
function picture(size = 96, shift = 0, blur = false): RawImage {
  const data = new Uint8ClampedArray(size * size * 4);
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 4;
      const d = Math.hypot(x - size / 2, y - size / 2);
      const inside = blur ? Math.min(1, Math.max(0, (size * 0.32 - d) / 4 + 0.5)) : d < size * 0.32 ? 1 : 0;
      const crumb = rnd() * 40;
      data[p] = Math.round(240 * (1 - inside) + (150 + crumb) * inside) + shift;
      data[p + 1] = Math.round(230 * (1 - inside) + (90 + crumb) * inside);
      data[p + 2] = Math.round(235 * (1 - inside) + (70 + crumb) * inside);
      data[p + 3] = 255;
    }
  return { width: size, height: size, data };
}

describe("visual similarity", () => {
  it("finds a picture identical to itself on every measure", () => {
    const r = compareImages(picture(), picture());
    expect(r.ssim).toEqual({ mean: 1, worst: 1 });
    expect(r.psnr).toBe(Infinity);
    expect(r.edges).toBeCloseTo(1, 6);
    expect(r.colour.mean).toBe(0);
    expect(failures(r)).toEqual([]);
  });

  it("notices a softened outline in the edges, and a colour cast in ΔE", () => {
    const soft = compareImages(picture(), picture(96, 0, true));
    expect(soft.edges).toBeLessThan(0.95);
    expect(failures(soft).some((f) => f.startsWith("edges"))).toBe(true);
    const cast = compareImages(picture(), picture(96, 12));
    expect(cast.colour.mean).toBeGreaterThan(2.3);
    expect(failures(cast).some((f) => f.startsWith("ΔE"))).toBe(true);
  });

  it("measures flicker as extra change from frame to frame", () => {
    const still = [0, 1, 2, 3].map(() => luminance(picture()));
    const steady = [0, 1, 2, 3].map(() => luminance(picture()));
    expect(temporalStability(still, steady)).toBe(1);
    const moving = [0, 4, 8, 12].map((s) => luminance(picture(96, s)));
    const flicker = [0, 12, 0, 12].map((s) => luminance(picture(96, s)));
    expect(temporalStability(moving, flicker)).toBeGreaterThan(2);
  });

  it("converts colours to Lab like the standard (white is L 100, black L 0)", () => {
    expect(toLab(255, 255, 255)[0]).toBeCloseTo(100, 1);
    expect(toLab(0, 0, 0)[0]).toBeCloseTo(0, 5);
    const [l, a, b] = toLab(255, 0, 0);
    expect(l).toBeCloseTo(53.2, 0);
    expect(a).toBeCloseTo(80.1, 0);
    expect(b).toBeCloseTo(67.2, 0);
  });
});
