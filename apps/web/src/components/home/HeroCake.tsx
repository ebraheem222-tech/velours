"use client";

import dynamic from "next/dynamic";
import { useMemo, useState, type ReactNode } from "react";
import type { Locale } from "@velours/shared";
import type { StageLook } from "@/three/Stage";
import { productSpec } from "@/three/spec";
import { useRich3D, useSettled } from "@/lib/motion";
import { sliceStyle } from "@/lib/slice";
import { useLook } from "@/lib/theme-mode";
import type { CakeSubject, Media } from "@/lib/types";
import { Picture } from "../Picture";
import { CakeIllustration } from "../CakeIllustration";

const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

/**
 * The featured cake, cut open. Its picture is the page's largest image and stays: nothing replaces
 * it. Once the page is idle the missing slice comes back to the cake and is cut out again, and it
 * does so whenever the cake is pressed. A cake without a picture is shown as live 3D instead.
 */
export function HeroCake({
  product,
  poster,
  look,
  otherLook,
  locale,
  label,
  className,
  children,
  sizes = "(min-width: 1024px) 55vw, 100vw",
}: {
  product: CakeSubject;
  poster: Media | null;
  look: StageLook;
  /** The lighting of the theme's light or dark counterpart, used after the visitor switches. */
  otherLook?: StageLook | null;
  locale: Locale;
  label: string;
  className?: string;
  /** Laid over the cake, in the picture's own square. */
  children?: ReactNode;
  sizes?: string;
}) {
  const rich = useRich3D();
  const settled = useSettled();
  const lit = useLook(look, otherLook);
  const [live, setLive] = useState(false);
  const [round, setRound] = useState(0);
  const spec = useMemo(() => productSpec(product), [product]);
  // The slice can only be cut from the pair of pictures the store drew itself.
  const cut = useMemo(() => (poster && poster.id === product.hoverImage?.id && product.image ? sliceStyle(product) : null), [poster, product]);
  return (
    <div className={`hero-cake ${className ?? ""}`} data-live={live ? "true" : "false"} style={cut ?? undefined} onClick={cut ? () => setRound((n) => n + 1) : undefined}>
      <div className="hero-still">
        {poster ? (
          <Picture media={poster} locale={locale} priority sizes={sizes} fit="contain" alt={label} />
        ) : product.anatomy ? (
          <CakeIllustration anatomy={product.anatomy} title={label} className="h-full w-full" />
        ) : null}
      </div>
      {cut && settled ? (
        <div className="hero-slice" key={round} data-round={round} data-odd={round % 2 === 1 ? "true" : undefined} aria-hidden="true">
          <Picture media={product.image!} locale={locale} sizes={sizes} fit="contain" alt="" />
        </div>
      ) : null}
      {!poster && rich ? <Stage spec={spec} look={lit} label={label} sway scene="hero" className="hero-live" onReady={() => setLive(true)} /> : null}
      {children}
    </div>
  );
}
