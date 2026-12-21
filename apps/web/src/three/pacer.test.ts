import { describe, expect, it } from "vitest";
import { LONGEST, Pacer, SIZES } from "./pacer";

interface Device {
  /** Seconds between two beats of the screen. */
  beat: number;
  strong: boolean;
  /** Seconds the graphics card needs for a whole picture, and for showing one. */
  picture: number;
  show: number;
  /** Something else that holds the page up: seconds lost at this beat. */
  noise?: (beat: number) => number;
}

/** Runs the film's loop on a made-up device; returns what the visitor sees in its last seconds. */
function play(d: Device, seconds: number) {
  const pacer = new Pacer(d.beat, d.strong);
  let [now, last, left, n] = [0, 0, 1, 0];
  const pictures: number[] = [];
  const gaps: { at: number; dt: number }[] = [];
  let dt = d.beat;
  while (now < seconds) {
    pacer.tick(dt, true);
    const part = Math.min(left, 1 / pacer.beats);
    const { scene, picture } = SIZES[pacer.size]!;
    // About half of a picture is the scene, the other half what is done to every pixel of the screen.
    const work = d.show + part * d.picture * (0.5 * scene * scene + 0.5 * picture * picture);
    dt = (Math.floor((work + (d.noise?.(n++) ?? 0)) / d.beat - 1e-6) + 1) * d.beat;
    now += dt;
    gaps.push({ at: now, dt });
    left -= part;
    if (left > 1e-6) continue;
    left = 1;
    pictures.push(now - last);
    pacer.made(now - last);
    last = now;
  }
  const end = gaps.filter((g) => g.at > seconds / 2);
  const time = end.reduce((sum, g) => sum + g.dt, 0);
  const seen = pictures.slice(pictures.length >> 1);
  return { perSecond: seen.length / seen.reduce((a, b) => a + b, 0), longest: Math.max(...seen), beatsPerSecond: end.length / time, size: pacer.size };
}

const FAST = 1 / 165;
const PLAIN = 1 / 60;
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe("the film's pace", () => {
  it("makes a picture at every beat where the card is quick", () => {
    expect(play({ beat: FAST, strong: true, picture: 0.0025, show: 0.0005 }, 10).perSecond).toBeGreaterThan(160);
    expect(play({ beat: PLAIN, strong: false, picture: 0.009, show: 0.001 }, 20).perSecond).toBeGreaterThan(58);
  });

  it("is not slowed down by whatever else holds the page up", () => {
    const r = play({ beat: FAST, strong: true, picture: 0.0025, show: 0.0005, noise: () => (random() < 0.2 ? 0.012 : 0) }, 20);
    expect(r.perSecond).toBeGreaterThan(40);
    expect(r.size).toBe(0);
  });

  it("renews the scene well on laptop graphics behind a fast screen", () => {
    // Measured on Intel UHD: 17 ms for a picture, 1.5 ms to show it. The old way made 13 to 24 a second.
    const r = play({ beat: FAST, strong: false, picture: 0.017, show: 0.0015 }, 10);
    expect(r.perSecond).toBeGreaterThan(38);
    expect(r.beatsPerSecond).toBeGreaterThan(50);
    expect(r.size).toBe(0);
  });

  it("takes pictures smaller, not later, when the card is busy with other things", () => {
    const r = play({ beat: FAST, strong: false, picture: 0.07, show: 0.004 }, 20);
    expect(r.size).toBe(SIZES.length - 1);
    expect(r.perSecond).toBeGreaterThan(22);
  });

  it("goes back to full size when smaller pictures are no quicker", () => {
    // Something waits, whatever the size.
    const r = play({ beat: PLAIN, strong: false, picture: 0.004, show: 0.055 }, 12);
    expect(r.size).toBe(0);
  });

  it("never lets pictures get old for the sake of an even screen", () => {
    for (const beat of [FAST, 1 / 120, 1 / 90, PLAIN]) {
      for (const picture of [0.004, 0.012, 0.02, 0.028]) {
        const r = play({ beat, strong: false, picture, show: 0.002, noise: () => (random() < 0.15 ? beat : 0) }, 20);
        expect(1 / r.perSecond, `${Math.round(1 / beat)} Hz, ${picture * 1000} ms`).toBeLessThan(LONGEST * 1.15);
      }
    }
  });
});
