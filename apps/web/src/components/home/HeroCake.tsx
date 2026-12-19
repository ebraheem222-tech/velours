"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { Locale } from "@velours/shared";
import type { StageLook } from "@/three/Stage";
import { productSpec } from "@/three/spec";
import { useRich3D } from "@/lib/motion";
import type { Media, ProductCard } from "@/lib/types";
import { Picture } from "../Picture";
import { CakeIllustration } from "../CakeIllustration";

const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

/**
 * The featured cake, cut open. A still picture is shown at once (it is the page's largest image);
 * on large screens the live 3D cake takes its place once the page is idle, and turns a little
 * towards the pointer.
 */
export function HeroCake({
  product,
  poster,
  look,
  locale,
  label,
  className,
  sizes = "(min-width: 1024px) 55vw, 100vw",
}: {
  product: ProductCard;
  poster: Media | null;
  look: StageLook;
  locale: Locale;
  label: string;
  className?: string;
  sizes?: string;
}) {
  const rich = useRich3D();
  const [live, setLive] = useState(false);
  const spec = useMemo(() => productSpec(product), [product]);
  return (
    <div className={`hero-cake ${className ?? ""}`} data-live={live ? "true" : "false"}>
      <div className="hero-still">
        {poster ? (
          <Picture media={poster} locale={locale} priority sizes={sizes} fit="contain" alt={label} />
        ) : product.anatomy ? (
          <CakeIllustration anatomy={product.anatomy} title={label} className="h-full w-full" />
        ) : null}
      </div>
      {rich ? <Stage spec={spec} look={look} label={label} sway className="hero-live" onReady={() => setLive(true)} /> : null}
    </div>
  );
}
