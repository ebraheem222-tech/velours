"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import type { StageLook } from "@/three/Stage";
import { productSpec } from "@/three/spec";
import { fmt } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";
import { useInscription } from "@/lib/inscription";
import { cutPlan, writingSpot } from "@/lib/slice";
import { useLook } from "@/lib/theme-mode";
import { still, type Act, type Cues } from "@/lib/turn";
import type { Media, ProductDetail } from "@/lib/types";
import { CakeIllustration } from "../CakeIllustration";
import { IconRotate } from "../Icons";
import { Pour } from "../motion/Scenery";
import { Picture } from "../Picture";
import { ProductArt } from "../store/ProductCard";
import { Sheet } from "../store/Sheet";
import { CakeWriting } from "./CakeWriting";
import { Turn } from "./Turn";

const loadStage = () => import("@/three/Stage");
const Stage = dynamic(loadStage, { ssr: false, loading: () => <div className="grid h-full place-items-center"><span className="spinner" /></div> });

type View = { key: string; kind: "image" | "video" | "3d"; media?: Media; label: string };

const STAGE_SIZES = "(min-width: 1024px) 55vw, 100vw";

/** Things that look the same whole and cut open (a box of macarons) have the same picture twice: its name carries the same print of what is in it. */
function sameFile(a: Media, b: Media | undefined): boolean {
  const print = (m: Media) => /\.([0-9a-f]{10,})\.\w+$/.exec(m.url)?.[1] ?? m.url;
  return Boolean(b) && print(a) === print(b!);
}

function hasWebGL(): boolean {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * The product's pictures: the whole cake, the cake cut open, any extra photos and videos, and for
 * cakes a 3D model that can be turned. The 3D view is only loaded when someone asks for it.
 *
 * What was chosen and what is on the stage are two things: the button answers at once, the picture
 * follows as a cake would, cut with a knife or under running glaze (Turn.tsx). Whoever asked for less
 * motion gets it at once too.
 */
export function Gallery({ product, look, otherLook, colours }: { product: ProductDetail; look: StageLook; otherLook?: StageLook | null; colours?: CSSProperties }) {
  const { m, text, locale } = useStore();
  const name = text(product.name);
  const views = useMemo<View[]>(() => {
    const out: View[] = [];
    if (product.image) out.push({ key: product.image.id, kind: "image", media: product.image, label: m.product.viewPhoto });
    const known = (media: Media) => out.some((v) => v.key === media.id || sameFile(media, v.media));
    if (product.hoverImage && !known(product.hoverImage)) out.push({ key: product.hoverImage.id, kind: "image", media: product.hoverImage, label: product.anatomy ? m.product.viewSection : text(product.hoverImage.alt) || name });
    for (const g of product.gallery) {
      if (known(g)) continue;
      out.push({ key: g.id, kind: g.kind === "VIDEO" ? "video" : "image", media: g, label: g.kind === "VIDEO" ? m.product.video : text(g.alt) || name });
    }
    if (product.anatomy) out.push({ key: "3d", kind: "3d", label: m.product.view3d });
    return out;
  }, [product, m, text, name]);
  /** What was chosen, what is on the stage, and what the pointer is on its way to (a picture starts to load then). */
  const [current, setCurrent] = useState(views[0]?.key ?? "3d");
  const [onStage, setOnStage] = useState(current);
  const [soon, setSoon] = useState<string | null>(null);
  const [turn, setTurn] = useState<{ act: Act; to: View; id: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  /** The 3D view: whether it has been drawn, and who waits for that. */
  const live = useRef<{ drawn: boolean; go?: () => void }>({ drawn: false });
  const [noGl, setNoGl] = useState(false);
  const lit = useLook(look, otherLook);
  const [zoom, setZoom] = useState<Media | null>(null);
  const writing = useInscription(product.id);
  const spot = useMemo(() => writingSpot(product), [product]);
  const spec = useMemo(() => ({ ...productSpec(product), inscription: writing }), [product, writing]);
  const plan = useMemo(() => cutPlan(product), [product]);
  const view = views.find((v) => v.key === current) ?? views[0];
  const shown = views.find((v) => v.key === onStage) ?? view;
  // Somebody who starts writing a message sees the whole cake, where it goes.
  const writes = writing.length > 0;
  useEffect(() => {
    if (!writes || !spot || !product.image) return;
    setCurrent((now) => (now === "3d" ? now : product.image!.id));
  }, [writes, spot, product.image]);
  const onCake = Boolean(spot && writing && view?.media && view.media.id === product.image?.id);

  const put = (key: string) => {
    if (key !== "3d") live.current = { drawn: false };
    setOnStage(key);
  };
  const [wanted, there] = [view?.key, shown?.key];
  useEffect(() => {
    if (turn || !view || !shown || wanted === there) return;
    const seen = stage.current?.getBoundingClientRect();
    const inSight = seen && Math.min(seen.bottom, window.innerHeight) - Math.max(seen.top, 0) > seen.height * 0.2;
    if (still() || !inSight) {
      put(view.key);
      return;
    }
    const pair = [product.image?.id, product.hoverImage?.id];
    const act = !plan ? "pour" : shown.key === pair[0] && view.key === pair[1] ? "cut" : shown.key === pair[1] && view.key === pair[0] ? "mend" : "pour";
    setTurn((last) => ({ act, to: view, id: (last?.id ?? 0) + 1 }));
    // Only a new choice, or the end of a turn, starts another.
  }, [turn, wanted, there]);
  const cues: Cues = {
    wanted: () => view?.key ?? "",
    loaded: async (key) => {
      await stage.current?.querySelector<HTMLImageElement>(`[data-view="${CSS.escape(key)}"] img`)?.decode();
    },
    drawn: (key) => (key === "3d" && !live.current.drawn ? new Promise<void>((go) => (live.current.go = go)) : Promise.resolve()),
    swap: (key) => flushSync(() => put(key)),
  };
  /** The pictures in the stage: the one that is seen, and those that may be next. */
  const pictures = views.filter((v) => v.kind === "image" && [shown?.key, view?.key, turn?.to.key, soon].includes(v.key));
  /** What the large view shows: always what was chosen, even while the stage is still on its way there. */
  const large = view?.kind === "image" ? view : shown;

  const choose = (v: View) => {
    if (v.kind === "3d") {
      if (!hasWebGL()) {
        setNoGl(true);
        return;
      }
      // It loads while the glaze runs down.
      void loadStage().catch(() => undefined);
    }
    setCurrent(v.key);
  };
  /** The whole cake with what is written on it, for the piece that is cut out and for the cake beside it. */
  const whole = () =>
    product.image ? (
      <span className="gallery-zoom">
        <Picture media={product.image} locale={locale} alt="" priority sizes={STAGE_SIZES} fit="contain" />
        {written}
      </span>
    ) : null;
  const written = spot && writing ? (
    <span className="cake-writing-box">
      <CakeWriting text={writing} spot={spot} />
    </span>
  ) : null;

  return (
    <div className="gallery">
      <div ref={stage} className="gallery-stage" data-kind={shown?.kind} data-fly={product.id} style={colours}>
        <Pour wide />
        {!view && product.anatomy ? <CakeIllustration anatomy={product.anatomy} title={name} className="h-full w-full" /> : null}
        {!view && !product.anatomy ? <ProductArt product={product} locale={locale} /> : null}
        {/* One button for all pictures, so that whoever is on it stays on it when they change places. */}
        {pictures.length ? (
          <button
            type="button"
            className="gallery-zoom"
            data-waiting={shown?.kind === "image" ? undefined : "true"}
            data-morph-target={shown?.kind === "image" ? "" : undefined}
            onClick={() => large?.media && setZoom(large.media)}
            aria-label={`${m.product.zoom}: ${large?.label ?? name}`}
          >
            {pictures.map((v) => (
              <span key={v.key} className="gallery-view" data-view={v.key} data-waiting={v.key === shown?.key ? undefined : "true"}>
                <Picture media={v.media!} locale={locale} alt={`${name}, ${v.label}`} priority={v === views[0]} sizes={STAGE_SIZES} fit="contain" />
                {v.key === product.image?.id ? written : null}
              </span>
            ))}
          </button>
        ) : null}
        {shown?.kind === "video" && shown.media ? <video key={shown.key} className="gallery-view h-full w-full object-cover" data-view={shown.key} src={shown.media.url} controls playsInline muted preload="metadata" aria-label={shown.label} /> : null}
        {shown?.kind === "3d" ? (
          <div className="gallery-view" data-view={shown.key}>
            <Stage
              spec={spec}
              look={lit}
              label={name}
              interactive
              cut
              scene="product"
              className="h-full w-full"
              quality="auto"
              onReady={() => {
                live.current.drawn = true;
                live.current.go?.();
              }}
            />
            <p className="gallery-hint small">
              <IconRotate size={16} /> {m.product.rotate}
            </p>
          </div>
        ) : null}
        {turn ? (
          <Turn
            key={turn.id}
            act={turn.act}
            to={turn.to.key}
            choice={view?.key ?? ""}
            plan={plan}
            cues={cues}
            onEnd={() => setTurn(null)}
            piece={turn.act !== "pour" ? whole() : null}
            rest={turn.act !== "pour" && written ? whole() : null}
          />
        ) : null}
      </div>
      {views.length > 1 ? (
        <div className="gallery-thumbs" role="group" aria-label={name}>
          {views.map((v) => (
            <button key={v.key} type="button" className="gallery-thumb" aria-pressed={v.key === view?.key} onClick={() => choose(v)} onPointerEnter={() => setSoon(v.key)} onFocus={() => setSoon(v.key)}>
              <span className="gallery-thumb-art" aria-hidden="true">
                {v.kind === "3d" ? <IconRotate size={22} /> : v.media && v.kind === "image" ? <Picture media={v.media} locale={locale} alt="" sizes="80px" fit="contain" /> : <span className="small">▶</span>}
              </span>
              <span className="small">{v.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {noGl ? (
        <p className="small muted mt-3" role="status">
          {m.builder.noWebgl}
        </p>
      ) : null}
      {writing && !onCake && view?.kind !== "3d" ? (
        <p className="small mt-3" role="status">
          {fmt(m.cart.inscription, { text: writing })}
        </p>
      ) : null}
      {product.anatomy ? <p className="small muted mt-3">{m.product.previewNote}</p> : null}
      <ZoomSheet media={zoom} onClose={() => setZoom(null)} label={name} />
    </div>
  );
}

/** A large version of a picture. On a mouse the picture follows the pointer; on touch it scrolls. */
function ZoomSheet({ media, onClose, label }: { media: Media | null; onClose: () => void; label: string }) {
  const { m, locale } = useStore();
  const box = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={Boolean(media)} onClose={onClose} side="center" label={`${m.product.zoom}: ${label}`} closeLabel={m.common.close} className="zoom-sheet">
      {media ? (
        <div
          ref={box}
          className="zoom-box"
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" || !box.current) return;
            const r = box.current.getBoundingClientRect();
            const b = box.current;
            b.scrollLeft = ((e.clientX - r.left) / r.width) * (b.scrollWidth - b.clientWidth);
            b.scrollTop = ((e.clientY - r.top) / r.height) * (b.scrollHeight - b.clientHeight);
          }}
        >
          <Picture media={media} locale={locale} alt={label} sizes="200vw" fit="contain" className="zoom-picture" />
          <CenterOnLoad box={box} />
        </div>
      ) : null}
    </Sheet>
  );
}

/** Starts the large picture at its middle rather than its top corner. */
function CenterOnLoad({ box }: { box: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const center = () => {
      b.scrollLeft = (b.scrollWidth - b.clientWidth) / 2;
      b.scrollTop = (b.scrollHeight - b.clientHeight) / 2;
    };
    center();
    const img = b.querySelector("img");
    img?.addEventListener("load", center, { once: true });
    return () => img?.removeEventListener("load", center);
  }, [box]);
  return null;
}
