"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import type { Media } from "@/lib/types";
import { Picture } from "../Picture";

/** Visitors who asked for less motion, or to save data, get the still picture and a button to play. */
function calmVisitor() {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return still || Boolean(c?.saveData) || /(^|-)2g$/.test(c?.effectiveType ?? "");
}

const last = <T,>(list: T[]) => list[list.length - 1];

type Props = {
  video: Media;
  poster?: Media | null;
  locale: Locale;
  m: Messages;
  className?: string;
  fit?: "cover" | "contain";
  sizes?: string;
  /** At the top of the page: the poster is the page's main picture and the video loads right away. */
  priority?: boolean;
  /** Visitors may turn the sound on (a video always starts silent: browsers allow nothing else). */
  sound?: boolean;
  /** A pause button. Anything that moves for longer than a few seconds must be possible to stop. */
  controls?: boolean;
  /**
   * The film follows the page instead of playing: 0 is its first frame, 1 its last. The visitor
   * scrolls it forwards and back.
   */
  progress?: MutableRefObject<number>;
  /** Called once the video has a picture on screen. */
  onShown?: () => void;
};

/**
 * The bakery's own video in a scene. It is fetched only when it comes near the screen, plays only
 * while on screen (off screen it pauses and costs nothing), and appears over its poster once it has
 * a picture to show, so nothing ever flashes black.
 */
export function SceneVideo({ video, poster, locale, m, className = "", fit = "cover", sizes = "100vw", priority = false, sound = false, controls = true, progress, onShown }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(priority);
  const [shown, setShown] = useState(false);
  const [calm, setCalm] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [running, setRunning] = useState(false);
  const [muted, setMuted] = useState(true);
  const scrub = progress !== undefined;
  const onShownRef = useRef(onShown);
  useEffect(() => {
    onShownRef.current = onShown;
  });

  useEffect(() => {
    const quiet = calmVisitor();
    setCalm(quiet);
    if (quiet) setStopped(true);
  }, []);

  // At the top of the page the video may have its first picture before this script runs, when
  // nothing was listening yet: look once it does.
  useEffect(() => {
    const v = film.current;
    if (v && v.readyState >= 2) {
      setShown(true);
      onShownRef.current?.();
    }
  }, [near]);

  // Fetched a screen ahead of the visitor, never before.
  useEffect(() => {
    const el = box.current;
    if (near || !el) return;
    const io = new IntersectionObserver((seen) => last(seen)?.isIntersecting && setNear(true), { rootMargin: "100% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  // Plays while on screen, unless the visitor stopped it.
  useEffect(() => {
    const v = film.current;
    const el = box.current;
    if (!v || !el || !near || scrub) return;
    v.muted = muted;
    const io = new IntersectionObserver(
      (seen) => {
        if (last(seen)?.isIntersecting && !stopped) void v.play().catch(() => setStopped(true));
        else v.pause();
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, scrub, stopped, muted]);

  // Scroll is the projector: every frame the film moves a little towards where the page is, and a
  // new position is asked for only once the last one is on screen, so a slow seek never piles up.
  useEffect(() => {
    const v = film.current;
    const el = box.current;
    if (!v || !el || !near || !scrub || calm) return;
    let frame = 0;
    let then = performance.now();
    let at = -1;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const length = v.duration;
      if (!Number.isFinite(length) || length <= 0 || v.readyState < 1) return;
      const target = Math.min(1, Math.max(0, progress.current)) * Math.max(0, length - 0.05);
      const dt = Math.min(0.1, (now - then) / 1000);
      then = now;
      at = at < 0 ? target : at + (target - at) * (1 - Math.exp(-dt * 9));
      if (!v.seeking && Math.abs(v.currentTime - at) > 0.012) v.currentTime = at;
    };
    const io = new IntersectionObserver(
      (seen) => {
        cancelAnimationFrame(frame);
        if (last(seen)?.isIntersecting) {
          then = performance.now();
          frame = requestAnimationFrame(tick);
        }
      },
      { threshold: 0 },
    );
    io.observe(el);
    // Safari draws a sought frame only once the video has played: a silent start and stop.
    const wake = () => void v.play().then(() => v.pause(), () => undefined);
    v.addEventListener("loadeddata", wake, { once: true });
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      v.removeEventListener("loadeddata", wake);
    };
  }, [near, scrub, calm, progress]);

  const play = () => {
    const v = film.current;
    if (!v) return;
    setNear(true);
    setStopped(false);
    void v.play().catch(() => setStopped(true));
  };
  const pause = () => {
    film.current?.pause();
    setStopped(true);
  };

  const showFilm = !(scrub && calm);
  return (
    <div ref={box} className={`scene-video ${className}`} data-shown={shown && showFilm ? "true" : "false"}>
      {poster ? <Picture media={poster} locale={locale} priority={priority} sizes={sizes} fit={fit} alt="" className="scene-video-poster" /> : null}
      {showFilm ? (
        <video
          ref={film}
          className="scene-video-film"
          src={near ? video.url : undefined}
          muted
          loop={!scrub}
          playsInline
          disablePictureInPicture
          preload={!near ? "none" : scrub || priority ? "auto" : "metadata"}
          width={video.width ?? undefined}
          height={video.height ?? undefined}
          aria-hidden="true"
          tabIndex={-1}
          style={{ objectFit: fit }}
          onLoadedData={() => {
            setShown(true);
            onShown?.();
          }}
          onPlaying={() => setRunning(true)}
          onPause={() => setRunning(false)}
        />
      ) : null}
      {controls && !scrub ? (
        <div className="scene-video-tools">
          {sound && running ? (
            <button
              type="button"
              className="scene-video-button"
              aria-pressed={!muted}
              aria-label={muted ? m.scene.soundOn : m.scene.soundOff}
              title={muted ? m.scene.soundOn : m.scene.soundOff}
              onClick={() => {
                const v = film.current;
                if (v) v.muted = !muted;
                setMuted(!muted);
              }}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
                {muted ? <path d="M16 9l5 6m0-6l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />}
              </svg>
            </button>
          ) : null}
          <button type="button" className="scene-video-button" aria-label={running ? m.scene.pause : m.scene.play} title={running ? m.scene.pause : m.scene.play} onClick={running ? pause : play}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              {running ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /> : <path d="M8 5l11 7-11 7z" fill="currentColor" />}
            </svg>
          </button>
        </div>
      ) : null}
    </div>
  );
}
