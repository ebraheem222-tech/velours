"use client";

import { useState } from "react";
import type { PageBlock, PageDoc } from "@velours/shared";
import { MediaIdField } from "@/components/Media";
import { LocalizedField, useConfirm } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { useT } from "@/lib/locale";
import { ItemTools, moveItem, Panel } from "./parts";

const BLOCK_TYPES = ["text", "image", "faq", "steps", "notice"] as const;

function blankBlock(type: PageBlock["type"]): PageBlock {
  switch (type) {
    case "text":
      return { type, title: {}, body: {} };
    case "image":
      return { type, mediaId: "", caption: {} };
    case "faq":
      return { type, items: [{ q: {}, a: {} }] };
    case "steps":
      return { type, title: {}, items: [{ title: {}, text: {} }] };
    case "notice":
      return { type, body: {} };
  }
}

export function PageEditor({ doc, set }: { doc: PageDoc; set: (d: PageDoc) => void }) {
  const t = useT(contentT);
  const confirm = useConfirm();
  const [adding, setAdding] = useState<PageBlock["type"]>("text");
  const blocks = doc.blocks;
  const setBlock = (i: number, b: PageBlock) => set({ ...doc, blocks: blocks.map((x, k) => (k === i ? b : x)) });
  return (
    <div className="grid gap-5">
      <Panel title={t.pageTitle}>
        <LocalizedField label={t.pageTitle} value={doc.title} onChange={(title) => set({ ...doc, title })} maxLength={160} />
        <LocalizedField label={t.pageIntro} value={doc.intro} onChange={(intro) => set({ ...doc, intro })} multiline rows={3} maxLength={800} />
      </Panel>
      <Panel
        title={t.blocks}
        actions={
          blocks.length < 40 ? (
            <span className="flex flex-wrap items-center gap-2">
              <select className="select" aria-label={t.addBlock} value={adding} onChange={(e) => setAdding(e.target.value as PageBlock["type"])} style={{ width: "auto" }}>
                {BLOCK_TYPES.map((k) => (
                  <option key={k} value={k}>
                    {t.blockNames[k]}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-small" onClick={() => set({ ...doc, blocks: [...blocks, blankBlock(adding)] })}>
                {t.addBlock}
              </button>
            </span>
          ) : null
        }
      >
        {blocks.map((b, i) => (
          <div key={i} className="grid gap-4 rounded p-3" style={{ border: "1px solid var(--a-line)" }}>
            <div className="flex items-center justify-between gap-2">
              <strong>
                <span className="num muted me-2">{i + 1}</span>
                {t.blockNames[b.type]}
              </strong>
              <ItemTools
                index={i}
                count={blocks.length}
                label={t.blockNames[b.type]!}
                onMove={(from, to) => set({ ...doc, blocks: moveItem(blocks, from, to) })}
                onRemove={async () => {
                  if (await confirm.ask(t.removeBlock)) set({ ...doc, blocks: blocks.filter((_, k) => k !== i) });
                }}
              />
            </div>
            <BlockFields block={b} onChange={(nb) => setBlock(i, nb)} />
          </div>
        ))}
      </Panel>
      <Panel title={t.seo}>
        <LocalizedField label={t.pageTitle} value={doc.seo.title} onChange={(title) => set({ ...doc, seo: { ...doc.seo, title } })} maxLength={120} />
        <LocalizedField label={t.seoDescription} value={doc.seo.description} onChange={(description) => set({ ...doc, seo: { ...doc.seo, description } })} multiline rows={2} maxLength={300} />
      </Panel>
      {confirm.node}
    </div>
  );
}

function BlockFields({ block: b, onChange }: { block: PageBlock; onChange: (b: PageBlock) => void }) {
  const t = useT(contentT);
  switch (b.type) {
    case "text":
      return (
        <>
          <LocalizedField label={t.sectionTitle} value={b.title} onChange={(title) => onChange({ ...b, title })} maxLength={160} />
          <LocalizedField label={t.body} value={b.body} onChange={(body) => onChange({ ...b, body })} multiline rows={6} maxLength={6000} />
        </>
      );
    case "image":
      return (
        <>
          <MediaIdField label={t.picture} value={b.mediaId || null} onChange={(mediaId) => onChange({ ...b, mediaId: mediaId ?? "" })} hint={b.mediaId ? undefined : t.pickPicture} />
          <LocalizedField label={t.caption} value={b.caption} onChange={(caption) => onChange({ ...b, caption })} maxLength={200} />
        </>
      );
    case "notice":
      return <LocalizedField label={t.body} value={b.body} onChange={(body) => onChange({ ...b, body })} multiline rows={2} maxLength={600} />;
    case "faq":
      return (
        <>
          {b.items.map((it, i) => (
            <div key={i} className="grid gap-3 rounded p-3" style={{ background: "var(--a-sheet-alt)" }}>
              <div className="flex items-center justify-between">
                <span className="small font-medium">{`${t.question} ${i + 1}`}</span>
                <ItemTools
                  index={i}
                  count={b.items.length}
                  label={`${t.question} ${i + 1}`}
                  onMove={(from, to) => onChange({ ...b, items: moveItem(b.items, from, to) })}
                  onRemove={() => onChange({ ...b, items: b.items.filter((_, k) => k !== i) })}
                />
              </div>
              <LocalizedField label={t.question} value={it.q} onChange={(q) => onChange({ ...b, items: b.items.map((x, k) => (k === i ? { ...x, q } : x)) })} maxLength={300} />
              <LocalizedField label={t.answer} value={it.a} onChange={(a) => onChange({ ...b, items: b.items.map((x, k) => (k === i ? { ...x, a } : x)) })} multiline rows={3} maxLength={2000} />
            </div>
          ))}
          {b.items.length < 40 ? (
            <div>
              <button type="button" className="btn btn-small" onClick={() => onChange({ ...b, items: [...b.items, { q: {}, a: {} }] })}>
                {t.addQuestion}
              </button>
            </div>
          ) : null}
        </>
      );
    case "steps":
      return (
        <>
          <LocalizedField label={t.sectionTitle} value={b.title} onChange={(title) => onChange({ ...b, title })} maxLength={160} />
          {b.items.map((it, i) => (
            <div key={i} className="grid gap-3 rounded p-3" style={{ background: "var(--a-sheet-alt)" }}>
              <div className="flex items-center justify-between">
                <span className="small font-medium">{`${t.stepTitle} ${i + 1}`}</span>
                <ItemTools
                  index={i}
                  count={b.items.length}
                  label={`${t.stepTitle} ${i + 1}`}
                  onMove={(from, to) => onChange({ ...b, items: moveItem(b.items, from, to) })}
                  onRemove={() => onChange({ ...b, items: b.items.filter((_, k) => k !== i) })}
                />
              </div>
              <LocalizedField label={t.sectionTitle} value={it.title} onChange={(title) => onChange({ ...b, items: b.items.map((x, k) => (k === i ? { ...x, title } : x)) })} maxLength={120} />
              <LocalizedField label={t.body} value={it.text} onChange={(text) => onChange({ ...b, items: b.items.map((x, k) => (k === i ? { ...x, text } : x)) })} multiline rows={2} maxLength={600} />
            </div>
          ))}
          {b.items.length < 10 ? (
            <div>
              <button type="button" className="btn btn-small" onClick={() => onChange({ ...b, items: [...b.items, { title: {}, text: {} }] })}>
                {t.addStep}
              </button>
            </div>
          ) : null}
        </>
      );
  }
}
