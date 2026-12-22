"use client";

import { useEffect, useRef, useState } from "react";
import { MediaPicker } from "@/components/Media";
import { Spinner } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { fmt, useT } from "@/lib/locale";
import type { Kind } from "@/lib/product-kinds";
import { Card } from "./parts";
import type { ProductForm } from "./useProductForm";

// Without HEIC in this list an iPhone hands over a JPEG of the photo by itself.
const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

/** Photos are on the page the moment they are chosen; they travel while the rest is filled in. */
export function Photos({ form, kind, editable }: { form: ProductForm; kind: Kind; editable: boolean }) {
  const t = useT(productsT);
  const { f, photos, mediaById } = form;
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [library, setLibrary] = useState(false);
  const add = useRef(photos.add);
  add.current = photos.add;

  // A photo copied elsewhere can be pasted anywhere on the page.
  useEffect(() => {
    if (!editable) return;
    const paste = (e: ClipboardEvent) => {
      // A cell copied from a table comes as text and as a picture of itself: the text is what is meant.
      if (e.clipboardData?.types.includes("text/plain") && e.target instanceof HTMLElement && e.target.matches("input, textarea")) return;
      const files = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      add.current(files);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [editable]);

  const take = (e: { target: HTMLInputElement }) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length) photos.add(files);
  };
  return (
    <Card title={t.photos} hint={t.photosHint[kind]}>
      <input ref={input} type="file" hidden multiple accept={ACCEPT} onChange={take} data-photos="" />
      <input ref={camera} type="file" hidden accept="image/*" capture="environment" onChange={take} />
      {f.media.length ? (
        <ul className="pf-photos">
          {f.media.map((m, i) => {
            const media = mediaById[m.mediaId];
            const state = photos.state[m.mediaId];
            const isVideo = media?.kind === "VIDEO";
            const url = photos.url(m.mediaId);
            return (
              <li key={m.mediaId} data-state={state}>
                <span className="pf-photo">
                  {url ? isVideo ? <video src={`${url}#t=0.5`} muted playsInline preload="metadata" /> : <img src={url} alt={fmt(t.photoN, { n: i + 1 })} /> : null}
                  {state === "sending" ? (
                    <span className="pf-photo-state" role="status">
                      <Spinner /> {t.sending}
                    </span>
                  ) : state === "failed" ? (
                    <span className="pf-photo-state" data-bad="">
                      {t.failed}
                      <button type="button" className="btn btn-small" onClick={() => photos.again(m.mediaId)}>
                        {t.again}
                      </button>
                    </span>
                  ) : null}
                  <button type="button" className="pf-x" aria-label={fmt(t.removePhoto, { n: i + 1 })} onClick={() => photos.remove(m.mediaId)}>
                    ×
                  </button>
                </span>
                {m.role === "HERO" ? (
                  <b className="pf-photo-role">{t.main}</b>
                ) : !isVideo ? (
                  <>
                    {kind !== "cake" ? null : m.role === "HOVER" ? (
                      <span className="pf-photo-role">{t.inside}</span>
                    ) : (
                      <button type="button" className="link small" onClick={() => photos.makeInside(m.mediaId)}>
                        {t.makeInside}
                      </button>
                    )}
                    <button type="button" className="link small" onClick={() => photos.makeMain(m.mediaId)}>
                      {t.makeMain}
                    </button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {editable ? <div
        className="pf-drop"
        data-over={over || undefined}
        data-small={f.media.length ? true : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          photos.add([...e.dataTransfer.files]);
        }}
      >
        <span className="pf-drop-text">{t.photosDrop}</span>
        <button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>
          {t.photosPick}
        </button>
        <button type="button" className="btn pf-camera" onClick={() => camera.current?.click()}>
          {t.camera}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setLibrary(true)}>
          {t.library}
        </button>
      </div> : null}
      {library ? <MediaPicker picked={f.media.map((m) => m.mediaId)} onClose={() => setLibrary(false)} onPick={(m) => photos.addStored(m)} /> : null}
    </Card>
  );
}
