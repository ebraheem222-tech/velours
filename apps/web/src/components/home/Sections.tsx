import type { CSSProperties } from "react";
import { CardLink as Link } from "../store/CardLink";
import { FLAVOURS, pickText, type Locale, type ThemeDefinition } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import { layerSpots, podiumStyle } from "@/lib/slice";
import { cakeSubject, type Bootstrap, type HomeSectionData, type ProductCard as Card } from "@/lib/types";
import { Floats, type FloatItem } from "../motion/Floats";
import { Motes } from "../motion/Motes";
import { DripEdge, Podium } from "../motion/Scenery";
import { CurtainCue } from "../motion/Curtain";
import { TheatreSet } from "../motion/TheatreSet";
import { Picture } from "../Picture";
import { SceneVideo } from "../scene/SceneVideo";
import { Stars } from "../store/Stars";
import { NewsletterForm } from "../store/NewsletterForm";
import { PriceTag, ProductArt, ProductCard } from "../store/ProductCard";
import { DesignPeek } from "./DesignPeek";
import { FeatureCard } from "./FeatureCard";
import { FlavourArt } from "../FlavourArt";
import { HeroCake } from "./HeroCake";
import { LayerCallouts } from "./LayerCallouts";
import { LayerLegend } from "./LayerLegend";

/*
 * Homepage sections. Each theme picks the hero composition, the card style of each product row,
 * and the layout of the collections and flavours sections (see the theme definitions).
 */

interface Ctx {
  locale: Locale;
  m: Messages;
  theme: ThemeDefinition;
  /** The theme's light or dark counterpart, when it has one. */
  other: ThemeDefinition | null;
  boot: Bootstrap;
  /** The cake the scroll story builds. */
  featured: Card | null;
  /** Cakes that have a place of their own on the page (hero, signature): rows lead with another one. */
  shown: string[];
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

/** A headline whose words arrive one after another. Whole words only: Arabic letters must stay joined. */
function Words({ text }: { text: string }) {
  return text.split(/\s+/).map((w, i, all) => (
    <span key={i} className="word" style={{ ["--i" as string]: i }}>
      {w}
      {i < all.length - 1 ? " " : ""}
    </span>
  ));
}

/** What drifts past the hero's cake on a large stage: around it and at its foot, clear of the words and of the layers
 *  named to its left or right. */
const HERO_FLOATS: FloatItem[] = [
  { art: "raspberry", x: 24, y: 88, size: 7.5, turn: -18, near: 1.6 },
  { art: "macaron", x: 79, y: 90, size: 8.5, turn: 14, near: 1.5 },
  { art: "petal", x: 25, y: 48, size: 2.1, turn: 30, near: 0.8 },
  { art: "petal", x: 68, y: 50, size: 1.7, turn: -60, near: 0.65 },
  { art: "raspberry", x: 88, y: 79, size: 3, turn: 12, near: 1 },
  { art: "leaf", x: 13, y: 80, size: 2.5, turn: 40, near: 0.9 },
  { art: "blossom", x: 15, y: 55, size: 4, turn: -12, near: 1.05 },
  { art: "petal", x: 86, y: 62, size: 2.4, turn: 100, near: 1.1 },
];

/** The same on phones, around the cake: beside it, and at the foot of its podium. */
const CAKE_FLOATS: FloatItem[] = [
  { art: "raspberry", x: 3, y: 91, size: 5.4, turn: -18, near: 1.5 },
  { art: "macaron", x: 98, y: 88, size: 6, turn: 14, near: 1.4 },
  { art: "petal", x: 5, y: 26, size: 2.1, turn: 30, near: 0.8 },
  { art: "blossom", x: 97, y: 40, size: 3.3, turn: -12, near: 1.05 },
  { art: "petal", x: 96, y: 9, size: 1.8, turn: 100, near: 0.7 },
];

export function Hero({ s, ctx }: { s: Of<"hero">; ctx: Ctx }) {
  const { locale, m, theme } = ctx;
  const p = s.featured;
  const name = p ? t(p.name, locale) : "";
  const poster = s.poster ?? p?.hoverImage ?? p?.image ?? null;
  const theatre = theme.hero === "theatre";
  // The bakery's own film: behind the whole opening scene, or in the cake's place beside the words.
  const film = s.video ? s.videoLayout : null;
  // On a large stage the layers are named beside the cake itself; elsewhere in a list.
  const callouts = theatre && !film && p && poster?.id === p.hoverImage?.id && layerSpots(p) !== null;
  const stage = (
    <section className="hero" data-composition={theme.hero} data-video={film ?? undefined} aria-labelledby="hero-title" style={film ? ({ "--shade": s.shade / 100 } as CSSProperties) : undefined}>
      <div className="hero-backdrop" aria-hidden="true" />
      {film === "backdrop" && s.video ? (
        <div className="hero-film">
          <SceneVideo video={s.video} poster={s.poster} locale={locale} m={m} priority className="hero-film-video" />
          <div className="hero-film-veil" aria-hidden="true" />
        </div>
      ) : null}
      {theatre ? (
        <>
          <TheatreSet dark={theme.mode === "dark"} />
          <Motes className="th-motes" />
          {film ? null : <Floats items={HERO_FLOATS} className="th-floats" only="wide" />}
        </>
      ) : null}
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 id="hero-title" className="display t-hero hero-title">
            {theatre ? <Words text={t(s.headline, locale)} /> : t(s.headline, locale)}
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
        {film === "frame" && s.video ? (
          <div className="hero-visual hero-visual-film" style={s.video.width && s.video.height ? ({ "--ratio": `${s.video.width} / ${s.video.height}` } as CSSProperties) : undefined}>
            <SceneVideo video={s.video} poster={s.poster} locale={locale} m={m} priority fit="cover" sizes="(min-width: 1024px) 45vw, 92vw" className="hero-screen" />
            {p ? (
              <Link href={`/${locale}/p/${p.slug}`} className="hero-featured">
                <span className="display hero-featured-name">{name}</span>
                <PriceTag product={p} locale={locale} m={m} className="hero-featured-price" />
              </Link>
            ) : null}
          </div>
        ) : p && !film ? (
          <div className="hero-visual">
            {theatre ? <Podium className="hero-podium" style={podiumStyle(p)} dark={theme.mode === "dark"} /> : null}
            <HeroCake product={cakeSubject(p)} poster={poster} look={theme.scene} otherLook={ctx.other?.scene} locale={locale} label={`${m.home.inside}: ${name}`}>
              {callouts ? <LayerCallouts product={p} locale={locale} title={m.home.inside} className="hero-callouts" /> : null}
            </HeroCake>
            {theatre ? <Floats items={CAKE_FLOATS} className="cake-floats" only="phone" /> : null}
            {p.anatomy ? <LayerLegend anatomy={p.anatomy} locale={locale} title={m.home.inside} className={`hero-legend ${callouts ? "has-callouts" : ""}`} showMm={theme.key === "artisan"} /> : null}
            <Link href={`/${locale}/p/${p.slug}`} className="hero-featured">
              <span className="display hero-featured-name">{name}</span>
              <PriceTag product={p} locale={locale} m={m} className="hero-featured-price" />
            </Link>
          </div>
        ) : null}
      </div>
      {theatre ? <CurtainCue /> : null}
    </section>
  );
  return theatre ? (
    <>
      {stage}
      <DripEdge className="over-next" />
    </>
  ) : (
    stage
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

function ProductRow({ products, ctx, variant, title, intro, link, linkText, id, layout = "grid", lead }: { products: Card[]; ctx: Ctx; variant: ThemeDefinition["cards"]["grid"]; title: string; intro?: string; link?: string; linkText?: string; id: string; layout?: "grid" | "rail"; lead?: Card | null }) {
  const { locale, m } = ctx;
  if (products.length === 0) return null;
  return (
    <section className="section" aria-labelledby={id}>
      <div className="wrap">
        <div id={id}>
          <SectionHead title={title} intro={intro} link={link} linkText={linkText} />
        </div>
        {lead ? (
          <div className="mt-10">
            <FeatureCard product={lead} locale={locale} m={m} />
          </div>
        ) : null}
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
  const all = s.products ?? [];
  // The theatre gives one cake the whole width, then a row of four. It is one the visitor has not
  // just seen in the hero, nor meets again as the signature cake.
  const lead = ctx.theme.hero === "theatre" && all.length >= 5 ? (all.find((p) => p.anatomy && !ctx.shown.includes(p.id)) ?? null) : null;
  const rest = lead ? all.filter((p) => p.id !== lead.id).slice(0, 4) : all;
  return <ProductRow id="h-best" products={rest} lead={lead} ctx={ctx} variant={ctx.theme.cards.bestsellers} title={t(s.title, ctx.locale)} link={`/${ctx.locale}/shop?sort=popular`} linkText={ctx.m.common.viewAll} />;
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
                {theme.layouts.flavours === "drops" ? <FlavourArt flavour={f.key} className="flavour-art" /> : null}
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
  const named = ctx.theme.hero === "theatre" && layerSpots(p) !== null;
  return (
    <section className="section signature" aria-labelledby="h-signature">
      <div className="wrap signature-grid">
        <div className="signature-visual">
          {named ? <LayerCallouts product={p} locale={locale} title={m.home.inside} /> : null}
          {pic ? <Picture media={pic} locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" alt={t(p.name, locale)} /> : <ProductArt product={p} locale={locale} />}
        </div>
        <div className="signature-copy">
          <h2 id="h-signature" className="display t-2">
            {t(s.title, locale)}
          </h2>
          <p className="display t-3 mt-6 signature-name">{t(p.name, locale)}</p>
          <p className="lede mt-4">{t(s.body, locale)}</p>
          {p.anatomy ? <LayerLegend anatomy={p.anatomy} locale={locale} title={m.home.inside} className={`mt-8 ${named ? "has-callouts" : ""}`} /> : null}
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
        <div className="builder-visual">
          {ctx.theme.hero === "theatre" ? (
            <DesignPeek locale={locale} label={m.home.tryColours} />
          ) : pic ? (
            <Picture media={pic} locale={locale} sizes="(min-width: 1024px) 45vw, 100vw" alt="" />
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** On phones the words are under the cake, so the petals keep to its sides. */
const WEDDING_FLOATS: FloatItem[] = [
  { art: "petal", x: 8, y: 22, size: 3, turn: 20, near: 1.3 },
  { art: "petal", x: 20, y: 70, size: 2, turn: 110, near: 0.8, only: "wide" },
  { art: "petal", x: 47, y: 14, size: 1.8, turn: -40, near: 0.7, only: "wide" },
  { art: "blossom", x: 52, y: 82, size: 4.2, turn: -14, near: 1.1, only: "wide" },
  { art: "petal", x: 63, y: 88, size: 2.6, turn: 70, near: 1, only: "wide" },
  { art: "petal", x: 94, y: 78, size: 4.6, turn: -70, near: 1.7, only: "wide" },
  { art: "petal", x: 88, y: 12, size: 2.2, turn: 150, near: 0.8 },
  { art: "blossom", x: 91, y: 42, size: 4.2, turn: -14, near: 1.1, only: "phone" },
  { art: "petal", x: 11, y: 46, size: 2.4, turn: 110, near: 0.8, only: "phone" },
];

export function Weddings({ s, ctx }: { s: Of<"weddings">; ctx: Ctx }) {
  const { locale, m, boot } = ctx;
  const pic = s.mediaItem ?? boot.categories.find((c) => c.slug === "wedding-cakes")?.image ?? null;
  return (
    <section className="section weddings" aria-labelledby="h-weddings">
      {ctx.theme.hero === "theatre" ? <Floats items={WEDDING_FLOATS} className="petals" /> : null}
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
              {r.product?.image ? <Picture media={r.product.image} locale={locale} sizes="96px" alt="" className="review-cake" /> : null}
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
  const section = (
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
  return theme.hero === "theatre" ? (
    <>
      {section}
      <DripEdge className="nl-drip" flip />
    </>
  ) : (
    section
  );
}

export type { Ctx as HomeCtx };
