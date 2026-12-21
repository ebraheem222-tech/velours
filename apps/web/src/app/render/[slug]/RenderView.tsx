"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { THEMES, type ThemeKey } from "@velours/shared";
import Stage from "@/three/Stage";
import { setGarnishDetail } from "@/three/garnish";
import { productSpec, type CakeSpec } from "@/three/spec";
import { SCENE_SPECS, STUDIO_LOOK } from "@/three/scenes";
import { trace } from "./trace";

interface Props {
  slug: string;
  theme: ThemeKey | "studio";
  view: "section" | "whole" | "hero";
  width: number;
  height: number;
  azimuth?: number;
  elevation?: number;
  zoom?: number;
  wide?: number;
  front?: number;
  /** Light paths per pixel; 0 shows the live 3D instead. */
  samples: number;
  /** For looking at a render on screen: a colour, or "theme" for the theme's backdrop. Pictures are saved transparent. */
  background?: string;
}

interface Take {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Stops the live 3D, which would compete for the graphics card. */
  rest: () => void;
}

/** Hands the finished scene to the path tracer. */
function Shot({ take }: { take: React.RefObject<Take | null> }) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const setFrameloop = useThree((s) => s.setFrameloop);
  useEffect(() => {
    take.current = { scene, camera: camera as THREE.PerspectiveCamera, rest: () => setFrameloop("never") };
  }, [take, scene, camera, setFrameloop]);
  return null;
}

setGarnishDetail(2);

export function RenderView({ slug, theme, view, width, height, azimuth, elevation, zoom, wide, front, samples, background }: Props) {
  const [spec, setSpec] = useState<CakeSpec | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const take = useRef<Take | null>(null);
  const out = useRef<HTMLDivElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    const scene = SCENE_SPECS[slug];
    if (scene) {
      setSpec(scene);
      return;
    }
    fetch(`/api/v1/products/${encodeURIComponent(slug)}`, { headers: { "x-locale": "en" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: { product: Parameters<typeof productSpec>[0] }) => {
        const sp = productSpec(j.product);
        // ?drop=a,b leaves decorations out (for checking a render piece by piece).
        const drop = new URLSearchParams(location.search).get("drop")?.split(",") ?? [];
        setSpec(drop.length ? { ...sp, toppings: sp.toppings.filter((t) => !drop.includes(t.model)), candles: drop.includes("candles") ? null : sp.candles } : sp);
      })
      .catch((e: Error) => setError(e.message));
  }, [slug]);

  const arranged = spec?.form === "assortment";
  const prop = slug.startsWith("__prop-");

  useEffect(() => {
    if (!ready) return;
    const done = () => {
      document.documentElement.dataset.ready = "1";
    };
    if (!samples) return done();
    const shot = take.current;
    // Once only: development mode runs effects twice.
    if (!shot || busy.current) return;
    busy.current = true;
    shot.rest();
    const t0 = performance.now();
    trace(shot.scene, shot.camera, { width, height, samples, exposure: 0.78, fill: arranged && !prop, wide, front, floor: !slug.startsWith("__piece-") && !front })
      .then((canvas) => {
        out.current?.replaceChildren(canvas);
        document.documentElement.dataset.seconds = ((performance.now() - t0) / 1000).toFixed(1);
        done();
      })
      .catch((e: Error) => setError(e.message));
  }, [ready, samples, width, height, arranged, prop, wide, front, slug]);

  if (error) return <p data-render-error={error}>{error}</p>;
  if (!spec) return null;
  const look = theme === "studio" ? STUDIO_LOOK : THEMES[theme].scene;
  const behind = background === "theme" ? (theme === "studio" ? "#EFE7DC" : THEMES[theme].scene.background) : background;
  return (
    <div style={{ width, height, background: behind }}>
      <div ref={out} className="trace-out" hidden={!samples} />
      <Stage
        spec={spec}
        look={look}
        label={slug}
        cut={view !== "whole"}
        quality="high"
        azimuth={azimuth ?? 42}
        elevation={elevation ?? (view === "hero" ? 18 : 24)}
        zoom={zoom ?? (view === "hero" ? 1.0 : 1.08)}
        seed={slug.length}
        className="render-stage"
        onReady={() => setReady(true)}
      >
        <Shot take={take} />
      </Stage>
    </div>
  );
}
