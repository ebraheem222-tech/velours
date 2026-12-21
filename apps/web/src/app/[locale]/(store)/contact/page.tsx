import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { ContactForm } from "@/components/content/Forms";
import { PageBlocks } from "@/components/content/PageBlocks";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { getBootstrap, getPage } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const doc = await getPage("contact", locale);
  return pageMeta(locale, "/contact", pickText(doc?.title, locale) || (await getMessages(locale)).nav.contact, pickText(doc?.intro, locale));
}

export default async function ContactPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [doc, boot] = await Promise.all([getPage("contact", locale), getBootstrap(locale)]);
  const c = boot.site.contact;
  const hasContact = Boolean(pickText(c.address, locale) || c.phone || c.email || c.whatsapp || c.mapUrl);
  return (
    <>
      <PageHead locale={locale} title={pickText(doc?.title, locale) || m.nav.contact} intro={pickText(doc?.intro, locale)} />
      <div className="wrap contact-layout">
        <div>
          <ContactForm />
        </div>
        <aside className="contact-aside">
          {hasContact ? <h2 className="label">{m.forms.findUs}</h2> : null}
          <address className="mt-2 grid gap-1 not-italic">
            {pickText(c.address, locale) ? <span>{pickText(c.address, locale)}</span> : null}
            {c.phone ? (
              <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="link w-fit" dir="ltr">
                {c.phone}
              </a>
            ) : null}
            {c.email ? (
              <a href={`mailto:${c.email}`} className="link w-fit">
                {c.email}
              </a>
            ) : null}
          </address>
          {c.whatsapp ? (
            <a href={`https://wa.me/${c.whatsapp.replace(/\D/g, "")}`} className="link mt-4 inline-block" rel="noopener noreferrer" target="_blank">
              WhatsApp
            </a>
          ) : null}
          {c.mapUrl ? (
            <a href={c.mapUrl} className="link mt-2 block w-fit" rel="noopener noreferrer" target="_blank">
              {m.forms.findUs}
            </a>
          ) : null}
          {doc?.blocks.length ? (
            <div className="mt-8">
              <PageBlocks blocks={doc.blocks} locale={locale} />
            </div>
          ) : null}
        </aside>
      </div>
    </>
  );
}
