import type { CSSProperties } from "react";
import Link from "next/link";
import { FLAVOUR_BY_KEY, formatMoney, isFlavour, pickText, type CardStyle, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import { sliceStyle } from "@/lib/slice";
import type { Media, ProductCard as Card, ProductRef } from "@/lib/types";
import { CakeIllustration, LayerStrip } from "../CakeIllustration";
import { Pour } from "../motion/Scenery";
import { Picture } from "../Picture";
import { QuickAddButton, WishButton } from "./CardActions";
import { CardLink } from "./CardLink";

type M = Pick<Messages, "common" | "product">;

interface Props {
  product: Card;
  locale: Locale;
  m: M;
  variant: CardStyle;
  priority?: boolean;
  sizes?: string;
  className?: string;
}

export function PriceTag({ product, locale, m, className }: { product: Card; locale: Locale; m: M; className?: string }) {
  const money = (n: number) => formatMoney(n, "ILS", locale);
  const now = product.salePriceFromMinor ?? product.priceFromMinor;
  const was = product.salePriceFromMinor ? product.priceFromMinor : product.compareAtMinor;
  if (product.type === "CUSTOM_CAKE") return <span className={`num ${className ?? ""}`}>{m.common.designCake}</span>;
  return (
    <span className={`num whitespace-nowrap ${className ?? ""}`}>
      {product.hasRange ? fmt(m.common.from, { price: money(now) }) : money(now)}
      {was && was > now ? (
        <s className="ms-2 opacity-75" aria-label={money(was)}>
          {money(was)}
        </s>
      ) : null}
    </span>
  );
}

/** The product's picture, or a drawing of its layers when it has none yet. */
export function ProductArt({
  product,
  locale,
  media,
  priority,
  sizes,
  className,
}: {
  product: Card;
  locale: Locale;
  media?: Media | null;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const img = media === undefined ? product.image : media;
  if (img) return <Picture media={img} locale={locale} priority={priority} sizes={sizes} className={className} alt={pickText(product.name, locale)} />;
  if (product.anatomy) return <CakeIllustration anatomy={product.anatomy} seed={product.slug.length * 13} className={`h-full w-full ${className ?? ""}`} />;
  const f = product.flavours.find(isFlavour);
  const palette = f ? FLAVOUR_BY_KEY[f].palette : null;
  return (
    <span className={`grid h-full w-full place-items-center ${className ?? ""}`} style={{ background: palette?.light ?? "var(--c-surface-alt)" }} aria-hidden="true">
      <span className="display text-6xl" style={{ color: palette?.deep ?? "var(--c-ink)" }}>
        {pickText(product.name, locale).slice(0, 1)}
      </span>
    </span>
  );
}

/**
 * The product's picture, and what happens when its card is active: the store's own cakes are cut in
 * place (a piece slides out and shows the layers); other pairs of pictures turn from one to the other.
 */
export function ArtWithHover({ product, locale, priority, sizes }: { product: Card; locale: Locale; priority?: boolean; sizes?: string }) {
  const cut = sliceStyle(product);
  return (
    <span className={`art ${cut ? "art-cut" : product.hoverImage ? "art-turn" : ""}`} style={cut ?? undefined} data-morph="">
      {product.hoverImage ? <Picture media={product.hoverImage} locale={locale} sizes={sizes} className="art-inside" alt="" /> : null}
      <ProductArt product={product} locale={locale} priority={priority} sizes={sizes} className="art-whole" />
    </span>
  );
}

/** The colours of the product's first flavour, for glaze that matches the cake. */
export function flavourColours(product: Pick<Card, "flavours">): CSSProperties | undefined {
  const f = product.flavours.find(isFlavour);
  if (!f) return undefined;
  const { deep, base, light } = FLAVOUR_BY_KEY[f].palette;
  return { ["--fl-deep" as string]: deep, ["--fl-base" as string]: base, ["--fl-light" as string]: light };
}

function Flags({ product, m }: { product: Card; m: M }) {
  if (!product.available) return <span className="tag">{m.product.soldOut}</span>;
  if (product.lowStock) return <span className="tag">{m.product.lowStock}</span>;
  return null;
}

export function ProductCard({ product, locale, m, variant, priority, sizes, className }: Props) {
  const href = product.type === "CUSTOM_CAKE" ? `/${locale}/build` : `/${locale}/p/${product.slug}`;
  const name = pickText(product.name, locale);
  const subtitle = pickText(product.subtitle, locale);
  const ref: ProductRef = { id: product.id, slug: product.slug, type: product.type, name: product.name, available: product.available };
  const s = sizes ?? "(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw";
  const cls = `card card-${variant} group ${className ?? ""}`;

  switch (variant) {
    case "floating":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block text-center">
            <div className="card-stage">
              <div className="media cutout aspect-square">
                <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              </div>
            </div>
            <h3 className="display t-4 mt-3">{name}</h3>
            <p className="small muted mt-1 line-clamp-1">{subtitle}</p>
            <PriceTag product={product} locale={locale} m={m} className="mt-2 block text-sm" />
          </CardLink>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );

    case "cinematic":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="card-spot relative aspect-[4/5] overflow-hidden">
              <div className="media cutout absolute inset-[6%_6%_22%]">
                <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              </div>
              <div className="absolute inset-x-0 bottom-0 p-5">
                <h3 className="display t-3">{name}</h3>
                <div className="mt-1 flex items-baseline justify-between gap-3">
                  <p className="small line-clamp-1 opacity-75">{subtitle}</p>
                  <PriceTag product={product} locale={locale} m={m} className="card-price text-sm" />
                </div>
              </div>
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-3 top-3" />
        </article>
      );

    case "fullbleed":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="media relative aspect-[3/4]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              <div className="card-scrim absolute inset-x-0 bottom-0 p-5 pt-16">
                <h3 className="display t-3">{name}</h3>
                <PriceTag product={product} locale={locale} m={m} className="mt-1 block text-sm" />
              </div>
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-3 top-3" />
        </article>
      );

    case "minimal":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="media aspect-square">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
              <h3 className="text-md font-medium">{name}</h3>
              <PriceTag product={product} locale={locale} m={m} className="text-sm muted" />
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );

    case "ingredient":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link flex gap-3">
            {product.anatomy ? <LayerStrip anatomy={product.anatomy} className="w-2 shrink-0 rounded-full" /> : null}
            <div className="min-w-0 flex-1">
              <div className="media aspect-[4/5]">
                <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              </div>
              <h3 className="display t-4 mt-3">{name}</h3>
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={m.product.inside}>
                {product.flavours.filter(isFlavour).slice(0, 3).map((f) => (
                  <li key={f} className="tag">
                    <span className="swatch !h-2.5 !w-2.5" style={{ background: FLAVOUR_BY_KEY[f].palette.base }} />
                    {pickText(FLAVOUR_BY_KEY[f].name, locale)}
                  </li>
                ))}
              </ul>
              <PriceTag product={product} locale={locale} m={m} className="mt-2 block text-sm" />
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );

    case "horizontal":
      return (
        <article className={cls} data-card="" data-tilt="">
          <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-5 sm:gap-8">
            <Link href={href} className="media aspect-square" tabIndex={-1} aria-hidden="true">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes="(min-width: 768px) 20vw, 40vw" />
            </Link>
            <div>
              <Flags product={product} m={m} />
              <h3 className="display t-3 mt-1">
                <CardLink href={href} className="card-link">
                  {name}
                </CardLink>
              </h3>
              <p className="muted mt-2 line-clamp-2 text-md">{subtitle}</p>
              {product.sizes.length > 1 ? (
                <p className="small muted mt-2">{product.sizes.map((z) => pickText(z.name, locale).split(/[,،]/)[0]).join(" / ")}</p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <PriceTag product={product} locale={locale} m={m} />
                <QuickAddButton product={ref} label={m.common.quickView} />
              </div>
            </div>
          </div>
          <WishButton product={ref} className="absolute end-0 top-0" />
        </article>
      );

    case "interactive":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="media card-flip aspect-[4/5]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
          </CardLink>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="display t-4">
                <Link href={href}>{name}</Link>
              </h3>
              <PriceTag product={product} locale={locale} m={m} className="small muted mt-1 block" />
            </div>
            {product.type !== "CUSTOM_CAKE" ? <QuickAddButton product={ref} label={m.common.quickView} compact /> : null}
          </div>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );

    case "gift":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="card-box relative">
              <div className="media aspect-square">
                <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              </div>
              <span className="card-ribbon" aria-hidden="true" />
            </div>
            <div className="mt-4 text-center">
              <h3 className="display t-4">{name}</h3>
              <p className="small muted mt-1 line-clamp-1">{subtitle}</p>
              <PriceTag product={product} locale={locale} m={m} className="mt-2 block text-sm" />
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );

    case "glaze":
      return (
        <article className={cls} style={flavourColours(product)} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="gz-stage">
              <div className="gz-plate">
                <Pour mirrored={product.slug.length % 2 === 0} />
              </div>
              <div className="gz-cake">
                <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              </div>
            </div>
            <div className="gz-text">
              <h3 className="display t-4">{name}</h3>
              <p className="small muted mt-1 line-clamp-1">{subtitle}</p>
              <p className="gz-buy mt-2">
                <PriceTag product={product} locale={locale} m={m} className="gz-price" />
                <Flags product={product} m={m} />
              </p>
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-3 top-3" />
          <span className="gz-add">
            <QuickAddButton product={ref} label={m.common.quickView} compact />
          </span>
        </article>
      );

    case "magazine":
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="media aspect-[4/5]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
            <h3 className="card-headline display t-2">{name}</h3>
            <p className="card-dek mt-2 line-clamp-2">{subtitle}</p>
            <PriceTag product={product} locale={locale} m={m} className="mt-3 block text-sm" />
          </CardLink>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );

    case "editorial":
    default:
      return (
        <article className={cls} data-card="" data-tilt="">
          <CardLink href={href} className="card-link block">
            <div className="media aspect-[4/5]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-4">
              <h3 className="display t-4">{name}</h3>
              <PriceTag product={product} locale={locale} m={m} className="shrink-0 text-sm" />
            </div>
            <p className="small muted mt-1 line-clamp-1">{subtitle}</p>
            <div className="mt-2">
              <Flags product={product} m={m} />
            </div>
          </CardLink>
          <WishButton product={ref} className="absolute end-2 top-2" />
        </article>
      );
  }
}
