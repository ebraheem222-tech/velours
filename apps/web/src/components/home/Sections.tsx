import Link from "next/link";
import { FLAVOURS, pickText, type Locale, type ThemeDefinition } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import type { Bootstrap, HomeSectionData, ProductCard as Card } from "@/lib/types";
import { Picture } from "../Picture";
import { Stars } from "../store/Stars";
import { NewsletterForm } from "../store/NewsletterForm";
import { PriceTag, ProductArt, ProductCard } from "../store/ProductCard";
import { HeroCake } from "./HeroCake";
import { LayerLegend } from "./LayerLegend";

/*
 * Homepage sections. Each theme picks the hero composition, the card style of each product row,
 * and the layout of the collections and flavours sections (see the theme definitions).
 */

interface Ctx {
  locale: Locale;
  m: Messages;
  theme: ThemeDefinition;
  boot: Bootstrap;
  /** The hero's featured cake; the scroll story builds the same cake. */
  featured: Card | null;
}

type Of<T extends HomeSectionData["type"]> = Extract<HomeSectionData, { type: T }>;

const t = (v: Parameters<typeof pickText>[0], locale: Locale) => pickText(v, locale);

function SectionHead({ title, intro, link, linkText, center }: { title: string; intro?: string; link?: string; linkText?: string; center?: boolean }) {
  return (
    <header className={`section-head ${center ? "section-head-center" : ""}`}>
      <div className="section-head-text">
        <h2 className="display t-2">{title}</h2>
        {intro ? <p className="lede muted mt-3">{intro}</p> : null}
      </div>
      {link && linkText ? (
        <Link href={link} className="section-link">
          {linkText}
        </Link>
      ) : null}
    </header>
  );
}

export function Hero({ s, ctx }: { s: Of<"hero">; ctx: Ctx }) {
  const { locale, m, theme } = ctx;
  const p = s.featured;
  const name = p ? t(p.name, locale) : "";
  const poster = s.poster ?? p?.hoverImage ?? p?.image ?? null;
  return (
    <section className="hero" data-composition={theme.hero} aria-labelledby="hero-title">
      <div className="hero-backdrop" aria-hidden="true" />
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 id="hero-title" className="display t-hero hero-title">
            {t(s.headline, locale)}
          </h1>
          <p className="lede hero-sub">{t(s.sub, locale)}</p>
          <div className="hero-actions">
            <Link href={`/${locale}/shop`} className="btn btn-primary">
              {t(s.ctaShop, locale) || m.common.shopNow}
            </Link>
            <Link href={`/${locale}/build`} className="btn btn-quiet">
              {t(s.ctaCustom, locale) || m.common.designCake}
            </Link>
          </div>
        </div>
        {p ? (
          <div className="hero-visual">
            <HeroCake product={p} poster={poster} look={theme.scene} locale={locale} label={`${m.home.inside}: ${name}`} />
            {p.anatomy ? <LayerLegend anatomy={p.anatomy} locale={locale} title={m.home.inside} className="hero-legend" showMm={theme.key === "artisan"} /> : null}
            <Link href={`/${locale}/p/${p.slug}`} className="hero-featured">
              <span className="display hero-featured-name">{name}</span>
              <PriceTag product={p} locale={locale} m={m} className="hero-featured-price" />
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function Collections({ s, ctx }: { s: Of<"collections">; ctx: Ctx }) {
  const { locale, theme } = ctx;
  const cols = s.collections ?? [];
  if (cols.length === 0) return null;
  return (
    <section className="section" data-layout={theme.layouts.collections} aria-labelledby="h-collections">
      <div className="wrap" id="h-collections">
        <SectionHead title={t(s.title, locale)} intro={t(s.intro, locale)} />
      </div>
      <ul className="collections wrap">
        {cols.map((c, i) => (
          <li key={c.id} className="collection" style={{ ["--i" as string]: i }}>
            <Link href={`/${locale}/collections/${c.slug}`} className="collection-link">
              <span className="collection-frame">{c.image ? <Picture media={c.image} locale={locale} sizes="(min-width: 1024px) 25vw, 60vw" alt="" /> : null}</span>
              <span className="collection-text">
                <span className="display t-3 collection-name">
                  {t(c.name, locale)}
                </span>
                {c.description ? <span className="collection-desc small muted">{t(c.description, locale)}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProductRow({ products, ctx, variant, title, intro, link, linkText, id, layout = "grid" }: { products: Card[]; ctx: Ctx; variant: ThemeDefinition["cards"]["grid"]; title: string; intro?: string; link?: string; linkText?: string; id: string; layout?: "grid" | "rail" }) {
  const { locale, m } = ctx;
  if (products.length === 0) return null;
  return (
    <section className="section" aria-labelledby={id}>
      <div className="wrap">
        <div id={id}>
          <SectionHead title={title} intro={intro} link={link} linkText={linkText} />
        </div>
        <div className={layout === "rail" ? "rail mt-10" : `product-grid mt-10 ${products.length % 4 === 0 ? "grid-4" : ""}`}>
          {products.map((p) => (
            <ProductCard key={p.id} product={p} locale={locale} m={m} variant={variant} />
          ))}
        </div>
      </div>
    </section>
  );
}

export function Bestsellers({ s, ctx }: { s: Of<"bestsellers">; ctx: Ctx }) {
  return <ProductRow id="h-best" products={s.products ?? []} ctx={ctx} variant={ctx.theme.cards.bestsellers} title={t(s.title, ctx.locale)} link={`/${ctx.locale}/shop?sort=popular`} linkText={ctx.m.common.viewAll} />;
}

export function Seasonal({ s, ctx }: { s: Of<"seasonal">; ctx: Ctx }) {
  const slug = s.collection?.slug;
  return (
    <ProductRow
      id="h-seasonal"
      products={s.products ?? []}
      ctx={ctx}
      variant={ctx.theme.cards.seasonal}
      title={t(s.title, ctx.locale)}
      intro={t(s.body, ctx.locale)}
      link={slug ? `/${ctx.locale}/collections/${slug}` : undefined}
      linkText={ctx.m.home.seeCollection}
    />
  );
}

export function Gifts({ s, ctx }: { s: Of<"gifts">; ctx: Ctx }) {
  const slug = s.collection?.slug;
  return (
    <ProductRow
      id="h-gifts"
      products={(s.products ?? []).slice(0, 8)}
      ctx={ctx}
      variant={ctx.theme.cards.gifts}
      title={t(s.title, ctx.locale)}
      intro={t(s.body, ctx.locale)}
      link={slug ? `/${ctx.locale}/collections/${slug}` : `/${ctx.locale}/gifts`}
      linkText={ctx.m.home.shopGifts}
      layout="rail"
    />
  );
}

export function Flavours({ s, ctx }: { s: Of<"flavours">; ctx: Ctx }) {
  const { locale, m, theme } = ctx;
  return (
    <section className="section flavours-section" data-layout={theme.layouts.flavours} aria-labelledby="h-flavours">
      <div className="wrap">
        <div id="h-flavours">
          <SectionHead title={t(s.title, locale)} intro={t(s.intro, locale)} link={`/${locale}/flavours`} linkText={m.home.exploreFlavours} />
        </div>
        <ul className="flavour-list mt-10">
          {FLAVOURS.map((f) => (
            <li key={f.key} className="flavour" style={{ ["--deep" as string]: f.palette.deep, ["--base" as string]: f.palette.base, ["--light" as string]: f.palette.light, ["--accent" as string]: f.palette.accent }}>
              <Link href={`/${locale}/flavours?f=${f.key}`} className="flavour-link">
                <span className="flavour-chip" aria-hidden="true" />
                <span className="flavour-name">{t(f.name, locale)}</span>
                <span className="flavour-note small">{t(f.note, locale)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Signature({ s, ctx }: { s: Of<"signature">; ctx: Ctx }) {
  const { locale, m } = ctx;
  const p = s.product;
  if (!p) return null;
  const pic = p.hoverImage ?? p.image;
  return (
    <section className="section signature" aria-labelledby="h-signature">
      <div className="wrap signature-grid">
        <div className="signature-visual">
          {pic ? <Picture media={pic} locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" alt={t(p.name, locale)} /> : <ProductArt product={p} locale={locale} />}
        </div>
        <div className="signature-copy">
          <h2 id="h-signature" className="display t-2">
            {t(s.title, locale)}
          </h2>
          <p className="display t-3 mt-6 signature-name">{t(p.name, locale)}</p>
          <p className="lede mt-4">{t(s.body, locale)}</p>
          {p.anatomy ? <LayerLegend anatomy={p.anatomy} locale={locale} title={m.home.inside} className="mt-8" /> : null}
          <div className="mt-8 flex flex-wrap items-center gap-6">
            <Link href={`/${locale}/p/${p.slug}`} className="btn btn-primary">
              {m.home.orderThis}
            </Link>
            <PriceTag product={p} locale={locale} m={m} className="text-lg" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function BuilderTeaser({ s, ctx }: { s: Of<"builder">; ctx: Ctx }) {
  const { locale, m, boot } = ctx;
  const pic = boot.categories.find((c) => c.slug === "custom-cakes")?.image ?? null;
  return (
    <section className="section builder-teaser" aria-labelledby="h-builder">
      <div className="wrap builder-grid">
        <div className="builder-copy">
          <h2 id="h-builder" className="display t-2">
            {t(s.title, locale)}
          </h2>
          <p className="lede mt-4">{t(s.body, locale)}</p>
          <ul className="builder-points mt-8">
            {m.home.builderPoints.map((pt) => (
              <li key={pt}>{pt}</li>
            ))}
          </ul>
          <Link href={`/${locale}/build`} className="btn btn-primary mt-10">
            {m.home.startDesigning}
          </Link>
        </div>
        <div className="builder-visual">{pic ? <Picture media={pic} locale={locale} sizes="(min-width: 1024px) 45vw, 100vw" alt="" /> : null}</div>
      </div>
    </section>
  );
}

export function Weddings({ s, ctx }: { s: Of<"weddings">; ctx: Ctx }) {
  const { locale, m, boot } = ctx;
  const pic = s.mediaItem ?? boot.categories.find((c) => c.slug === "wedding-cakes")?.image ?? null;
  return (
    <section className="section weddings" aria-labelledby="h-weddings">
      <div className="wrap weddings-grid">
        <div className="weddings-visual">{pic ? <Picture media={pic} locale={locale} sizes="(min-width: 1024px) 40vw, 100vw" alt="" /> : null}</div>
        <div className="weddings-copy">
          <h2 id="h-weddings" className="display t-1">
            {t(s.title, locale)}
          </h2>
          <p className="lede mt-6">{t(s.body, locale)}</p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link href={`/${locale}/weddings`} className="btn btn-primary">
              {m.home.planWedding}
            </Link>
            <Link href={`/${locale}/events`} className="btn btn-quiet">
              {m.nav.events}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Atelier({ s, ctx }: { s: Of<"atelier">; ctx: Ctx }) {
  const { locale, m } = ctx;
  return (
    <section className="section atelier" aria-labelledby="h-atelier">
      <div className="wrap atelier-grid">
        <h2 id="h-atelier" className="display t-2">
          {t(s.title, locale)}
        </h2>
        <div>
          <p className="atelier-body display">{t(s.body, locale)}</p>
          <Link href={`/${locale}/about`} className="section-link mt-8 inline-block">
            {m.home.readStory}
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Reviews({ s, ctx }: { s: Of<"reviews">; ctx: Ctx }) {
  const { locale, m, boot } = ctx;
  const reviews = s.reviews ?? [];
  if (reviews.length === 0) return null;
  return (
    <section className="section reviews" aria-labelledby="h-reviews">
      <div className="wrap">
        <div id="h-reviews">
          <SectionHead title={t(s.title, locale)} />
        </div>
        <ul className="review-list mt-10">
          {reviews.slice(0, 4).map((r) => (
            <li key={r.id} className="review">
              <Stars rating={r.rating} label={fmt(m.common.rated, { r: r.rating })} />
              <blockquote className="review-body mt-4">{r.body}</blockquote>
              <p className="small muted mt-4">
                {r.isDemo && boot.store.demoMode ? <span className="tag me-2">{m.common.example}</span> : null}
                {r.isDemo ? null : r.author}
                {r.product ? (
                  <>
                    {r.isDemo ? "" : ", "}
                    <Link href={`/${locale}/p/${r.product.slug}`} className="link">
                      {t(r.product.name, locale)}
                    </Link>
                  </>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Gallery({ s, ctx }: { s: Of<"gallery">; ctx: Ctx }) {
  const { locale } = ctx;
  const media = s.media ?? [];
  if (media.length === 0) return null;
  const handle = s.handle.replace(/^@/, "");
  return (
    <section className="section gallery" aria-labelledby="h-gallery">
      <div className="wrap">
        <div id="h-gallery">
          <SectionHead title={t(s.title, locale)} link={handle ? `https://instagram.com/${encodeURIComponent(handle)}` : undefined} linkText={handle ? `@${handle}` : undefined} />
        </div>
        <ul className="gallery-grid mt-10">
          {media.slice(0, 8).map((md) => (
            <li key={md.id} className="gallery-item media">
              <Picture media={md} locale={locale} sizes="(min-width: 1024px) 25vw, 50vw" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Newsletter({ s, ctx }: { s: Of<"newsletter">; ctx: Ctx }) {
  const { locale, theme } = ctx;
  return (
    <section className="section newsletter" aria-labelledby="h-newsletter">
      <div className="wrap newsletter-grid">
        <div>
          <h2 id="h-newsletter" className="display t-2">
            {t(s.title, locale)}
          </h2>
          <p className="lede mt-4">{t(s.body, locale)}</p>
        </div>
        <div>
          <NewsletterForm tone={theme.mode === "dark" ? "default" : "inverse"} />
        </div>
      </div>
    </section>
  );
}

export type { Ctx as HomeCtx };
