"use client";

import type { SiteDoc } from "@velours/shared";
import { MediaIdField } from "@/components/Media";
import { LocalizedField, TextField } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { useT } from "@/lib/locale";
import { Panel } from "./parts";

export function SiteEditor({ doc, set }: { doc: SiteDoc; set: (d: SiteDoc) => void }) {
  const t = useT(contentT);
  const contact = (patch: Partial<SiteDoc["contact"]>) => set({ ...doc, contact: { ...doc.contact, ...patch } });
  const social = (patch: Partial<SiteDoc["social"]>) => set({ ...doc, social: { ...doc.social, ...patch } });
  const seo = (patch: Partial<SiteDoc["seo"]>) => set({ ...doc, seo: { ...doc.seo, ...patch } });
  return (
    <div className="grid gap-5">
      <Panel title={t.docs.site!}>
        <LocalizedField label={t.storeName} value={doc.storeName} onChange={(storeName) => set({ ...doc, storeName })} maxLength={80} />
        <LocalizedField label={t.tagline} value={doc.tagline} onChange={(tagline) => set({ ...doc, tagline })} maxLength={160} />
        <MediaIdField label={t.logo} value={doc.logoMediaId} onChange={(logoMediaId) => set({ ...doc, logoMediaId })} hint={t.logoHint} />
        <LocalizedField label={t.footerNote} value={doc.footerNote} onChange={(footerNote) => set({ ...doc, footerNote })} multiline rows={2} maxLength={400} />
      </Panel>
      <Panel title={t.contact}>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t.email} type="email" dir="ltr" value={doc.contact.email} maxLength={200} onChange={(email) => contact({ email })} />
          <TextField label={t.phone} type="tel" dir="ltr" value={doc.contact.phone} maxLength={40} onChange={(phone) => contact({ phone })} />
          <TextField label={t.whatsapp} type="tel" dir="ltr" value={doc.contact.whatsapp} maxLength={40} onChange={(whatsapp) => contact({ whatsapp })} />
        </div>
        <LocalizedField label={t.address} value={doc.contact.address} onChange={(address) => contact({ address })} multiline rows={2} maxLength={300} />
        <TextField label={t.mapUrl} type="url" dir="ltr" value={doc.contact.mapUrl} maxLength={500} onChange={(mapUrl) => contact({ mapUrl })} />
      </Panel>
      <Panel title={t.social}>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Instagram" type="url" dir="ltr" value={doc.social.instagram} maxLength={200} onChange={(instagram) => social({ instagram })} />
          <TextField label="Facebook" type="url" dir="ltr" value={doc.social.facebook} maxLength={200} onChange={(facebook) => social({ facebook })} />
          <TextField label="TikTok" type="url" dir="ltr" value={doc.social.tiktok} maxLength={200} onChange={(tiktok) => social({ tiktok })} />
        </div>
      </Panel>
      <Panel title={t.seo}>
        <TextField label={t.titleSuffix} value={doc.seo.titleSuffix} maxLength={80} onChange={(titleSuffix) => seo({ titleSuffix })} />
        <LocalizedField label={t.seoDescription} value={doc.seo.description} onChange={(description) => seo({ description })} multiline rows={2} maxLength={300} />
        <MediaIdField label={t.shareImage} value={doc.seo.ogImageMediaId} onChange={(ogImageMediaId) => seo({ ogImageMediaId })} />
      </Panel>
    </div>
  );
}
