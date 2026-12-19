import { pickText, type Locale, type LocalizedText, type PageBlock } from "@velours/shared";
import type { Media } from "@/lib/types";
import { Picture } from "../Picture";

export type Block = PageBlock & { media?: Media | null };
export interface PageContent {
  title: LocalizedText;
  intro: LocalizedText;
  blocks: Block[];
  seo: { title: LocalizedText; description: LocalizedText };
}

/** Text written in the admin: blank lines start a new paragraph. */
function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>{p}</p>
        ))}
    </>
  );
}

/** The blocks of a content page (about, FAQ, delivery, policies), as the bakery wrote them in the admin. */
export function PageBlocks({ blocks, locale }: { blocks: Block[]; locale: Locale }) {
  const t = (x: LocalizedText | undefined) => pickText(x, locale);
  return (
    <div className="page-blocks">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "text":
            return (
              <section key={i} className="block-text">
                {t(b.title) ? <h2 className="display t-3">{t(b.title)}</h2> : null}
                <div className="prose-store">
                  <Paragraphs text={t(b.body)} />
                </div>
              </section>
            );
          case "image":
            return b.media ? (
              <figure key={i} className="block-image">
                <div className="media">
                  <Picture media={b.media} locale={locale} sizes="(min-width: 1024px) 60vw, 100vw" />
                </div>
                {t(b.caption) ? <figcaption className="small muted mt-2">{t(b.caption)}</figcaption> : null}
              </figure>
            ) : null;
          case "faq":
            return (
              <section key={i} className="block-faq">
                {b.items.map((it, k) => (
                  <details key={k} className="faq-item">
                    <summary>{t(it.q)}</summary>
                    <div className="prose-store">
                      <Paragraphs text={t(it.a)} />
                    </div>
                  </details>
                ))}
              </section>
            );
          case "steps":
            return (
              <section key={i} className="block-steps">
                {t(b.title) ? <h2 className="display t-3">{t(b.title)}</h2> : null}
                <ol>
                  {b.items.map((it, k) => (
                    <li key={k}>
                      <span className="step-num num" aria-hidden="true">
                        {k + 1}
                      </span>
                      <div>
                        <h3 className="font-medium">{t(it.title)}</h3>
                        <p className="muted mt-1">{t(it.text)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            );
          case "notice":
            return (
              <p key={i} className="notice">
                {t(b.body)}
              </p>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}

/** Questions and answers for search engines, from the page's FAQ blocks. */
export function faqJsonLd(blocks: Block[], locale: Locale): string | null {
  const items = blocks.flatMap((b) => (b.type === "faq" ? b.items : []));
  if (!items.length) return null;
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({ "@type": "Question", name: pickText(it.q, locale), acceptedAnswer: { "@type": "Answer", text: pickText(it.a, locale) } })),
  }).replace(/</g, "\\u003c");
}
