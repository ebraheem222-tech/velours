"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { StageLook } from "@/three/Stage";
import { productSpec } from "@/three/spec";
import { useStore } from "@/lib/store-context";
import type { Media, ProductDetail } from "@/lib/types";
import { CakeIllustration } from "../CakeIllustration";
import { IconRotate } from "../Icons";
import { Picture } from "../Picture";
import { Sheet } from "../store/Sheet";

const Stage = dynamic(() => import("@/three/Stage"), { ssr: false, loading: () => <div className="grid h-full place-items-center"><span className="spinner" /></div> });

type View = { key: string; kind: "image" | "video" | "3d"; media?: Media; label: string };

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
 */
export function Gallery({ product, look }: { product: ProductDetail; look: StageLook }) {
  const { m, text, locale } = useStore();
  const name = text(product.name);
  const views = useMemo<View[]>(() => {
    const out: View[] = [];
    if (product.image) out.push({ key: product.image.id, kind: "image", media: product.image, label: m.product.viewPhoto });
    if (product.hoverImage) out.push({ key: product.hoverImage.id, kind: "image", media: product.hoverImage, label: m.product.viewSection });
    for (const g of product.gallery) {
      if (out.some((v) => v.key === g.id)) continue;
      out.push({ key: g.id, kind: g.kind === "VIDEO" ? "video" : "image", media: g, label: g.kind === "VIDEO" ? m.product.video : text(g.alt) || name });
    }
    if (product.anatomy) out.push({ key: "3d", kind: "3d", label: m.product.view3d });
    return out;
  }, [product, m, text, name]);
  const [current, setCurrent] = useState(views[0]?.key ?? "3d");
  const [noGl, setNoGl] = useState(false);
  const [zoom, setZoom] = useState<Media | null>(null);
  const spec = useMemo(() => productSpec(product), [product]);
  const view = views.find((v) => v.key === current) ?? views[0];

  const choose = (v: View) => {
    if (v.kind === "3d" && !hasWebGL()) {
      setNoGl(true);
      return;
    }
    setCurrent(v.key);
  };

  return (
    <div className="gallery">
      <div className="gallery-stage" data-kind={view?.kind}>
        {!view ? (
          product.anatomy ? <CakeIllustration anatomy={product.anatomy} title={name} className="h-full w-full" /> : null
        ) : view.kind === "3d" ? (
          <>
            <Stage spec={spec} look={look} label={name} interactive cut className="h-full w-full" quality="auto" />
            <p className="gallery-hint small">
              <IconRotate size={16} /> {m.product.rotate}
            </p>
          </>
        ) : view.kind === "video" && view.media ? (
          <video className="h-full w-full object-cover" src={view.media.url} controls playsInline muted preload="metadata" aria-label={view.label} />
        ) : view.media ? (
          <button type="button" className="gallery-zoom" onClick={() => setZoom(view.media!)} aria-label={`${m.product.zoom}: ${view.label}`}>
            <Picture media={view.media} locale={locale} alt={`${name}, ${view.label}`} priority={view === views[0]} sizes="(min-width: 1024px) 55vw, 100vw" fit="contain" />
          </button>
        ) : null}
      </div>
      {views.length > 1 ? (
        <div className="gallery-thumbs" role="group" aria-label={name}>
          {views.map((v) => (
            <button key={v.key} type="button" className="gallery-thumb" aria-pressed={v.key === view?.key} onClick={() => choose(v)}>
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
      <p className="small muted mt-3">{m.product.previewNote}</p>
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
