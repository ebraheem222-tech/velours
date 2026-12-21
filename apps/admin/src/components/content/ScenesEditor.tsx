"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { HOME_SECTION_NAMES, SCENE_TYPES, type HomeDoc, type HomeSection, type SceneType } from "@velours/shared";
import { FramesField } from "@/components/FramesField";
import { VideoField } from "@/components/VideoField";
import { Check, LocalizedField, Tag, TextField, useConfirm } from "@/components/ui";
import { scenesT } from "@/i18n/scenes";
import { fmt, useT, useText } from "@/lib/locale";
import { ItemTools, moveItem, newId } from "./parts";

type Scene = Extract<HomeSection, { type: SceneType }>;
type Cinema = Extract<HomeSection, { type: "cinema" }>;

const isScene = (s: HomeSection): s is Scene => (SCENE_TYPES as readonly string[]).includes(s.type);

/** A new cinematic scene: no video yet, words on the left, the whole screen. */
function blankCinema(): Cinema {
  return {
    id: newId("cinema"),
    type: "cinema",
    enabled: true,
    title: {},
    body: {},
    cta: {},
    href: "",
    videoMediaId: null,
    posterMediaId: null,
    mode: "play",
    size: "screen",
    align: "start",
    shade: 35,
    sound: false,
    framesId: null,
  };
}

/** A row of choices that reads as one control (a radio group). */
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="field-label mb-1">{label}</legend>
      <div className="choice" role="radiogroup">
        {options.map((o) => (
          <label key={o.value} className="choice-item" data-on={o.value === value || undefined}>
            <input type="radio" checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Shade({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useT(scenesT);
  return (
    <label className="field">
      <span className="field-label">{fmt(t.shade, { n: value })}</span>
      <input type="range" className="range" min={0} max={80} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="hint">{t.shadeHint}</span>
    </label>
  );
}

/**
 * The homepage's videos in one place: the opening scene, the film of a cake being made, and any
 * number of cinematic scenes between the sections. It edits the homepage document itself (same
 * draft, same publishing), showing only the sections that can carry a video.
 */
export function ScenesEditor({ doc, set }: { doc: HomeDoc; set: (d: HomeDoc) => void }) {
  const t = useT(scenesT);
  const text = useText();
  const confirm = useConfirm();
  const sections = doc.sections;
  const update = (id: string, patch: Partial<Scene>) => set({ sections: sections.map((s) => (s.id === id ? ({ ...s, ...patch } as HomeSection) : s)) });
  const nameOf = (s: HomeSection) => ("title" in s && text(s.title)) || ("headline" in s && text(s.headline)) || text(HOME_SECTION_NAMES[s.type]);
  const scenes = sections.filter(isScene);

  const add = () => {
    const scene = blankCinema();
    // After the film of a cake being made, or else after the opening scene, or at the end.
    const after = sections.findIndex((s) => s.type === "story");
    const at = after >= 0 ? after + 1 : sections.findIndex((s) => s.type === "hero") + 1 || sections.length;
    const next = [...sections];
    next.splice(at, 0, scene);
    set({ sections: next });
    requestAnimationFrame(() => document.getElementById(`scene-${scene.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="grid gap-5">
      {scenes.length === 0 ? <div className="notice notice-info">{t.noScenes}</div> : null}
      {scenes.map((s) => {
        const index = sections.indexOf(s);
        const kind = s.type === "hero" ? t.hero : s.type === "story" ? t.story : t.cinema;
        const hint = s.type === "hero" ? t.heroHint : s.type === "story" ? t.storyHint : t.cinemaHint;
        const video = (next: { video: string | null; poster: string | null }) => update(s.id, { videoMediaId: next.video, posterMediaId: next.poster });
        return (
          <section key={s.id} id={`scene-${s.id}`} className="sheet scene-card" data-kind={s.type} data-off={!s.enabled || undefined}>
            <header className="scene-head">
              <span className="scene-badge" aria-hidden="true">
                {s.type === "hero" ? "◐" : s.type === "story" ? "❍" : "▶"}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <h2 className="m-0">{s.type === "cinema" && text(s.title) ? `${kind}: ${text(s.title)}` : kind}</h2>
                <span className="small muted">{hint}</span>
              </span>
              <Tag tone={s.enabled ? "ok" : undefined}>{s.enabled ? t.shown : t.hidden}</Tag>
              {s.type === "cinema" ? (
                <ItemTools
                  index={index}
                  count={sections.length}
                  label={kind}
                  onMove={(from, to) => set({ sections: moveItem(sections, from, to) })}
                  onRemove={async () => {
                    if (await confirm.ask(t.removeScene)) set({ sections: sections.filter((x) => x.id !== s.id) });
                  }}
                />
              ) : null}
            </header>
            <div className="scene-body">
              <div className="scene-media">
                <VideoField value={s.videoMediaId} poster={s.posterMediaId} onChange={video} />
                {s.type !== "hero" ? <FramesField framesId={s.framesId} videoId={s.videoMediaId} onChange={(framesId) => update(s.id, { framesId })} /> : null}
              </div>
              <div className="scene-options">
                <Check label={t.shown} checked={s.enabled} onChange={(enabled) => update(s.id, { enabled })} />
                <SceneOptions s={s} update={(patch) => update(s.id, patch)} />
                {s.type === "cinema" ? (
                  <label className="field">
                    <span className="field-label">{t.place}</span>
                    <select
                      className="select"
                      value={index === 0 ? "" : sections[index - 1]!.id}
                      onChange={(e) => {
                        const rest = sections.filter((x) => x.id !== s.id);
                        const at = e.target.value === "" ? 0 : rest.findIndex((x) => x.id === e.target.value) + 1;
                        rest.splice(at, 0, s);
                        set({ sections: rest });
                      }}
                    >
                      <option value="">{t.placeFirst}</option>
                      {sections
                        .filter((x) => x.id !== s.id)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {fmt(t.placeAfter, { name: nameOf(x) })}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}
              </div>
            </div>
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" onClick={add} disabled={sections.length >= 20}>
          + {t.addScene}
        </button>
        <Link className="link small" href="/content/home">
          {t.allSections}
        </Link>
      </div>
      {confirm.node}
    </div>
  );
}

/** What each kind of scene lets the bakery choose beside its video. */
function SceneOptions({ s, update }: { s: Scene; update: (patch: Partial<Scene>) => void }): ReactNode {
  const t = useT(scenesT);
  switch (s.type) {
    case "hero":
      return (
        <>
          <LocalizedField label={t.headline} value={s.headline} onChange={(headline) => update({ headline })} maxLength={140} />
          <LocalizedField label={t.sub} value={s.sub} onChange={(sub) => update({ sub })} multiline rows={2} maxLength={300} />
          {s.videoMediaId ? (
            <>
              <Choice
                label={t.layout}
                value={s.videoLayout}
                onChange={(videoLayout) => update({ videoLayout })}
                options={[
                  { value: "backdrop", label: t.layoutBackdrop },
                  { value: "frame", label: t.layoutFrame },
                ]}
              />
              {s.videoLayout === "backdrop" ? <Shade value={s.shade} onChange={(shade) => update({ shade })} /> : null}
            </>
          ) : null}
        </>
      );
    case "story":
      return (
        <>
          <LocalizedField label={t.heading} value={s.title} onChange={(title) => update({ title })} maxLength={120} />
          {s.videoMediaId ? (
            <>
              <Choice
                label={t.mode}
                value={s.videoMode}
                onChange={(videoMode) => update({ videoMode })}
                options={[
                  { value: "scroll", label: t.modeScroll },
                  { value: "play", label: t.modePlay },
                ]}
              />
              {s.videoMode === "scroll" ? <p className="hint m-0">{t.scrollTip}</p> : null}
            </>
          ) : null}
          <p className="hint m-0">
            {t.stagesNote}{" "}
            <Link className="link" href="/content/home">
              {t.allSections}
            </Link>
          </p>
        </>
      );
    case "cinema":
      return (
        <>
          <LocalizedField label={t.heading} value={s.title} onChange={(title) => update({ title })} maxLength={120} />
          <LocalizedField label={t.body} value={s.body} onChange={(body) => update({ body })} multiline rows={2} maxLength={400} />
          <div className="grid gap-3 sm:grid-cols-2">
            <LocalizedField label={t.cta} value={s.cta} onChange={(cta) => update({ cta })} maxLength={40} />
            <TextField label={t.href} dir="ltr" value={s.href} maxLength={300} hint={t.hrefHint} onChange={(href) => update({ href })} />
          </div>
          <Choice
            label={t.mode}
            value={s.mode}
            onChange={(mode) => update({ mode })}
            options={[
              { value: "play", label: t.modePlay },
              { value: "scroll", label: t.modeScroll },
            ]}
          />
          {s.mode === "scroll" ? <p className="hint m-0">{t.scrollTip}</p> : null}
          {s.mode === "play" ? (
            <Choice
              label={t.size}
              value={s.size}
              onChange={(size) => update({ size })}
              options={[
                { value: "screen", label: t.sizeScreen },
                { value: "wide", label: t.sizeWide },
              ]}
            />
          ) : null}
          <Choice
            label={t.align}
            value={s.align}
            onChange={(align) => update({ align })}
            options={[
              { value: "start", label: t.alignStart },
              { value: "center", label: t.alignCenter },
              { value: "end", label: t.alignEnd },
            ]}
          />
          <Shade value={s.shade} onChange={(shade) => update({ shade })} />
          <Check label={t.sound} hint={t.soundHint} checked={s.sound} onChange={(sound) => update({ sound })} />
        </>
      );
  }
}
