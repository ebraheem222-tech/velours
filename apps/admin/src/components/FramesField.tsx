"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { scenesT } from "@/i18n/scenes";
import { api } from "@/lib/api";
import { fmt, useT } from "@/lib/locale";
import { useMediaByIds } from "./Media";
import { toast, useConfirm, useErrorText } from "./ui";

interface Frame {
  id: string;
  url: string;
  small: string;
}
interface FrameSet {
  id: string;
  name: string;
  width: number;
  height: number;
  frames: Frame[];
}

const BATCH = 12;
const COUNTS = [60, 90, 120, 150, 200] as const;

/** Sends frames to a set, a batch at a time, inserted at a position (the end by default). */
async function sendFrames(setId: string, files: Blob[], at: number | null, onSent: (n: number) => void): Promise<FrameSet> {
  let last: FrameSet | null = null;
  for (let i = 0; i < files.length; i += BATCH) {
    const form = new FormData();
    if (at !== null) form.set("at", String(at + i));
    files.slice(i, i + BATCH).forEach((f, k) => form.append("frames", f, `frame-${String(i + k).padStart(4, "0")}.webp`));
    last = await api<FrameSet>(`/admin/frames/${setId}/frames`, { method: "POST", form });
    onSent(Math.min(files.length, i + BATCH));
  }
  return last!;
}

/** Cuts evenly spaced frames out of a video on this site, at most 1920 pixels wide. */
async function* cutVideo(url: string, count: number) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  await new Promise<void>((resolve, reject) => {
    v.onloadeddata = () => resolve();
    v.onerror = () => reject(new Error("cannot_play"));
  });
  const scale = Math.min(1, 1920 / v.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(v.videoWidth * scale);
  canvas.height = Math.round(v.videoHeight * scale);
  const ctx = canvas.getContext("2d")!;
  const length = Math.max(0, v.duration - 0.05);
  try {
    for (let i = 0; i < count; i++) {
      v.currentTime = count === 1 ? 0 : (length * i) / (count - 1);
      await new Promise<void>((resolve) => v.addEventListener("seeked", () => resolve(), { once: true }));
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
      yield blob ?? (await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9)));
    }
  } finally {
    v.removeAttribute("src");
    v.load();
  }
}

/** File names compared as people read them: frame-2 before frame-10. */
const byName = (a: File, b: File) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

/**
 * A scene's scroll frames: cut from its video or added as pictures, then seen and changed one by one
 * (chosen with a click, Shift for a run, Ctrl for one more): deleted, moved, repeated, replaced,
 * reversed or thinned out, with a preview to drag through the film.
 */
export function FramesField({ framesId, videoId, onChange }: { framesId: string | null | undefined; videoId: string | null | undefined; onChange: (id: string | null) => void }) {
  const t = useT(scenesT);
  const errText = useErrorText();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const video = useMediaByIds([videoId]).data?.find((m) => m.id === videoId) ?? null;
  const q = useQuery({ queryKey: ["frames", framesId], queryFn: () => api<FrameSet>(`/admin/frames/${framesId}`), enabled: Boolean(framesId) });
  const set = framesId ? (q.data ?? null) : null;
  const frames = set?.frames ?? [];
  const [count, setCount] = useState<number>(120);
  const [busy, setBusy] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const pictures = useRef<HTMLInputElement>(null);
  const one = useRef<HTMLInputElement>(null);
  const insertAt = useRef<number | null>(null);

  const keep = (next: FrameSet) => {
    qc.setQueryData(["frames", next.id], next);
    setChosen(new Set());
    setAt((a) => Math.min(a, Math.max(0, next.frames.length - 1)));
  };
  const fail = (e: unknown) => toast(e instanceof Error && e.message === "cannot_play" ? t.cannotPlay : errText(e), true);

  // The preview plays the film through once, as a visitor scrolling down would see it.
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const timer = setInterval(() => {
      setAt((a) => {
        if (a >= frames.length - 1) {
          setPlaying(false);
          return a;
        }
        return a + 1;
      });
    }, 1000 / 30);
    return () => clearInterval(timer);
  }, [playing, frames.length]);

  const ensureSet = async () => {
    if (set) return set.id;
    const made = await api<FrameSet>("/admin/frames", { method: "POST", body: { name: "" } });
    onChange(made.id);
    return made.id;
  };

  const cut = async () => {
    if (!video) return toast(t.cutNeedsVideo, true);
    if (frames.length && !(await confirm.ask(t.replaceFrames))) return;
    try {
      const made = await api<FrameSet>("/admin/frames", { method: "POST", body: { name: "" } });
      const batch: Blob[] = [];
      let sent = 0;
      let i = 0;
      for await (const blob of cutVideo(video.url, count)) {
        i++;
        setBusy(fmt(t.cutting, { n: i, total: count }));
        batch.push(blob);
        if (batch.length === BATCH || i === count) {
          const part = batch.splice(0);
          const saved = await sendFrames(made.id, part, null, () => undefined);
          sent += part.length;
          setBusy(fmt(t.sending, { n: sent, total: count }));
          qc.setQueryData(["frames", made.id], saved);
        }
      }
      onChange(made.id);
      setAt(0);
      toast(t.savedFrames);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const add = async (files: File[], position: number | null) => {
    if (!files.length) return;
    if (frames.length + files.length > 300) return toast(t.tooManyFrames, true);
    try {
      const id = await ensureSet();
      setBusy(fmt(t.sending, { n: 0, total: files.length }));
      const saved = await sendFrames(id, files.sort(byName), position, (n) => setBusy(fmt(t.sending, { n, total: files.length })));
      keep(saved);
      toast(t.savedFrames);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const save = async (order: string[]) => {
    if (!set) return;
    try {
      setBusy("…");
      keep(await api<FrameSet>(`/admin/frames/${set.id}`, { method: "PUT", body: { order } }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const ids = frames.map((f) => f.id);
  const picked = [...chosen].sort((a, b) => a - b);
  const pick = (i: number, e: MouseEvent) => {
    setAt(i);
    if (e.shiftKey && anchor !== null) {
      const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)];
      setChosen(new Set(Array.from({ length: b - a + 1 }, (_, k) => a + k)));
      return;
    }
    setAnchor(i);
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(chosen);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      setChosen(next);
    } else setChosen(chosen.size === 1 && chosen.has(i) ? new Set() : new Set([i]));
  };
  const move = (d: -1 | 1) => {
    const order = [...ids];
    const list = d < 0 ? picked : [...picked].reverse();
    if (list.some((i) => i + d < 0 || i + d >= order.length)) return;
    for (const i of list) [order[i], order[i + d]] = [order[i + d]!, order[i]!];
    const next = new Set(picked.map((i) => i + d));
    void save(order).then(() => setChosen(next));
  };

  const shown = frames[Math.min(at, frames.length - 1)];
  return (
    <div className="frames-field grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="field-label">{t.frames}</span>
        <span className="small muted">{frames.length ? fmt(t.framesCount, { n: frames.length }) : t.noFrames}</span>
      </div>
      <p className="hint m-0">{t.framesHint}</p>
      <input ref={pictures} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        void add(files, insertAt.current);
        insertAt.current = null;
      }} />
      <input ref={one} type="file" hidden accept="image/jpeg,image/png,image/webp,image/avif" onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !set || picked.length !== 1) return;
        const i = picked[0]!;
        try {
          setBusy("…");
          const withNew = await sendFrames(set.id, [file], i + 1, () => undefined);
          const order = withNew.frames.map((f) => f.id).filter((_, k) => k !== i);
          keep(await api<FrameSet>(`/admin/frames/${set.id}`, { method: "PUT", body: { order } }));
        } catch (err) {
          fail(err);
        } finally {
          setBusy(null);
        }
      }} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="field" style={{ width: "auto" }}>
          <span className="field-label tiny">{t.cutHow}</span>
          <select className="select btn-small" value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={Boolean(busy)}>
            {COUNTS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-small" disabled={Boolean(busy) || !video} title={video ? undefined : t.cutNeedsVideo} onClick={() => void cut()}>
          {t.cutFromVideo}
        </button>
        <button type="button" className="btn btn-small" disabled={Boolean(busy)} title={t.addHint} onClick={() => pictures.current?.click()}>
          {t.addPictures}
        </button>
        {set ? (
          <button type="button" className="btn btn-small btn-ghost" disabled={Boolean(busy)} onClick={() => onChange(null)}>
            {t.removeFrames}
          </button>
        ) : null}
      </div>
      {busy ? (
        <p className="small m-0" role="status" aria-live="polite">
          {busy}
        </p>
      ) : null}
      {shown ? (
        <div className="frames-preview">
          <img src={shown.url} alt={fmt(t.frameN, { n: at + 1 })} />
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-small" onClick={() => {
              if (!playing && at >= frames.length - 1) setAt(0);
              setPlaying(!playing);
            }}>
              {playing ? t.stopPreview : t.playPreview}
            </button>
            <input type="range" className="range" min={0} max={frames.length - 1} value={at} aria-label={t.scrub} onChange={(e) => {
              setPlaying(false);
              setAt(Number(e.target.value));
            }} />
            <span className="tiny muted num" style={{ minWidth: "4.5rem", textAlign: "end" }}>
              {at + 1} / {frames.length}
            </span>
          </div>
        </div>
      ) : null}
      {frames.length ? (
        <>
          <div className="frames-tools" aria-live="polite">
            <span className="small">{picked.length ? fmt(t.selected, { n: picked.length }) : t.selectHint}</span>
            {picked.length ? (
              <span className="flex flex-wrap gap-1">
                <button type="button" className="btn btn-small btn-danger" disabled={Boolean(busy)} onClick={async () => {
                  if (await confirm.ask(fmt(t.deleteConfirm, { n: picked.length }))) void save(ids.filter((_, i) => !chosen.has(i)));
                }}>
                  {t.deleteFrames}
                </button>
                <button type="button" className="btn btn-small" disabled={Boolean(busy) || picked[0] === 0} onClick={() => move(-1)}>
                  {t.earlier}
                </button>
                <button type="button" className="btn btn-small" disabled={Boolean(busy) || picked[picked.length - 1] === ids.length - 1} onClick={() => move(1)}>
                  {t.later}
                </button>
                <button type="button" className="btn btn-small" disabled={Boolean(busy) || frames.length + picked.length > 300} onClick={() => void save(ids.flatMap((id, i) => (chosen.has(i) ? [id, id] : [id])))}>
                  {t.duplicate}
                </button>
                {picked.length === 1 ? (
                  <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => one.current?.click()}>
                    {t.replaceOne}
                  </button>
                ) : null}
                <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => {
                  insertAt.current = picked[picked.length - 1]! + 1;
                  pictures.current?.click();
                }}>
                  {t.insertAfter}
                </button>
              </span>
            ) : (
              <span className="flex flex-wrap gap-1">
                <button type="button" className="btn btn-small btn-ghost" disabled={Boolean(busy)} onClick={() => void save([...ids].reverse())}>
                  {t.reverse}
                </button>
                <button type="button" className="btn btn-small btn-ghost" disabled={Boolean(busy) || ids.length < 4} onClick={() => void save(ids.filter((_, i) => i % 2 === 0))}>
                  {t.everyOther}
                </button>
              </span>
            )}
          </div>
          <ol className="frames-strip" aria-label={t.frames}>
            {frames.map((f, i) => (
              <li key={`${f.id}-${i}`}>
                <button type="button" className="frames-cell" aria-pressed={chosen.has(i)} data-at={i === at || undefined} title={fmt(t.frameN, { n: i + 1 })} onClick={(e) => pick(i, e)}>
                  <img src={f.small} alt="" loading="lazy" decoding="async" />
                  <span className="frames-n num">{i + 1}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="hint m-0">{t.framesLive}</p>
        </>
      ) : null}
      {confirm.node}
    </div>
  );
}
