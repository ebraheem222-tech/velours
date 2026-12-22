/*
 * A cake on its way into the small basket (components/cart/MiniBasket.tsx). A copy of its picture is
 * lifted off the page, flies over in a bow, as something thrown does, and drops in; the basket gives
 * way, what lies in it hops, and some sugar jumps out. The bag itself is already up to date by then:
 * nobody waits for this, and without it (less motion asked for, an older browser) the cake is simply
 * there.
 */

export interface Arrival {
  id: number;
  /** When it was put in (performance.now()). */
  at: number;
  productId: string;
  /** Where its picture is on the screen, and the picture itself. */
  from: { x: number; y: number; size: number } | null;
  picture: string | null;
}

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const beat = () => new Promise<void>((go) => requestAnimationFrame(() => go()));

/** Where the picture of this product is on the screen, if it is: its square, whatever the frame around it. */
export function pictureSpot(productId: string): Pick<Arrival, "from" | "picture"> {
  const its = `[data-fly="${CSS.escape(productId)}"]`;
  const el = document.querySelector<HTMLElement>(`dialog[open] ${its}`) ?? document.querySelector<HTMLElement>(its);
  const r = el?.getBoundingClientRect();
  if (!el || !r?.width) return { from: null, picture: null };
  const img = [...el.querySelectorAll("img")].find((i) => i.complete && i.naturalWidth > 0 && i.currentSrc && getComputedStyle(i).opacity !== "0" && getComputedStyle(i).visibility !== "hidden");
  const size = Math.min(r.width, r.height);
  // Off the screen, it sets out from just behind the edge.
  const y = Math.min(window.innerHeight + size * 0.2, Math.max(-size * 0.6, r.top + r.height / 2));
  return { from: { x: r.left + r.width / 2, y, size }, picture: img?.currentSrc ?? null };
}

/** The smallest version of a picture that is still sharp in flight. */
export function smallPicture(sources: { type: string; srcSet: string }[], url: string): string {
  const webp = sources.find((s) => s.type === "image/webp") ?? sources[0];
  return webp?.srcSet.trim().split(/\s+/)[0] ?? url;
}

/** How long a cake takes to drop into the basket from rest, in milliseconds. */
const FALL = 190;

/**
 * Carries the picture to the newest cake's place in the basket; done when it is just above it. Tells how
 * long the rest of the way takes at the speed it arrives with.
 */
export async function carryTo(basket: HTMLElement | null, { productId, from: before, picture }: Arrival, signal: AbortSignal): Promise<number> {
  if (!basket || !before || !picture || calm() || document.hidden || !("showPopover" in HTMLElement.prototype)) return FALL;
  // The panel the basket is in opens at this very moment, and the picture has to be laid over it.
  const sheet = basket.closest("dialog");
  for (let i = 0; i < 20 && sheet && !sheet.open; i++) await beat();
  const place = basket.querySelector<HTMLElement>("[data-fresh]");
  if (!place || signal.aborted) return FALL;

  // The panel is still sliding in: its place is where it will be.
  const r = place.getBoundingClientRect();
  let left = r.left;
  if (sheet?.classList.contains("sheet-end")) {
    const s = sheet.getBoundingClientRect();
    const rtl = getComputedStyle(sheet).direction === "rtl";
    left += (rtl ? 0 : document.documentElement.clientWidth - s.width) - s.left;
  }
  // The quick view has just grown by the basket's row, and its picture has moved with it.
  const from = (sheet?.classList.contains("sheet-center") && pictureSpot(productId).from) || before;
  const to = { x: left + r.width / 2, y: r.top + r.height / 2 - r.height * DROP, size: r.width };

  const layer = document.createElement("div");
  layer.className = "flight";
  layer.popover = "manual";
  layer.setAttribute("aria-hidden", "true");
  const [across, up, turn] = [document.createElement("span"), document.createElement("span"), document.createElement("img")];
  turn.alt = "";
  turn.src = picture;
  turn.style.width = turn.style.height = `${from.size}px`;
  turn.style.margin = `${-from.size / 2}px`;
  // A photograph with a background is cut round in the basket, so it flies like that.
  if (place.querySelector(".basket-photo")) {
    turn.style.objectFit = "cover";
    turn.style.borderRadius = "50%";
  }
  up.append(turn);
  across.append(up);
  layer.append(across);
  document.body.append(layer);
  const clear = () => layer.remove();
  signal.addEventListener("abort", clear);
  await Promise.race([turn.decode().catch(() => undefined), new Promise((go) => setTimeout(go, 260))]);
  if (signal.aborted) return FALL;
  layer.showPopover();

  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const far = Math.hypot(dx, dy);
  const duration = Math.min(1050, Math.max(760, 620 + far * 0.35));
  const side = Math.sign(dx) || 1;
  const end = to.size / from.size;
  // It is small early: a cake as large as the screen cannot be thrown over anything.
  const half = Math.max(end, Math.min(1, end * 1.4));
  // Over a little higher than either end, and never out of the screen.
  const top = Math.min(from.y, to.y) - Math.max(60, Math.min(170, far * 0.2));
  const peak = Math.max(top, (from.size * half) / 2 + 10) - from.y;
  const at = `translate(${from.x}px, ${from.y}px)`;
  across.style.transform = at;

  const flying = [
    across.animate([{ transform: at }, { transform: at, offset: 0.06 }, { transform: `translate(${to.x}px, ${from.y}px)` }], { duration, easing: "cubic-bezier(.35,.1,.45,1)", fill: "forwards" }),
    // Up fast and slower, down slow and faster.
    up.animate(
      [
        { transform: "translateY(0)", easing: "cubic-bezier(.3,.4,.4,1)" },
        { transform: `translateY(${peak}px)`, offset: 0.5, easing: "cubic-bezier(.55,0,.8,.55)" },
        { transform: `translateY(${dy}px)` },
      ],
      { duration, fill: "forwards" },
    ),
    turn.animate(
      [
        { transform: "scale(1) rotate(0)", opacity: 0.2, easing: "ease-out" },
        { transform: "scale(1.02) rotate(0)", opacity: 1, offset: 0.08, easing: "cubic-bezier(.4,0,.35,1)" },
        { transform: `scale(${half}) rotate(${side * 10}deg)`, offset: 0.46, easing: "cubic-bezier(.3,0,.6,1)" },
        { transform: `scale(${end}) rotate(-2deg)`, opacity: 1 },
      ],
      { duration, fill: "forwards" },
    ),
  ];
  dust(layer, { from, to, peak, duration });
  await Promise.all(flying.map((a) => a.finished)).catch(() => undefined);
  // It goes on as the cake in the basket, which starts from this very place. The sugar is still falling.
  up.style.visibility = "hidden";
  signal.removeEventListener("abort", clear);
  setTimeout(clear, 900);
  // The second half of the way down, by the end of its curve: 2.25 times as fast as on average.
  const speed = (Math.max(0, dy - peak) / (duration / 2)) * 2.25;
  return Math.min(FALL, Math.max(60, (2 * DROP * to.size) / Math.max(0.01, speed)));
}

/** How far above its place a cake is let go, in parts of its height. */
const DROP = 0.6;

/** A little sugar comes off the cake on the way. */
function dust(layer: HTMLElement, { from, to, peak, duration }: { from: { x: number; y: number }; to: { x: number; y: number; size: number }; peak: number; duration: number }) {
  for (let i = 0; i < 11; i++) {
    const t = 0.2 + (i / 11) * 0.68;
    const ease = 1 - (1 - t) ** 2;
    const x = from.x + (to.x - from.x) * ease + (((i * 37) % 11) - 5) * 5;
    const rise = t < 0.5 ? 1 - (1 - t / 0.5) ** 2 : 1 - ((t - 0.5) / 0.5) ** 2;
    const y = t < 0.5 ? from.y + peak * rise : to.y + (from.y + peak - to.y) * rise;
    const grain = document.createElement("i");
    grain.dataset.tone = String(i % 3);
    grain.style.transform = `translate(${x}px, ${y}px)`;
    layer.append(grain);
    grain.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 0 },
        { transform: `translate(${x}px, ${y + 6}px) scale(1)`, opacity: 1, offset: 0.2 },
        { transform: `translate(${x + (((i * 53) % 9) - 4) * 3}px, ${y + 64}px) scale(.5)`, opacity: 0 },
      ],
      { duration: 720, delay: t * duration, easing: "cubic-bezier(.4,.2,.8,.7)", fill: "both" },
    );
  }
}

/** The basket in the header hops: something was put in while it was out of sight. */
export function hop(button: HTMLElement) {
  if (calm()) return;
  button.querySelector("svg")?.animate(
    [
      { transform: "none", easing: "cubic-bezier(.3,0,.5,1)" },
      { transform: "scale(1.16,.8) translateY(2px)", offset: 0.18, easing: "cubic-bezier(.1,.7,.4,1)" },
      { transform: "scale(.94,1.1) translateY(-7px) rotate(-7deg)", offset: 0.45, easing: "cubic-bezier(.5,0,.8,.6)" },
      { transform: "scale(1.12,.86) translateY(1px) rotate(2deg)", offset: 0.72 },
      { transform: "none" },
    ],
    { duration: 620, delay: 120 },
  );
}

/** The cake drops in: the basket gives way and springs back, its neighbours hop, sugar jumps out. */
export function landIn(basket: HTMLElement, fall: number) {
  if (calm()) return;
  const play = (selector: string, frames: Keyframe[], options: KeyframeAnimationOptions) => basket.querySelectorAll(selector).forEach((el, i) => el.animate(frames, { ...options, delay: (options.delay ?? 0) + i * 45 }));
  const after = 370;
  const at = (part: number) => (fall + after * part) / (fall + after);
  play(
    "[data-fresh] .basket-cake-art",
    [
      { transform: `translateY(${-DROP * 100}%)`, easing: fall < FALL * 0.7 ? "linear" : "cubic-bezier(.5,0,.9,.6)" },
      { transform: "translateY(5%) scale(1.06,.93)", offset: at(0), easing: "cubic-bezier(.2,.6,.4,1)" },
      { transform: "translateY(-13%) scale(.98,1.03)", offset: at(0.36), easing: "cubic-bezier(.5,0,.8,.6)" },
      { transform: "translateY(0) scale(1.02,.98)", offset: at(0.73) },
      { transform: "none" },
    ],
    { duration: fall + after },
  );
  const HIT = Math.max(0, fall - 20);
  play(
    ".basket-body",
    [
      { transform: "none", easing: "cubic-bezier(.2,.7,.4,1)" },
      { transform: "scale(1.09,.86) rotate(-1.5deg)", offset: 0.2, easing: "cubic-bezier(.3,0,.4,1)" },
      { transform: "scale(.96,1.06) translateY(-4%) rotate(2.5deg)", offset: 0.45, easing: "cubic-bezier(.4,0,.6,1)" },
      { transform: "scale(1.03,.97) rotate(-1.5deg)", offset: 0.68 },
      { transform: "none" },
    ],
    { duration: 640, delay: HIT },
  );
  play(
    ".basket-cake:not([data-fresh]) .basket-cake-art",
    [{ transform: "none", easing: "cubic-bezier(.2,.6,.4,1)" }, { transform: "translateY(-16%) rotate(5deg)", offset: 0.4, easing: "cubic-bezier(.6,0,.8,.6)" }, { transform: "none" }],
    { duration: 380, delay: HIT + 30 },
  );
  play(".basket-cloth", [{ transform: "none" }, { transform: "scaleY(1.16)", offset: 0.3 }, { transform: "scaleY(.93)", offset: 0.6 }, { transform: "none" }], { duration: 620, delay: HIT });
  basket.querySelectorAll<HTMLElement>(".basket-sugar > i").forEach((el, i) => {
    const out = `rotate(var(--a)) translateY(calc(var(--far) * -1)) rotate(calc(var(--a) * -1))`;
    el.animate(
      [
        { transform: "rotate(var(--a)) translateY(0) rotate(calc(var(--a) * -1)) scale(.4)", opacity: 1, easing: "cubic-bezier(.1,.7,.3,1)" },
        { transform: `${out} scale(1)`, opacity: 1, offset: 0.45, easing: "cubic-bezier(.5,0,.8,.6)" },
        { transform: `${out} translateY(2.6em) scale(.6)`, opacity: 0 },
      ],
      { duration: 780 + (i % 4) * 70, delay: HIT },
    );
  });
  // The new line in the list beside it answers.
  const line = basket.closest("dialog, main")?.querySelector("li[data-newest] .media");
  line?.animate([{ transform: "scale(.88)" }, { transform: "scale(1.06)", offset: 0.5 }, { transform: "none" }], { duration: 480, delay: HIT, easing: "cubic-bezier(.3,.8,.4,1)" });
}
