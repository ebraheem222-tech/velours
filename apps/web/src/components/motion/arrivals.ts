/*
 * Things arriving as the visitor comes to them, where the stylesheet cannot do it alone.
 *
 * On a computer that is CSS driven by the scroll position (motion.css). It does not serve a phone: a
 * heading there is 60 pixels high, so its whole entrance would be over at the lower edge of the
 * screen, in the instant a thumb takes to push the page past it. And browsers that do not know
 * scroll-driven animation (iPhones before iOS 26, Firefox) would show none at all. There each part
 * plays its entrance once, in its own time, when it has come a little way up the screen.
 *
 * Nothing is hidden before this script runs: it only marks what is still below the screen
 * (data-come="wait"), and gives it its cue (data-come="now"). See motion.css for what they look like.
 */

/** Words, cards and rows: on every phone. */
const PARTS =
  ".section-head, .signature-copy, .builder-copy, .weddings-copy, .atelier-grid > *, .newsletter-grid > *, .review, .card-feature, .product-grid > :is(.card, li), .rail > .card";
/** What phones too move with the scrolling, if the browser can. */
const SCENERY = ".signature-visual picture, .builder-visual picture, .weddings-visual picture, .drip-edge, [data-layout='loges'] .collection, [data-layout='drops'] .flavour";

/** Watches the page until `signal` ends it. Call it only for visitors who have not asked for less motion. */
export function watchArrivals(signal: AbortSignal) {
  const scrollDriven = CSS.supports("animation-timeline: view()");
  if (scrollDriven && window.innerWidth >= 1024) return;
  const which = scrollDriven ? PARTS : `${PARTS}, ${SCENERY}`;
  const known = new WeakSet<Element>();

  const io = new IntersectionObserver(
    (reports) => {
      for (const { isIntersecting, target } of reports) {
        if (!isIntersecting) continue;
        (target as HTMLElement).dataset.come = "now";
        io.unobserve(target);
      }
    },
    { rootMargin: "0px 0px -9% 0px" },
  );

  const scan = () => {
    const h = window.innerHeight;
    // Measured together and marked afterwards. A section still asleep (content-visibility) cannot say
    // where its parts are, but it knows where it is itself.
    const coming = [...document.querySelectorAll<HTMLElement>(which)].filter((el) => {
      if (known.has(el)) return false;
      known.add(el);
      const section = el.closest(".home > .section");
      return (section !== null && section.getBoundingClientRect().top > h) || el.getBoundingClientRect().top > h;
    });
    for (const el of coming) {
      el.dataset.come = "wait";
      io.observe(el);
    }
  };
  scan();

  // Sections of the homepage, and other pages, come later.
  let frame = 0;
  const mo = new MutationObserver(() => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      scan();
    });
  });
  const main = document.getElementById("main");
  if (main) mo.observe(main, { childList: true, subtree: true });

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    io.disconnect();
    mo.disconnect();
    // Nothing may be left waiting for a cue that no longer comes.
    for (const el of document.querySelectorAll<HTMLElement>("[data-come]")) delete el.dataset.come;
  });
}
