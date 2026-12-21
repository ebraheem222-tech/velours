"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import { pickText, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import type { HomeSectionData } from "@/lib/types";
import { FramesPlayer } from "./FramesPlayer";
import { SceneVideo } from "./SceneVideo";

type Cinema = Extract<HomeSectionData, { type: "cinema" }>;

/** A link the bakery typed: a page of the store ("/shop") gets the visitor's language in front. */
function linkFor(href: string, locale: Locale) {
  if (href.startsWith("/") && !href.startsWith("//")) return `/${locale}${href === "/" ? "" : href}`;
  return href;
}

/**
 * A cinematic scene: the bakery's own video across the whole screen (or a cinema strip), with a few
 * words over it. It plays by itself while on screen, or, in "scroll" mode, the section holds still
 * while the visitor scrolls the film forwards and back.
 */
export function CinemaScene({ s, locale, m }: { s: Cinema; locale: Locale; m: Messages }) {
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  // Frames are always moved by scrolling.
  const scroll = s.mode === "scroll" || Boolean(s.frames);

  useEffect(() => {
    const el = section.current;
    const frame = el?.querySelector<HTMLElement>(".cinema-frame");
    if (!scroll || !el || !frame) return;
    let waiting = 0;
    const read = () => {
      waiting = 0;
      const top = el.getBoundingClientRect().top;
      progress.current = Math.min(1, Math.max(0, -top / Math.max(1, el.offsetHeight - frame.offsetHeight)));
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
    };
  }, [scroll]);

  if (!s.video && !s.frames) return null;
  const title = pickText(s.title, locale);
  const body = pickText(s.body, locale);
  const cta = pickText(s.cta, locale);
  const headingId = `h-${s.id}`;
  return (
    <section
      ref={section}
      className="cinema"
      data-size={s.size}
      data-align={s.align}
      data-mode={scroll ? "scroll" : "play"}
      style={{ "--shade": s.shade / 100 } as CSSProperties}
      aria-labelledby={title ? headingId : undefined}
    >
      <div className="cinema-frame">
        {s.frames ? (
          <FramesPlayer frames={s.frames} progress={progress} className="cinema-video" />
        ) : s.video ? (
          <SceneVideo video={s.video} poster={s.poster} locale={locale} m={m} sound={s.sound} progress={scroll ? progress : undefined} className="cinema-video" />
        ) : null}
        <div className="cinema-veil" aria-hidden="true" />
        {title || body || (cta && s.href) ? (
          <div className="wrap cinema-copy">
            {title ? (
              <h2 id={headingId} className="display t-1 cinema-title">
                {title}
              </h2>
            ) : null}
            {body ? <p className="lede cinema-body">{body}</p> : null}
            {cta && s.href ? (
              <Link href={linkFor(s.href, locale)} className="btn btn-primary cinema-cta">
                {cta}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
