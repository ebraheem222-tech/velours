"use client";

import { useRef, useState, type DragEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { scenesT } from "@/i18n/scenes";
import { ApiError } from "@/lib/api";
import { fmt, useT } from "@/lib/locale";
import { MediaIdField, MediaPicker, useMediaByIds, type Media } from "./Media";
import { toast, useErrorText } from "./ui";

/** Largest video the API takes, in bytes. */
const MAX_VIDEO = 250 * 1024 * 1024;

/** What the browser found when it opened a video before sending it. */
interface Probe {
  width: number;
  height: number;
  seconds: number;
  /** One frame of it, for the poster. */
  frame: Blob | null;
}

/**
 * Opens a video in this browser before uploading it: if this browser cannot play it, visitors'
 * browsers will not either, and the merchant hears so now rather than after a long upload. A frame a
 * little way in becomes the poster.
 */
function probe(file: File): Promise<Probe> {
  const url = URL.createObjectURL(file);
  return probeSrc(url).finally(() => URL.revokeObjectURL(url));
}

/** The same for a video already in the library (it is on this site, so its frames may be read). */
function probeSrc(url: string): Promise<Probe> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn();
      v.removeAttribute("src");
      v.load();
    };
    const timer = setTimeout(() => finish(() => reject(new Error("cannot_play"))), 20_000);
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onerror = () => finish(() => reject(new Error("cannot_play")));
    v.onloadeddata = () => {
      if (!v.videoWidth || !v.videoHeight) return finish(() => reject(new Error("cannot_play")));
      const seconds = Number.isFinite(v.duration) ? v.duration : 0;
      v.onseeked = () => {
        const scale = Math.min(1, 1920 / v.videoWidth);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return finish(() => resolve({ width: v.videoWidth, height: v.videoHeight, seconds, frame: null }));
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((frame) => finish(() => resolve({ width: v.videoWidth, height: v.videoHeight, seconds, frame })), "image/jpeg", 0.9);
      };
      // A frame a little way in: the very first is often black or a fade.
      v.currentTime = Math.min(1.2, seconds * 0.15);
    };
    v.src = url;
  });
}

/** Sends one file to the media library, reporting how much of it has gone (0 to 1). */
export function uploadFile(file: Blob, name: string, fields: Record<string, string>, onProgress?: (part: number) => void): Promise<Media> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/admin/media");
    xhr.setRequestHeader("X-Velours", "1");
    xhr.setRequestHeader("accept", "application/json");
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: { error?: { code: string; message: string } } | null = null;
      try {
        data = JSON.parse(xhr.responseText || "null");
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as unknown as Media);
      else reject(new ApiError(xhr.status, data?.error?.code ?? "error", data?.error?.message ?? xhr.statusText));
    };
    xhr.onerror = () => reject(new Error("network"));
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    form.set("file", file, name);
    xhr.send(form);
  });
}

type Busy = { step: "checking" } | { step: "uploading"; part: number } | { step: "poster" } | null;

/**
 * A scene's video and its poster: drop or choose a file (checked, uploaded with a progress bar, a
 * poster made from it), or pick one already in the library.
 */
export function VideoField({
  value,
  poster,
  onChange,
}: {
  value: string | null | undefined;
  poster: string | null | undefined;
  onChange: (next: { video: string | null; poster: string | null }) => void;
}) {
  const t = useT(scenesT);
  const errText = useErrorText();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [over, setOver] = useState(false);
  const [library, setLibrary] = useState(false);
  const [fresh, setFresh] = useState<Media | null>(null);
  const known = useMediaByIds([value, poster]);
  const video = value ? (fresh?.id === value ? fresh : (known.data?.find((m) => m.id === value) ?? null)) : null;
  const posterMedia = poster ? (known.data?.find((m) => m.id === poster) ?? null) : null;

  const take = async (file: File) => {
    if (busy) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|m4v|mov|webm|mkv)$/i.test(file.name)) return toast(t.notVideo, true);
    if (file.size > MAX_VIDEO) return toast(t.tooBig, true);
    try {
      setBusy({ step: "checking" });
      let found: Probe;
      try {
        found = await probe(file);
      } catch {
        return toast(t.cannotPlay, true);
      }
      setBusy({ step: "uploading", part: 0 });
      const media = await uploadFile(file, file.name, { width: String(found.width), height: String(found.height) }, (part) => setBusy({ step: "uploading", part }));
      setFresh({ ...media, width: found.width, height: found.height, bytes: file.size });
      let posterId = poster ?? null;
      if (found.frame) {
        setBusy({ step: "poster" });
        const still = await uploadFile(found.frame, file.name.replace(/\.[^.]+$/, "") + "-poster.jpg", {}).catch(() => null);
        if (still) posterId = still.id;
      }
      onChange({ video: media.id, poster: posterId });
      void qc.invalidateQueries({ queryKey: ["media"] });
      void qc.invalidateQueries({ queryKey: ["media-ids"] });
      toast(t.uploaded);
    } catch (e) {
      toast(errText(e), true);
    } finally {
      setBusy(null);
    }
  };

  // A video from the library without a poster gets one from its own frames.
  const posterFor = async (m: Media) => {
    try {
      setBusy({ step: "poster" });
      const found = await probeSrc(m.url);
      if (!found.frame) return;
      const still = await uploadFile(found.frame, "poster.jpg", {});
      onChange({ video: m.id, poster: still.id });
      void qc.invalidateQueries({ queryKey: ["media-ids"] });
    } catch {
      // No poster is no harm: the video shows its own first frame.
    } finally {
      setBusy(null);
    }
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void take(file);
  };

  const status =
    busy?.step === "checking" ? t.checking : busy?.step === "uploading" ? fmt(t.uploading, { p: Math.round(busy.part * 100) }) : busy?.step === "poster" ? t.makingPoster : "";

  return (
    <div className="grid gap-3">
      <input
        ref={input}
        type="file"
        hidden
        accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-m4v,.mp4,.m4v,.mov,.webm,.mkv"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void take(file);
        }}
      />
      <div
        className="video-drop"
        data-over={over || undefined}
        data-busy={busy ? true : undefined}
        data-has={video ? true : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        {video ? (
          <video key={video.id} className="video-preview" src={video.url} poster={posterMedia?.url} controls muted playsInline preload="metadata" />
        ) : (
          <div className="video-empty">
            <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
              <rect x="5" y="10" width="38" height="28" rx="5" fill="none" stroke="currentColor" strokeWidth="2.5" />
              <path d="M20 18l10 6-10 6z" fill="currentColor" />
            </svg>
            <p className="m-0">
              {t.dropHere}{" "}
              <button type="button" className="link" onClick={() => input.current?.click()} disabled={Boolean(busy)}>
                {t.pickFile}
              </button>
            </p>
            <p className="hint m-0">{t.formats}</p>
          </div>
        )}
        {busy ? (
          <div className="video-busy" role="status" aria-live="polite">
            <span>{status}</span>
            <span className="video-bar">
              <span style={{ transform: `scaleX(${busy.step === "uploading" ? busy.part : busy.step === "poster" ? 1 : 0.06})` }} />
            </span>
          </div>
        ) : null}
      </div>
      {video ? (
        <p className="tiny muted m-0 num" dir="ltr" style={{ textAlign: "start" }}>
          {[video.width && video.height ? `${video.width} × ${video.height}` : null, video.bytes ? `${(video.bytes / 1048576).toFixed(1)} MB` : null].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => input.current?.click()}>
          {video ? t.replaceVideo : t.pickFile}
        </button>
        <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => setLibrary(true)}>
          {t.chooseVideo}
        </button>
        {video ? (
          <button type="button" className="btn btn-small btn-ghost" disabled={Boolean(busy)} onClick={() => onChange({ video: null, poster: poster ?? null })}>
            {t.removeVideo}
          </button>
        ) : null}
      </div>
      <MediaIdField label={t.poster} value={poster} hint={t.posterHint} onChange={(id) => onChange({ video: value ?? null, poster: id })} />
      {library ? (
        <MediaPicker
          kind="VIDEO"
          picked={value ? [value] : []}
          onClose={() => setLibrary(false)}
          onPick={(m) => {
            setFresh(m);
            setLibrary(false);
            onChange({ video: m.id, poster: poster ?? null });
            if (!poster) void posterFor(m);
          }}
        />
      ) : null}
    </div>
  );
}
