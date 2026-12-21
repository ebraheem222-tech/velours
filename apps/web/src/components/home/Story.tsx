"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickText, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import { useRich3D, useSettled } from "@/lib/motion";
import { useLook } from "@/lib/theme-mode";
import type { CakeSubject, HomeSectionData } from "@/lib/types";
import type { StageLook } from "@/three/Stage";
import { productSpec } from "@/three/spec";
import { DripEdge } from "../motion/Scenery";
import { Picture } from "../Picture";
import { FramesPlayer } from "../scene/FramesPlayer";
import { SceneVideo } from "../scene/SceneVideo";

const StoryScene = dynamic(() => import("@/three/StoryScene"), { ssr: false });
const Film = dynamic(loadFilm, { ssr: false });

/** Fetches the film and starts its libraries one after another: all at once would hold the page up. */
async function loadFilm() {
  const breath = () => new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go)));
  await import("@/three/warm-three");
  await breath();
  await import("@/three/warm-fiber");
  await breath();
  return import("@/three/Film");
}

/** Where the cake stands in the film, from the left and the top: beside the words, or above them on phones. */
const PLACES: Record<"rtl" | "ltr" | "phone", [number, number]> = { rtl: [0.3, 0.53], ltr: [0.7, 0.53], phone: [0.5, 0.43] };

type StorySection = Extract<HomeSectionData, { type: "story" }>;

function rolling(on: boolean) {
  const html = document.documentElement;
  if (on) html.dataset.film = "";
  else delete html.dataset.film;
}

/**
 * "How a cake is made" in five stages. The section is pinned while the visitor scrolls and the cake is
 * built stage by stage: in the Rose themes as a film
 * that fills the screen, phones included; in the others on a small 3D stage, on large screens only.
 * Elsewhere the five stages are a plain list beside a still picture.
 */
export function Story({ s, locale, m, look, otherLook, product, theatre = false }: { s: StorySection; locale: Locale; m: Messages; look: StageLook; otherLook?: StageLook | null; product: CakeSubject | null; theatre?: boolean }) {
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [stage, setStage] = useState(0);
  const [live, setLive] = useState(false);
  const [motion, setMotion] = useState(false);
  const onReady = useCallback(() => setLive(true), []);
  const [near, setNear] = useState(false);
  // A device without WebGL or that asks to save data keeps the still picture.
  const rich = useRich3D(theatre ? 0 : 1024);
  const [large, setLarge] = useState(true);
  const lit = useLook(look, otherLook);
  const spec = useMemo(() => (product ? productSpec(product) : null), [product]);

  // The pinned layout is CSS (media query). Scroll progress is measured only when it applies.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setLarge(wide.matches);
      setMotion(!still.matches && (theatre || wide.matches));
    };
    update();
    for (const mq of [wide, still]) mq.addEventListener("change", update);
    return () => {
      for (const mq of [wide, still]) mq.removeEventListener("change", update);
    };
  }, [theatre]);

  // On a computer the film is fetched and prepared while the visitor is still looking at the top of
  // the page, once the curtain is open. Phones wait until somebody scrolls: not everybody does.
  const settled = useSettled();
  const hasClip = Boolean(s.video || s.frames);
  useEffect(() => {
    // The bakery's own film needs none of the 3D one.
    if (!(theatre && motion && rich && settled && large) || hasClip) return;
    void loadFilm();
    const timer = setTimeout(() => setNear(true), 2800);
    return () => clearTimeout(timer);
  }, [theatre, motion, rich, settled, large, hasClip]);

  // Create the 3D scene only when the visitor is about to reach the section: it takes a moment to
  // prepare, so a few screens ahead.
  useEffect(() => {
    const el = section.current;
    if (!el || near) return;
    const io = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "250% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  // Scrolling is the projector. The position is read from the page itself at every frame it moves, so
  // sections above that only get their real height when they come near can never put the film out of step.
  useEffect(() => {
    const el = section.current;
    const frame = el?.querySelector<HTMLElement>(".story-sticky");
    if (!motion || !el || !frame) return;
    let waiting = 0;
    let last = 0;
    const read = () => {
      waiting = 0;
      const top = el.getBoundingClientRect().top;
      const p = Math.min(1, Math.max(0, -top / Math.max(1, el.offsetHeight - frame.offsetHeight)));
      progress.current = p;
      setStage(Math.min(4, Math.floor(p * 5)));
      // While the film runs forward the page's header makes way; scrolling back brings it out.
      if (p <= 0.015 || p >= 0.985) rolling(false);
      else if (theatre && Math.abs(p - last) > 0.001) rolling(p > last);
      last = p;
    };
    const moved = () => {
      if (!waiting) waiting = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", moved, { passive: true });
    window.addEventListener("resize", moved);
    return () => {
      window.removeEventListener("scroll", moved);
      window.removeEventListener("resize", moved);
      cancelAnimationFrame(waiting);
      rolling(false);
    };
  }, [motion, theatre]);

  // The bakery's own frames, or else its video, take the 3D film's place.
  const frames = s.frames ?? null;
  const clip = frames ? null : (s.video ?? null);
  const scrub = clip !== null && s.videoMode === "scroll" && motion;
  const still = clip || frames ? null : (product?.hoverImage ?? product?.image ?? null);
  const title = pickText(s.title, locale);

  return (
    <>
      <section ref={section} className="story" data-motion={motion ? "true" : "false"} aria-labelledby="h-story">
        {theatre ? <DripEdge className="story-drip" flip /> : null}
        <div className="story-sticky" data-live={theatre && live ? "true" : undefined}>
          {theatre && frames ? (
            <div className="story-film story-clip-film">
              <FramesPlayer frames={frames} progress={progress} label={title} onShown={onReady} />
            </div>
          ) : null}
          {theatre && clip ? (
            <div className="story-film story-clip-film">
              <SceneVideo video={clip} poster={s.poster} locale={locale} m={m} progress={scrub ? progress : undefined} onShown={onReady} sizes="100vw" />
            </div>
          ) : null}
          {theatre && !clip && !frames && motion && rich && near && spec ? (
            <Film
              key={large ? "wide" : "phone"}
              spec={spec}
              progress={progress}
              label={title}
              place={PLACES[!large ? "phone" : locale === "en" ? "ltr" : "rtl"]}
              phone={!large}
              rtl={locale !== "en"}
              className="story-film"
              onReady={onReady}
            />
          ) : null}
          <div className="wrap story-grid">
            <div className="story-copy">
              <h2 id="h-story" className="display t-2">
                {title}
              </h2>
              <p className="lede mt-4 muted">{pickText(s.intro, locale)}</p>
              <ol className="story-stages mt-10">
                {s.stages.map((st, i) => (
                  <li key={i} className="story-stage" data-active={motion ? (i === stage ? "true" : "false") : "true"} aria-current={motion && i === stage ? "step" : undefined}>
                    <span className="story-count small num" data-n={i + 1}>
                      <span className={theatre ? "sr-only" : undefined}>{fmt(m.home.stage, { n: i + 1 })}</span>
                    </span>
                    <h3 className="display t-3 mt-2">{pickText(st.title, locale)}</h3>
                    <div className="story-more">
                      <div>
                        <p className="mt-2">{pickText(st.text, locale)}</p>
                        {i === 4 && product ? (
                          <Link href={`/${locale}/p/${product.slug}`} className="section-link mt-4 inline-block">
                            {m.home.orderThis}
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              {motion ? (
                <div className="story-progress" aria-hidden="true" data-stage={stage + 1}>
                  <span style={{ transform: `scaleX(${(stage + 1) / 5})` }} />
                </div>
              ) : null}
            </div>
            <div className="story-visual" data-live={live ? "true" : "false"}>
              {still ? <Picture media={still} locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" alt={product ? pickText(product.name, locale) : ""} className="story-still" /> : null}
              {!theatre && frames ? <FramesPlayer frames={frames} progress={progress} label={title} onShown={onReady} className="story-clip" /> : null}
              {!theatre && clip ? (
                <SceneVideo video={clip} poster={s.poster} locale={locale} m={m} progress={scrub ? progress : undefined} onShown={onReady} sizes="(min-width: 1024px) 50vw, 100vw" className="story-clip" />
              ) : null}
              {!theatre && !clip && !frames && motion && rich && near && spec ? <StoryScene spec={spec} look={lit} label={title} progress={progress} className="story-live" onReady={onReady} /> : null}
            </div>
          </div>
        </div>
      </section>
      {theatre ? <DripEdge className="over-next after-story" /> : null}
    </>
  );
}
