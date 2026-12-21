import { CardLink as Link } from "./CardLink";
import { pickText, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import type { Bootstrap } from "@/lib/types";
import { IconInstagram } from "../Icons";
import { NewsletterForm } from "./NewsletterForm";

export function Footer({ boot, locale, m }: { boot: Bootstrap; locale: Locale; m: Messages }) {
  const h = (p: string) => `/${locale}${p}`;
  const name = pickText(boot.site.storeName, locale);
  const contact = boot.site.contact;
  const cols: [string, [string, string][]][] = [
    [m.footer.shop, [["/shop", m.nav.allProducts], ...boot.categories.slice(0, 5).map((c) => [`/c/${c.slug}`, pickText(c.name, locale)] as [string, string]), ["/build", m.nav.custom]]],
    [m.footer.help, [["/delivery", m.nav.delivery], ["/faq", m.nav.faq], ["/track", m.nav.track], ["/contact", m.nav.contact]]],
    [m.footer.house, [["/about", m.nav.about], ["/weddings", m.nav.weddings], ["/events", m.nav.events], ["/gifts", m.nav.gifts]]],
    [m.footer.legal, [["/privacy", m.nav.privacy], ["/terms", m.nav.terms], ["/accessibility", m.nav.accessibility]]],
  ];
  return (
    <footer className="site-footer mt-24 border-t border-line">
      <div className="wrap grid gap-14 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="grid content-start gap-6">
          <p className="display t-2">{name}</p>
          <p className="muted max-w-sm">{pickText(boot.site.tagline, locale)}</p>
          <div className="footer-newsletter max-w-md">
            <NewsletterForm />
          </div>
          <address className="small muted grid gap-1 not-italic">
            {pickText(contact.address, locale) ? <span>{pickText(contact.address, locale)}</span> : null}
            {contact.phone ? (
              <a href={`tel:${contact.phone.replace(/\s/g, "")}`} dir="ltr" className="link w-fit">
                {contact.phone}
              </a>
            ) : null}
            {contact.email ? (
              <a href={`mailto:${contact.email}`} className="link w-fit">
                {contact.email}
              </a>
            ) : null}
          </address>
          {boot.site.social.instagram ? (
            <a href={boot.site.social.instagram} className="icon-btn -ms-2" rel="noopener noreferrer" target="_blank" aria-label="Instagram">
              <IconInstagram />
            </a>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-4">
          {cols.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <h2 className="small muted mb-3">{title}</h2>
              <ul className="grid gap-2 text-md">
                {links.map(([p, label]) => (
                  <li key={p}>
                    <Link href={h(p)} className="hover:underline">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="wrap flex flex-wrap justify-between gap-4 border-t border-line py-6 text-xs muted">
        <p>{fmt(m.footer.rights, { year: new Date().getFullYear(), store: name })}</p>
        <p>{pickText(boot.site.footerNote, locale)}</p>
        <p>{m.footer.payments}</p>
      </div>
    </footer>
  );
}
