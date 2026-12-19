"use client";

import { useEffect, useState } from "react";
import { THEMES, type ThemeKey } from "@velours/shared";
import Stage from "@/three/Stage";
import { productSpec, type CakeSpec } from "@/three/spec";
import { SCENE_SPECS, STUDIO_LOOK } from "@/three/scenes";

interface Props {
  slug: string;
  theme: ThemeKey | "studio";
  view: "section" | "whole" | "hero";
  width: number;
  height: number;
  azimuth?: number;
  elevation?: number;
  /** For looking at a render on screen: a colour, or "theme" for the theme's backdrop. Pictures are saved transparent. */
  background?: string;
}

export function RenderView({ slug, theme, view, width, height, azimuth, elevation, background }: Props) {
  const [spec, setSpec] = useState<CakeSpec | null>(null);
  const [error, setError] = useState("");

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

  if (error) return <p data-render-error={error}>{error}</p>;
  if (!spec) return null;
  const look = theme === "studio" ? STUDIO_LOOK : THEMES[theme].scene;
  return (
    <div style={{ width, height, background: background === "theme" ? (theme === "studio" ? "#EFE7DC" : THEMES[theme].scene.background) : background }}>
    <Stage
      spec={spec}
      look={look}
      label={slug}
      cut={view !== "whole"}
      quality="high"
      azimuth={azimuth ?? (view === "whole" ? 70 : 42)}
      elevation={elevation ?? (view === "hero" ? 18 : 24)}
      zoom={view === "hero" ? 1.0 : 1.08}
      seed={slug.length}
      className="render-stage"
      onReady={() => {
        document.documentElement.dataset.ready = "1";
      }}
    />
    </div>
  );
}
