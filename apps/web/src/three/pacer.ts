/*
 * How the film's work is spread over the beats of the screen. A picture can be made in one beat or over
 * several (darkroom.ts): over more of them the camera moves more evenly, but what happens in the scene is
 * renewed less often. Two things are found out while it runs:
 *
 * - Beats per picture: more when the screen has to wait for the film, fewer where there is time to spare.
 *   Never so many that a picture gets old. A screen may be late for reasons that are not the film's, and
 *   a film that slows down for each of them ends up standing still between jumps.
 * - Size: only when pictures are still slow with nothing spread out any more is the graphics card itself
 *   too busy. Then they are taken smaller, and back to full size once there is room.
 *
 * Both are tried, watched, and taken back if they did not help.
 */

/** Pictures may take this long on average, in seconds, for the sake of an even screen. */
export const LONGEST = 0.036;
/** Gaps up to this are even enough for the eye: a faster screen gains more from newer pictures. */
const EVEN = 0.0135;
/** Pictures slower than this are worth making smaller; faster than that, larger again. */
const SLOW = 0.042;
const QUICK = 0.027;

/** Beats for one picture. */
const SPREAD = [1, 2, 4] as const;
/** The scene, and the finished picture, as a part of their full size. */
export const SIZES = [
  { scene: 1, picture: 1 },
  { scene: 0.8, picture: 0.85 },
  { scene: 0.64, picture: 0.7 },
] as const;

/** Beats looked at together. */
const WINDOW = 48;

export class Pacer {
  private spread: number;
  private pulse_: number;
  private gaps = 0;
  private late = 0;
  /** How late the screen was before the work was spread wider, while that is being tried out. */
  private before = 0;
  private hold = 0;
  private calm = 0;
  private patience = 4;
  /** Pictures since the spread was changed. */
  private since = 0;

  private size_ = 0;
  private period = 0;
  private slow = 0;
  private quick = 0;
  /** Seconds a picture took before they were made smaller, while that is being tried out. */
  private slowBefore = 0;
  private watched = 0;
  private sizeHold = 0;
  private sizePatience = 90;

  constructor(
    /** Seconds between two beats of this screen. */
    private beat: number,
    /** A graphics card of its own. */
    strong: boolean,
  ) {
    this.spread = strong ? 0 : 1;
    this.pulse_ = beat;
  }

  /** Seconds between two beats as they really come. */
  get pulse(): number {
    return this.pulse_;
  }

  /** Over how many beats the next picture is spread. */
  get beats(): number {
    return SPREAD[this.spread]!;
  }

  /** Which of SIZES. */
  get size(): number {
    return this.size_;
  }

  /** Every beat: the seconds since the last one. `counts` is false where it says nothing about the pace. */
  tick(dt: number, counts: boolean) {
    if (dt > 0.004) this.beat = Math.min(this.beat, dt * 1.02);
    this.pulse_ += (Math.min(dt, 0.05) - this.pulse_) * 0.15;
    if (!counts) return;
    if (dt > Math.max(this.beat * 1.6, EVEN)) this.late++;
    if (++this.gaps < WINDOW) return;
    const late = this.late / this.gaps;
    this.gaps = this.late = 0;
    if (this.hold > 0) this.hold--;
    const { before } = this;
    this.before = 0;
    if (late > 0.1) {
      this.calm = 0;
      if (before && late > before * 0.7) {
        // It did not help, so it is something else that keeps the computer busy: back, and leave it.
        this.hold = 30;
        this.spread--;
        this.since = 0;
      } else if (!this.hold && this.spread < SPREAD.length - 1) {
        this.before = late;
        this.spread++;
        this.since = 0;
      }
      return;
    }
    this.calm = late < 0.03 ? this.calm + 1 : 0;
    if (this.calm < this.patience || this.spread === 0) return;
    // Time to spare: closer together, and the next try only after twice as long.
    this.calm = 0;
    this.patience = Math.min(64, this.patience * 2);
    this.spread--;
    this.since = 0;
  }

  /** Every finished picture: the seconds since the last one. True when the size changes. */
  made(seconds: number): boolean {
    // A pause of the page is no picture's doing.
    if (seconds > 0.4) return false;
    this.period = this.period ? this.period + (seconds - this.period) * 0.12 : seconds;
    if (this.sizeHold > 0) this.sizeHold--;
    // The mean needs a few pictures to show what a change has brought.
    if (++this.since > 12 && this.period > LONGEST && this.spread > 0) {
      // Too old for an even screen's sake: closer together, and not wider again for a while.
      this.spread--;
      this.since = this.before = 0;
      this.hold = 30;
    }
    if (this.slowBefore) {
      // The mean needs a while to show what the change has brought.
      if (++this.watched < 30) return false;
      const helped = this.period < this.slowBefore * 0.9;
      this.slowBefore = 0;
      if (helped) return false;
      this.sizeHold = 600;
      this.size_--;
      return true;
    }
    this.slow = this.period > SLOW && this.spread === 0 ? this.slow + 1 : 0;
    this.quick = this.period < QUICK ? this.quick + 1 : 0;
    if (this.slow >= 20 && this.size_ < SIZES.length - 1 && !this.sizeHold) {
      this.slowBefore = this.period;
      this.slow = this.watched = 0;
      this.size_++;
      return true;
    }
    if (this.quick >= this.sizePatience && this.size_ > 0) {
      this.quick = 0;
      this.sizePatience *= 2;
      this.size_--;
      return true;
    }
    return false;
  }
}
