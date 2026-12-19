"use client";

import type { BannersDoc } from "@velours/shared";
import { MediaIdField } from "@/components/Media";
import { Check, LocalizedField, TextField } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { dayEdge, dayOf } from "@/lib/format";
import { useT, useText } from "@/lib/locale";
import { ItemTools, moveItem, newId, Panel } from "./parts";

export function BannersEditor({ doc, set }: { doc: BannersDoc; set: (d: BannersDoc) => void }) {
  const t = useT(contentT);
  const text = useText();
  const a = doc.announcement;
  const promo = (i: number, patch: Partial<BannersDoc["promos"][number]>) => set({ ...doc, promos: doc.promos.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  return (
    <div className="grid gap-5">
      <Panel title={t.announcement}>
        <Check label={t.announcementOn} checked={a.enabled} onChange={(enabled) => set({ ...doc, announcement: { ...a, enabled } })} />
        <LocalizedField label={t.text} value={a.text} onChange={(v) => set({ ...doc, announcement: { ...a, text: v } })} maxLength={200} />
        <TextField label={t.link} dir="ltr" value={a.href} maxLength={300} onChange={(href) => set({ ...doc, announcement: { ...a, href } })} hint={t.linkHint} />
      </Panel>
      <Panel
        title={t.promos}
        actions={
          doc.promos.length < 6 ? (
            <button type="button" className="btn btn-small" onClick={() => set({ ...doc, promos: [...doc.promos, { id: newId("promo"), text: {}, href: "/shop", mediaId: null, startsAt: null, endsAt: null }] })}>
              {t.addPromo}
            </button>
          ) : null
        }
      >
        {doc.promos.map((p, i) => (
          <div key={p.id} className="grid gap-4 border-t pt-4" style={{ borderColor: "var(--a-line)" }}>
            <div className="flex items-center justify-between gap-2">
              <strong>{text(p.text) || `${t.promos} ${i + 1}`}</strong>
              <ItemTools
                index={i}
                count={doc.promos.length}
                label={text(p.text) || String(i + 1)}
                onMove={(from, to) => set({ ...doc, promos: moveItem(doc.promos, from, to) })}
                onRemove={() => set({ ...doc, promos: doc.promos.filter((_, k) => k !== i) })}
              />
            </div>
            <LocalizedField label={t.text} value={p.text} onChange={(v) => promo(i, { text: v })} maxLength={200} />
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label={t.link} dir="ltr" value={p.href} maxLength={300} onChange={(href) => promo(i, { href })} />
              <TextField label={t.starts} type="date" value={dayOf(p.startsAt)} onChange={(v) => promo(i, { startsAt: v ? dayEdge(v, "start") : null })} />
              <TextField label={t.ends} type="date" value={dayOf(p.endsAt)} onChange={(v) => promo(i, { endsAt: v ? dayEdge(v, "end") : null })} />
            </div>
            <MediaIdField label={t.picture} value={p.mediaId} onChange={(mediaId) => promo(i, { mediaId })} />
          </div>
        ))}
      </Panel>
    </div>
  );
}
