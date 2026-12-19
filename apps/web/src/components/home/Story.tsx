"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { pickText, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import { useRich3D } from "@/lib/motion";
import type { HomeSectionData, ProductCard } from "@/lib/types";
import type { StageLook } from "@/three/Stage";
import { productSpec } from "@/three/spec";
import { Picture } from "../Picture";

const StoryScene = dynamic(() => import("@/three/StoryScene"), { ssr: false });

type StorySection = Extract<HomeSectionData, { type: "story" }>;

/**
 * "How a cake is made" in five stages. On large screens with motion allowed, the section is pinned
 * while the visitor scrolls and the 3D cake is built stage by stage (GSAP ScrollTrigger reads the
 * scroll position). Elsewhere the five stages are a plain list beside a still picture.
 */
export function Story({ s, locale, m, look, product }: { s: StorySection; locale: Locale; m: Messages; look: StageLook; product: ProductCard | null }) {
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [stage, setStage] = useState(0);
  const [live, setLive] = useState(false);
  const [motion, setMotion] = useState(false);
  const [near, setNear] = useState(false);
  const rich = useRich3D();
  const spec = useMemo(() => (product ? productSpec(product) : null), [product]);

  // The pinned layout is CSS (media query). Scroll progress is measured only when it applies.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    const update = () => setMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Create the 3D scene only when the visitor is about to reach the section.
  useEffect(() => {
    const el = section.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: "100% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    if (!motion || !section.current) return;
    let revert: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (cancelled || !section.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const ctx = gsap.context(() => {
        ScrollTrigger.create({
          trigger: section.current,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.6,
          onUpdate: (self) => {
            progress.current = self.progress;
            setStage(Math.min(4, Math.floor(self.progress * 5)));
          },
        });
      }, section);
      revert = () => ctx.revert();
    })();
    return () => {
      cancelled = true;
      revert?.();
    };
  }, [motion]);

  const still = product?.hoverImage ?? product?.image ?? null;
  const title = pickText(s.title, locale);

  return (
    <section ref={section} className="story" data-motion={motion ? "true" : "false"} aria-labelledby="h-story">
      <div className="story-sticky">
        <div className="wrap story-grid">
          <div className="story-copy">
            <h2 id="h-story" className="display t-2">
              {title}
            </h2>
            <p className="lede mt-4 muted">{pickText(s.intro, locale)}</p>
            <ol className="story-stages mt-10">
              {s.stages.map((st, i) => (
                <li key={i} className="story-stage" data-active={motion ? (i === stage ? "true" : "false") : "true"} aria-current={motion && i === stage ? "step" : undefined}>
                  <span className="story-count small num">{fmt(m.home.stage, { n: i + 1 })}</span>
                  <h3 className="display t-3 mt-2">{pickText(st.title, locale)}</h3>
                  <p className="mt-2">{pickText(st.text, locale)}</p>
                  {i === 4 && product ? (
                    <Link href={`/${locale}/p/${product.slug}`} className="section-link mt-4 inline-block">
                      {m.home.orderThis}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ol>
            {motion ? (
              <div className="story-progress" aria-hidden="true">
                <span style={{ transform: `scaleX(${(stage + 1) / 5})` }} />
              </div>
            ) : null}
          </div>
          <div className="story-visual" data-live={live ? "true" : "false"}>
            {still ? <Picture media={still} locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" alt={product ? pickText(product.name, locale) : ""} className="story-still" /> : null}
            {motion && rich && near && spec ? <StoryScene spec={spec} look={look} label={title} progress={progress} className="story-live" onReady={() => setLive(true)} /> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
