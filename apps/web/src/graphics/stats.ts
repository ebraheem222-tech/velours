/*
 * Numbers about frame times: the latest few in a ring, their average and percentiles, and a smoothed
 * running value. Allocation-free while recording, so measuring does not itself make frames late.
 */

/** The latest `capacity` samples. */
export class RollingWindow {
  private readonly buf: Float64Array;
  private readonly sorted: Float64Array;
  private n = 0;
  private at = 0;

  constructor(readonly capacity: number) {
    this.buf = new Float64Array(capacity);
    this.sorted = new Float64Array(capacity);
  }

  push(value: number): void {
    this.buf[this.at] = value;
    this.at = (this.at + 1) % this.capacity;
    if (this.n < this.capacity) this.n++;
  }

  get size(): number {
    return this.n;
  }

  clear(): void {
    this.n = 0;
    this.at = 0;
  }

  mean(): number {
    if (this.n === 0) return 0;
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.buf[i]!;
    return s / this.n;
  }

  /** Nearest-rank percentile, `p` from 0 to 1. */
  percentile(p: number): number {
    if (this.n === 0) return 0;
    const view = this.sorted.subarray(0, this.n);
    view.set(this.buf.subarray(0, this.n));
    view.sort();
    return view[Math.min(this.n - 1, Math.max(0, Math.ceil(p * this.n) - 1))]!;
  }

  /** The samples, oldest order not kept (for statistics only). */
  values(): number[] {
    return Array.from(this.buf.subarray(0, this.n));
  }

  /** Share of samples above `limit`, 0 to 1. */
  shareAbove(limit: number): number {
    if (this.n === 0) return 0;
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.buf[i]! > limit) c++;
    return c / this.n;
  }
}

/** An exponential moving average with a half-life counted in samples. */
export class Ema {
  value: number | null = null;
  private readonly keep: number;

  constructor(halfLife: number) {
    this.keep = 2 ** (-1 / halfLife);
  }

  push(sample: number): number {
    this.value = this.value === null ? sample : this.value * this.keep + sample * (1 - this.keep);
    return this.value;
  }
}

/** Frames per second over the slowest 1% of frames ("1% low"), from intervals in milliseconds. */
export function onePercentLow(intervalsMs: readonly number[]): number {
  if (intervalsMs.length === 0) return 0;
  const sorted = [...intervalsMs].sort((a, b) => b - a);
  const worst = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 100)));
  return 1000 / (worst.reduce((s, v) => s + v, 0) / worst.length);
}

/** Median of a list (for detecting the screen's refresh interval). */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}
