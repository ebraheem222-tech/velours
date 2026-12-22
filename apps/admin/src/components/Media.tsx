"use client";

import { useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { catalog } from "@/i18n/catalog";
import { scenesT } from "@/i18n/scenes";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { useT, useText } from "@/lib/locale";
import { shrinkPhoto } from "@/lib/shrink";
import { Drawer, Pager, Spinner, toast, useErrorText } from "./ui";

export interface Media {
  id: string;
  kind: "IMAGE" | "VIDEO" | "MODEL";
  url: string;
  width: number | null;
  height: number | null;
  alt: LocalizedText | null;
  blur?: string | null;
  bytes?: number;
  mime?: string;
  isDemo?: boolean;
}

export function Thumb({ media, size = 72, className }: { media: Media | null | undefined; size?: number; className?: string }) {
  const text = useText();
  const box = { width: size, height: size, borderRadius: 6, background: "var(--a-sheet-alt)", border: "1px solid var(--a-line)", flexShrink: 0 } as const;
  if (!media) return <span className={className} style={box} />;
  if (media.kind === "IMAGE") {
    // A plain <img>: admin pictures are already resized by the API, and some are private.
    return <img src={media.url} alt={text(media.alt ?? {})} width={size} height={size} loading="lazy" className={className} style={{ ...box, objectFit: "cover" }} />;
  }
  if (media.kind === "VIDEO") {
    // Its own first moments: "#t" asks the browser for the frame half a second in.
    return <video src={`${media.url}#t=0.5`} muted playsInline preload="metadata" aria-hidden="true" width={size} height={size} className={`thumb-video ${className ?? ""}`} style={box} />;
  }
  return (
    <span className={`tiny muted grid place-items-center ${className ?? ""}`} style={box}>
      GLB
    </span>
  );
}

/** Sends one file to the library; a photo is made smaller first. */
export async function sendMedia(file: File): Promise<Media> {
  const form = new FormData();
  form.set("file", await shrinkPhoto(file));
  return api<Media>("/admin/media", { method: "POST", form });
}

/** Upload one or more files; returns the stored files in order. */
export function useUpload() {
  const qc = useQueryClient();
  const err = useErrorText();
  return useMutation({
    mutationFn: async (files: File[]) => {
      const out: Media[] = [];
      for (const f of files) out.push(await sendMedia(f));
      return out;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["media"] }),
    onError: (e) => toast(err(e), true),
  });
}

export function UploadButton({ onDone, accept, multiple = true, label }: { onDone?: (m: Media[]) => void; accept?: string; multiple?: boolean; label?: string }) {
  const t = useT(catalog);
  const c = useT(common);
  const ref = useRef<HTMLInputElement>(null);
  const upload = useUpload();
  return (
    <>
      <input
        ref={ref}
        type="file"
        hidden
        multiple={multiple}
        accept={accept ?? "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/quicktime,video/webm,video/x-matroska,.mov,.m4v,.mkv,.glb,model/gltf-binary"}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length)
            upload.mutate(files, {
              onSuccess: (m) => {
                toast(t.uploaded);
                onDone?.(m);
              },
            });
        }}
      />
      <button type="button" className="btn" disabled={upload.isPending} onClick={() => ref.current?.click()}>
        {upload.isPending ? <Spinner /> : null}
        {upload.isPending ? c.actions.uploading : (label ?? t.upload)}
      </button>
    </>
  );
}

/** Library browser for choosing pictures, with upload. */
export function MediaPicker({ kind = "IMAGE", onPick, onClose, picked = [] }: { kind?: Media["kind"]; onPick: (m: Media) => void; onClose: () => void; picked?: string[] }) {
  const t = useT(catalog);
  const v = useT(scenesT);
  const text = useText();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["media", kind, page],
    queryFn: () => api<{ items: Media[]; page: number; pages: number }>(`/admin/media?kind=${kind}&page=${page}&pageSize=36`),
    placeholderData: keepPreviousData,
  });
  return (
    <Drawer title={kind === "VIDEO" ? v.videoLibrary : t.addPicture} onClose={onClose} wide footer={<UploadButton onDone={(m) => m.forEach(onPick)} accept={kind === "VIDEO" ? "video/mp4,video/quicktime,video/webm,video/x-matroska,.mov,.m4v,.mkv" : undefined} />}>
      <p className="hint m-0">{t.uploadHint}</p>
      {q.isLoading ? (
        <Spinner />
      ) : (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(8.5rem, 1fr))" }}>
            {q.data?.items.map((m) => {
              const isPicked = picked.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  className="grid gap-1 rounded p-1.5 text-start"
                  style={{ border: `1px solid ${isPicked ? "var(--a-ink)" : "var(--a-line)"}`, background: "var(--a-sheet)", cursor: isPicked ? "default" : "pointer" }}
                  disabled={isPicked}
                  onClick={() => onPick(m)}
                >
                  <Thumb media={m} size={128} className="w-full" />
                  <span className="tiny muted truncate">{isPicked ? t.chosen : text(m.alt ?? {}) || "—"}</span>
                </button>
              );
            })}
          </div>
          {q.data ? <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} /> : null}
        </>
      )}
    </Drawer>
  );
}

/** One optional picture, e.g. a category's cover. */
export function ImageField({ label, media, onChange, kind = "IMAGE", hint }: { label: string; media: Media | null; onChange: (m: Media | null) => void; kind?: Media["kind"]; hint?: string }) {
  const t = useT(catalog);
  const c = useT(common);
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <Thumb media={media} size={72} />
        <button type="button" className="btn btn-small" onClick={() => setOpen(true)}>
          {t.addPicture}
        </button>
        {media ? (
          <button type="button" className="btn btn-small btn-ghost" onClick={() => onChange(null)}>
            {c.actions.remove}
          </button>
        ) : null}
      </div>
      {open ? (
        <MediaPicker
          kind={kind}
          picked={media ? [media.id] : []}
          onClose={() => setOpen(false)}
          onPick={(m) => {
            onChange(m);
            setOpen(false);
          }}
        />
      ) : null}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/** Files by id, for content that stores only the id. */
export function useMediaByIds(ids: (string | null | undefined)[]) {
  const key = [...new Set(ids.filter((x): x is string => Boolean(x)))].sort().join(",");
  return useQuery({
    queryKey: ["media-ids", key],
    queryFn: () => api<{ items: Media[] }>("/admin/media", { query: { ids: key, pageSize: 60 } }).then((r) => r.items),
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
  });
}

/** One picture (or video) stored by id. */
export function MediaIdField({ label, value, onChange, kind = "IMAGE", hint }: { label: string; value: string | null | undefined; onChange: (id: string | null) => void; kind?: Media["kind"]; hint?: string }) {
  const known = useMediaByIds([value]);
  const [picked, setPicked] = useState<Media | null>(null);
  const media = value ? (picked?.id === value ? picked : (known.data?.find((m) => m.id === value) ?? null)) : null;
  return (
    <ImageField
      label={label}
      kind={kind}
      hint={hint}
      media={media}
      onChange={(m) => {
        setPicked(m);
        onChange(m?.id ?? null);
      }}
    />
  );
}

/** Several pictures stored by id, in order. */
export function MediaIdsField({ label, value, onChange, max = 12 }: { label: string; value: string[]; onChange: (ids: string[]) => void; max?: number }) {
  const t = useT(catalog);
  const c = useT(common);
  const known = useMediaByIds(value);
  const [added, setAdded] = useState<Media[]>([]);
  const [open, setOpen] = useState(false);
  const find = (id: string) => added.find((m) => m.id === id) ?? known.data?.find((m) => m.id === id) ?? null;
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="flex flex-wrap gap-3">
        {value.map((id, i) => (
          <div key={id} className="grid gap-1" style={{ width: 88 }}>
            <Thumb media={find(id)} size={88} />
            <div className="flex justify-between">
              <button type="button" className="btn btn-small btn-ghost" disabled={i === 0} aria-label={`${c.actions.moveUp} ${i + 1}`} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" className="btn btn-small btn-ghost" aria-label={`${c.actions.remove} ${i + 1}`} onClick={() => onChange(value.filter((x) => x !== id))}>
                ×
              </button>
              <button type="button" className="btn btn-small btn-ghost" disabled={i === value.length - 1} aria-label={`${c.actions.moveDown} ${i + 1}`} onClick={() => move(i, 1)}>
                ↓
              </button>
            </div>
          </div>
        ))}
        {value.length < max ? (
          <button type="button" className="btn btn-small self-start" onClick={() => setOpen(true)}>
            {t.addPicture}
          </button>
        ) : null}
      </div>
      {open ? (
        <MediaPicker
          picked={value}
          onClose={() => setOpen(false)}
          onPick={(m) => {
            if (value.includes(m.id) || value.length >= max) return;
            setAdded((a) => [...a, m]);
            onChange([...value, m.id]);
          }}
        />
      ) : null}
    </div>
  );
}
