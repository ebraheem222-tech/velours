import type { CutPlan } from "./slice";

/*
 * From one of a product's pictures to the next (components/product/Turn.tsx draws what moves here):
 *
 *   cut   the whole cake to the cake cut open: a knife makes two cuts and the piece is served
 *   mend  back again: the piece slides into its place
 *   pour  any other two: glaze in the cake's colour runs down over the one and off the other
 *
 * Only transforms and opacity move. The pictures change places at a moment nobody can see it: under the
 * piece that still lies in its place, or under the glaze. That is also where a picture that is still
 * loading is waited for.
 */

export type Act = "cut" | "mend" | "pour";

/** The visitor asked for less motion, or is not looking. */
export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden || !("animate" in Element.prototype);

export interface Cues {
  /** The picture that is wanted at this moment. The visitor may choose another while a turn is under way. */
  wanted: () => string;
  /** Settles when this picture could be shown at once. */
  loaded: (view: string) => Promise<unknown>;
  /** Puts it on the stage, before the next frame. */
  swap: (view: string) => void;
  /** Settles when it has been drawn there (the 3D view takes a moment); asked for just before the swap. */
  drawn: (view: string) => Promise<unknown>;
}

export interface Show {
  finished: Promise<void>;
  /** The visitor has chosen another picture meanwhile: everything goes faster, and nothing is waited for any longer. */
  hurry: () => void;
  stop: () => void;
}

/** Nobody waits longer than this for a picture: then it arrives in front of their eyes, as it always did. */
const PATIENCE = 3000;
const HURRY = 3;

class Stopped extends Error {}

/** Turns the stage to the picture `to`, unless the visitor wants another one by the time it could be shown. */
export function perform({ act, to, plan }: { act: Act; to: string; plan: CutPlan | null }, root: HTMLElement, cues: Cues): Show {
  const running = new Set<Animation>();
  const waits = new Set<{ go: () => void; drop: () => void }>();
  let rate = 1;
  let stopped = false;

  const play = async (el: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    if (stopped) throw new Stopped();
    if (!el) return;
    const a = el.animate(frames, { fill: "both", ...options });
    a.playbackRate = rate;
    running.add(a);
    await a.finished.catch(() => undefined);
    if (stopped) throw new Stopped();
  };
  /** A pause on the same clock as everything else. */
  const pause = (duration: number) => play(root, [{ opacity: 1 }, { opacity: 1 }], { duration });
  const wait = (what: Promise<unknown>) =>
    new Promise<void>((resolve, reject) => {
      const over = (then: () => void) => () => {
        clearTimeout(timer);
        waits.delete(one);
        then();
      };
      const one = { go: over(resolve), drop: over(() => reject(new Stopped())) };
      const timer = setTimeout(one.go, PATIENCE);
      waits.add(one);
      if (stopped) one.drop();
      void what.then(one.go, one.go);
    });
  const all = (selector: string) => [...root.querySelectorAll<SVGElement>(selector)];
  const tools = { to, play, pause, wait, all, root, cues };

  const finished = (act === "pour" || !plan ? pour(tools) : act === "cut" ? cut(tools, plan) : mend(tools, plan)).catch((e: unknown) => {
    if (!(e instanceof Stopped)) throw e;
  });
  return {
    finished,
    hurry: () => {
      rate = HURRY;
      running.forEach((a) => a.updatePlaybackRate(HURRY));
      [...waits].forEach((w) => w.go());
    },
    stop: () => {
      stopped = true;
      running.forEach((a) => a.cancel());
      [...waits].forEach((w) => w.drop());
    },
  };
}

interface Tools {
  to: string;
  play: (el: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) => Promise<void>;
  pause: (duration: number) => Promise<void>;
  wait: (what: Promise<unknown>) => Promise<void>;
  all: (selector: string) => SVGElement[];
  root: HTMLElement;
  cues: Cues;
}

/** The piece on its way: `s` runs from 0, in its place, to 1, out of the picture. */
function along(plan: CutPlan, s: number): Keyframe {
  const last = plan.way.length - 1;
  const i = Math.min(last - 1, Math.floor(s * last));
  const [a, b, t] = [plan.way[i]!, plan.way[i + 1]!, s * last - i];
  const mix = (p: number, q: number) => p + (q - p) * t;
  return { transform: `translate(${mix(a.x, b.x).toFixed(2)}%, ${mix(a.y, b.y).toFixed(2)}%) scale(${mix(a.k, b.k).toFixed(4)})` };
}

/** The knife comes down on one of its two lines, a little to and fro as a knife is drawn, and is pulled out. */
const KNIFE = { poise: 130, cut: 230, leave: 170 };
/** When the second cut starts: the first knife is on its way out. */
const SECOND = 285;

async function cut({ to, play, pause, wait, all, root, cues }: Tools, plan: CutPlan) {
  const loaded = cues.loaded(to);
  loaded.catch(() => undefined);
  // A cut that is broken off takes everything with it: `finished` is the only one that is waited for.
  const doing: Promise<void>[] = [];
  plan.cuts.forEach((c, i) => {
    const delay = i * SECOND;
    const at = (out: number, down: number) => `translate(${(c.out[0] * out).toFixed(2)}px, ${(c.out[1] * out + down).toFixed(2)}px)`;
    const total = KNIFE.poise + KNIFE.cut + KNIFE.leave;
    const [touch, through] = [KNIFE.poise / total, (KNIFE.poise + KNIFE.cut) / total];
    doing.push(
      play(
        all(".turn-knife")[i],
        [
          { transform: at(3.2, -c.fall * 0.75), opacity: 0, easing: "cubic-bezier(.2,.7,.4,1)" },
          { opacity: 1, offset: touch * 0.55 },
          { transform: at(1.4, -1.5), opacity: 1, offset: touch, easing: "cubic-bezier(.5,0,.8,.6)" },
          { transform: at(-0.2, c.fall * 0.45), offset: touch + (through - touch) * 0.55, easing: "cubic-bezier(.3,.3,.5,1)" },
          { transform: at(1.2, c.fall * 0.94), opacity: 1, offset: through, easing: "cubic-bezier(.5,0,.9,.6)" },
          { transform: at(6.5, c.fall * 0.7), opacity: 0 },
        ],
        { duration: total, delay },
      ),
      play(all(".turn-seam")[i], [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: KNIFE.cut, delay: delay + KNIFE.poise, easing: "cubic-bezier(.3,.2,.6,1)" }),
    );
  });
  // The server comes from the viewer's side and goes under while the second cut is made.
  doing.push(
    play(
      root.querySelector(".turn-server"),
      [
        { ...along(plan, 0.42), opacity: 0 },
        { opacity: 1, offset: 0.4 },
        { ...along(plan, 0), opacity: 1 },
      ],
      { duration: 330, delay: 380, easing: "cubic-bezier(.2,.7,.3,1)" },
    ),
  );
  crumble({ play, all }, doing);
  const cuts = Promise.all(doing);
  // Broken off while the pause below is still running, it would be reported as nobody's error.
  cuts.catch(() => undefined);
  // One after the other: choosing again during the cuts must not end a waiting that is still to come.
  await pause(700);
  await wait(loaded);
  if (cues.wanted() !== to) {
    // Not that one after all, and the piece still lies in its place: the cake is whole again.
    await cuts;
    await letGo({ play, root }, plan);
    return;
  }
  cues.swap(to);
  // Out over the card, where it can be looked at for a moment, and away with it.
  const steps = 26;
  const frames = Array.from({ length: steps + 1 }, (_, i): Keyframe => {
    const t = i / steps;
    const slow = 0.2 * (1 - (1 - Math.min(1, t / 0.62)) ** 2.4);
    const fast = 0.8 * Math.max(0, (t - 0.4) / 0.6) ** 2.5;
    return { ...along(plan, Math.min(1, slow + fast)), opacity: t < 0.84 ? 1 : 1 - (t - 0.84) / 0.16 };
  });
  await Promise.all([
    cuts,
    play(root.querySelector(".turn-way"), frames, { duration: 780 }),
    play(root.querySelector(".turn-seams"), [{ opacity: 1 }, { opacity: 0 }], { duration: 90 }),
    // What was written on the cake beside the piece.
    play(root.querySelector(".turn-rest"), [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease-in" }),
  ]);
}

/** The server is drawn away from under the piece, and the cuts close. */
const letGo = ({ play, root }: Pick<Tools, "play" | "root">, plan: CutPlan) =>
  Promise.all([
    play(root.querySelector(".turn-server"), [{ ...along(plan, 0), opacity: 1 }, { ...along(plan, 0.3), opacity: 0 }], { duration: 260, easing: "cubic-bezier(.4,0,.8,.6)" }),
    play(root.querySelector(".turn-seams"), [{ opacity: 0.7 }, { opacity: 0 }], { duration: 320 }),
  ]);

/** Crumbs jump up where the knife goes in. */
function crumble({ play, all }: Pick<Tools, "play" | "all">, doing: Promise<void>[]) {
  all(".turn-crumb").forEach((el, i) => {
    const side = i % 2 ? 1 : -1;
    const [far, high] = [1.4 + ((i * 7) % 5) * 0.7, 3 + ((i * 5) % 4) * 1.4];
    const turn = (part: number) => `rotate(${side * 220 * part}deg)`;
    doing.push(
      play(
        el,
        [
          { transform: "translate(0, 0) scale(.3)", opacity: 0, easing: "cubic-bezier(.1,.7,.4,1)" },
          { transform: `translate(${side * far * 0.5}px, ${-high}px) ${turn(0.45)}`, opacity: 1, offset: 0.36, easing: "cubic-bezier(.6,0,.9,.6)" },
          { transform: `translate(${side * far}px, .6px) ${turn(1)}`, opacity: 1, offset: 0.74 },
          { transform: `translate(${side * far * 1.15}px, .8px) ${turn(1.1)}`, opacity: 0 },
        ],
        { duration: 460, delay: Number(el.dataset.side) * SECOND + KNIFE.poise + 20 + (i % 5) * 22 },
      ),
    );
  });
}

async function mend({ to, play, wait, root, cues }: Tools, plan: CutPlan) {
  await wait(cues.loaded(to));
  if (cues.wanted() !== to) return;
  const steps = 22;
  const frames = Array.from({ length: steps + 1 }, (_, i): Keyframe => {
    const t = i / steps;
    return { ...along(plan, 0.62 * (1 - t) ** 2.6), opacity: Math.min(1, t / 0.16) };
  });
  const rest = root.querySelector(".turn-rest");
  await Promise.all([
    play(root.querySelector(".turn-way"), frames, { duration: 720 }),
    // What is written beside the piece comes back with it.
    play(rest, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 400 }),
  ]);
  cues.swap(to);
  // It is on the whole cake itself now.
  await Promise.all([play(rest, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 }), letGo({ play, root }, plan)]);
}

/** How far a coat of glaze is let down, in parts of the picture (Glaze in Turn.tsx says for each coat). */
async function pour({ to, play, wait, all, root, cues }: Tools) {
  cues.loaded(to).catch(() => undefined);
  const coats = [...root.querySelectorAll<SVGElement>(".turn-coat")];
  const place = (coat: SVGElement, name: "above" | "over" | "below") => ({ transform: `translateY(${coat.dataset[name]}%)` });
  const down = 640;
  const cover = coats.map((coat) => play(coat, [place(coat, "above"), place(coat, "over")], { duration: down, easing: "cubic-bezier(.5,.06,.62,.86)" }));
  // Every finger runs at its own speed: the long ones get ahead of the edge they come from.
  const fingers = all(".turn-finger").map((el) => play(el, [{ transform: `translateY(${-Number(el.dataset.len)}px)` }, { transform: "none" }], { duration: down * 0.92, delay: down * 0.08, easing: "cubic-bezier(.4,0,.6,1)" }));
  await Promise.all([...cover, ...fingers]);
  root.dataset.holding = "true";
  // Under the glaze a change of mind costs nothing: what comes out is what is wanted by then.
  let next: string;
  do {
    do {
      next = cues.wanted();
      await wait(cues.loaded(next));
    } while (next !== cues.wanted());
    const drawn = cues.drawn(next);
    cues.swap(next);
    await wait(drawn);
  } while (next !== cues.wanted());
  delete root.dataset.holding;
  const off = 680;
  await Promise.all([
    ...coats.map((coat) => play(coat, [place(coat, "over"), place(coat, "below")], { duration: off, easing: "cubic-bezier(.38,.1,.75,.72)" })),
    // A few drops stay behind and run after it.
    ...all(".turn-drop").map((el) => play(el, [{ transform: `translateY(${el.dataset.len}px)` }, { transform: "none" }], { duration: off * 0.6, easing: "cubic-bezier(.3,0,.6,1)" })),
    play(root.parentElement?.querySelector("[data-view]:not([data-waiting])"), [{ transform: "scale(1.05)" }, { transform: "none" }], { duration: off + 120, easing: "cubic-bezier(.2,.7,.3,1)", fill: "none" }),
  ]);
}
