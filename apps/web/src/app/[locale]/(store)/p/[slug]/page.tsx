import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ALLERGEN_NAMES, isLocale, pickText, type AllergenKey, type CardStyle, type Locale } from "@velours/shared";
import { LayerCallouts } from "@/components/home/LayerCallouts";
import { LayerLegend } from "@/components/home/LayerLegend";
import { Picture } from "@/components/Picture";
import { BuyBox } from "@/components/product/BuyBox";
import { Gallery } from "@/components/product/Gallery";
import { WishButton } from "@/components/store/CardActions";
import { flavourColours, ProductCard } from "@/components/store/ProductCard";
import { Stars } from "@/components/store/Stars";
import { fmt } from "@/lib/fmt";
import { formatDate } from "@/lib/format";
import { type Messages } from "@/lib/messages";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { layerSpots } from "@/lib/slice";
import { apiFind, apiGet, getBootstrap, getThemes } from "@/lib/server-api";
import type { ProductCard as Card, ProductDetail, Review } from "@/lib/types";

type Props = { params: Promise<{ locale: string; slug: string }> };
type Detail = { product: ProductDetail; related: Card[]; complementary: Card[] };

const find = (slug: string, locale: Locale) => apiFind<Detail>(`/api/v1/products/${encodeURIComponent(slug)}`, { locale, revalidate: 30 });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const d = await find(slug, locale);
  if (!d) return {};
  const p = d.product;
  return pageMeta(
    locale,
    `/p/${p.slug}`,
    pickText(p.seo?.title, locale) || pickText(p.name, locale),
    pickText(p.seo?.description, locale) || pickText(p.subtitle, locale) || pickText(p.description, locale).slice(0, 160),
    { image: p.image?.url },
  );
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const d = await find(slug, locale);
  if (!d) notFound();
  const p = d.product;
  // The custom cake has its own page.
  if (p.type === "CUSTOM_CAKE") redirect(`/${locale}/build`);
  const m = await getMessages(locale);
  const [boot, { theme, other }, reviews] = await Promise.all([
    getBootstrap(locale),
    getThemes(locale),
    apiGet<Review[]>(`/api/v1/products/${encodeURIComponent(p.slug)}/reviews`, { locale, revalidate: 60 }).catch(() => [] as Review[]),
  ]);
  const name = pickText(p.name, locale);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const t = (x: Parameters<typeof pickText>[0]) => pickText(x, locale);
  const description = t(p.description);
  const story = t(p.story);

  // The store's own pictures let each layer be named on the cake itself.
  const named = layerSpots(p) !== null;
  return (
    <div className="product-page" style={flavourColours(p)}>
      <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(p, locale, boot.store.demoMode) }} />
      <div className="wrap product-top">
        <div className="product-gallery">
          <Gallery key={p.id} product={p} look={theme.scene} otherLook={other?.scene} colours={flavourColours(p)} />
        </div>
        <div className="product-info">
          <nav aria-label="Breadcrumb" className="crumbs small muted">
            <ol>
              <li>
                <Link href={`/${locale}/shop`}>{m.nav.allProducts}</Link>
              </li>
              {p.category ? (
                <li>
                  <Link href={`/${locale}/c/${p.category.slug}`}>{t(p.category.name)}</Link>
                </li>
              ) : null}
            </ol>
          </nav>
          <div className="flex items-start justify-between gap-4">
            <h1 className="display t-1">{name}</h1>
            <WishButton product={{ id: p.id, slug: p.slug, type: p.type, name: p.name, available: p.available }} className="shrink-0" />
          </div>
          {t(p.subtitle) ? <p className="lede mt-3">{t(p.subtitle)}</p> : null}
          {p.rating && p.rating.count > 0 ? (
            <a href="#reviews" className="mt-4 flex items-center gap-2 small">
              <Stars rating={p.rating.average} label={fmt(m.common.rated, { r: p.rating.average.toFixed(1) })} />
              <span className="muted">{p.rating.count === 1 ? m.common.oneReview : fmt(m.common.reviews, { n: p.rating.count })}</span>
            </a>
          ) : null}
          {t(p.servingsText) ? <p className="small muted mt-3">{t(p.servingsText)}</p> : null}
          <div className="mt-8">
            <BuyBox product={p} />
          </div>
          <div className="product-delivery mt-8">
            <h2 className="label">{m.product.deliveryTitle}</h2>
            <p className="small muted mt-1">{m.product.deliveryText}</p>
          </div>
        </div>
      </div>

      <div className="wrap product-details">
        {p.anatomy ? (
          <section className="product-inside" aria-labelledby="h-inside">
            <h2 id="h-inside" className="display t-2">
              {m.product.inside}
            </h2>
            <div className="product-inside-grid mt-8">
              {p.hoverImage ? (
                <div className={`product-cut ${named ? "is-named" : ""}`}>
                  <Picture media={p.hoverImage} locale={locale} alt={`${name}, ${m.product.viewSection}`} sizes="(min-width: 1024px) 45vw, 90vw" fit="contain" />
                  {named ? <LayerCallouts product={p} locale={locale} title={m.product.inside} showMm /> : null}
                </div>
              ) : null}
              <LayerLegend anatomy={p.anatomy} locale={locale} showMm className={`product-legend ${named ? "has-callouts" : ""}`} />
            </div>
          </section>
        ) : null}

        {p.contents?.length ? (
          <section className="product-contents" aria-labelledby="h-contents">
            <h2 id="h-contents" className="display t-2">
              {m.product.includes}
            </h2>
            <ul className="mt-6">
              {p.contents.map((c, i) => (
                <li key={i}>
                  <span className="contents-pic">{c.image ? <Picture media={c.image} locale={locale} alt="" sizes="4rem" /> : null}</span>
                  {c.slug ? (
                    <Link href={`/${locale}/p/${c.slug}`} className="link">
                      {t(c.name)}
                    </Link>
                  ) : (
                    <span>{t(c.name)}</span>
                  )}
                  {c.quantity > 1 ? <span className="num muted">× {c.quantity}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {description || story ? (
          <section className="product-about" aria-labelledby="h-about">
            <h2 id="h-about" className="display t-2">
              {m.product.description}
            </h2>
            {description ? <p className="lede mt-6 !max-w-[60ch] !text-[var(--c-ink)]">{description}</p> : null}
            {story ? <p className="muted mt-5 max-w-[62ch]">{story}</p> : null}
          </section>
        ) : null}

        <section className="product-allergens" aria-labelledby="h-ingredients">
          <h2 id="h-ingredients" className="display t-3">
            {m.product.ingredients}
          </h2>
          {p.ingredients.length ? <p className="mt-4">{p.ingredients.map((i) => t(i.name)).join(", ")}</p> : null}
          <h3 className="label mt-8">{m.product.allergens}</h3>
          <Allergens product={p} m={m} locale={locale} />
          <p className="small muted mt-4">{m.product.kitchenNote}</p>
        </section>
      </div>

      <section id="reviews" className="wrap product-reviews" aria-labelledby="h-reviews">
        <h2 id="h-reviews" className="display t-2">
          {m.product.reviews}
        </h2>
        {reviews.length ? (
          <ul className="review-list mt-8">
            {reviews.slice(0, 12).map((r) => (
              <li key={r.id} className="review">
                <Stars rating={r.rating} label={fmt(m.common.rated, { r: r.rating })} />
                {r.title ? <p className="mt-3 font-medium">{r.title}</p> : null}
                <blockquote className="review-body mt-3">{r.body}</blockquote>
                <p className="small muted mt-4">
                  {r.isDemo && boot.store.demoMode ? <span className="tag me-2">{m.common.example}</span> : <span className="me-2">{r.author}</span>}
                  <time dateTime={r.createdAt}>{formatDate(r.createdAt, locale)}</time>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted mt-4">{m.product.noReviews}</p>
        )}
        <p className="small muted mt-8">{m.product.reviewOnlyBuyers}</p>
      </section>

      {d.complementary.length ? <Row title={m.product.together} items={d.complementary} locale={locale} m={m} variant={theme.cards.bestsellers} /> : null}
      {d.related.length ? <Row title={m.product.related} items={d.related} locale={locale} m={m} variant={theme.cards.grid} /> : null}
    </div>
  );
}

function Allergens({ product: p, m, locale }: { product: ProductDetail; m: Messages; locale: Locale }) {
  const names = (list: string[]) => list.map((a) => pickText(ALLERGEN_NAMES[a as AllergenKey], locale) || a).join(", ");
  // Only what the kitchen has confirmed is shown; otherwise we say so instead of guessing.
  if (!p.allergensConfirmed || !p.allergens) return <p className="notice mt-2">{m.product.allergensPending}</p>;
  return (
    <div className="mt-2 grid gap-1">
      {p.allergens.length ? (
        <p>
          <span className="font-medium">{m.product.contains}:</span> {names(p.allergens)}
        </p>
      ) : (
        <p>{m.product.noAllergens}</p>
      )}
      {p.mayContain?.length ? (
        <p>
          <span className="font-medium">{m.product.mayContain}:</span> {names(p.mayContain)}
        </p>
      ) : null}
    </div>
  );
}

function Row({ title, items, locale, m, variant }: { title: string; items: Card[]; locale: Locale; m: Messages; variant: CardStyle }) {
  return (
    <section className="wrap product-row" aria-label={title}>
      <h2 className="display t-2">{title}</h2>
      <ul className="product-grid grid-4 mt-8">
        {items.map((it) => (
          <li key={it.id}>
            <ProductCard product={it} locale={locale} m={m} variant={variant} sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 50vw" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Structured data for search engines. Example reviews in a demo store are never reported as ratings. */
function jsonLd(p: ProductDetail, locale: Locale, demo: boolean): string {
  const prices = p.variants.length ? p.variants.map((v) => v.priceMinor) : [p.priceFromMinor];
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: pickText(p.name, locale),
    description: pickText(p.subtitle, locale) || pickText(p.description, locale),
    image: p.image ? new URL(p.image.url, process.env.PUBLIC_WEB_URL ?? "http://localhost:3050").toString() : undefined,
    sku: p.slug,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "ILS",
      lowPrice: (Math.min(...prices) / 100).toFixed(2),
      highPrice: (Math.max(...prices) / 100).toFixed(2),
      availability: p.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };
  if (!demo && p.rating && p.rating.count > 0) {
    data.aggregateRating = { "@type": "AggregateRating", ratingValue: p.rating.average.toFixed(1), reviewCount: p.rating.count };
  }
  // "<" is escaped so the text can never close the script element.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
