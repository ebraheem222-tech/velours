import Link from "next/link";
import { FLAVOUR_BY_KEY, formatMoney, isFlavour, pickText, type CardStyle, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import { fmt } from "@/lib/fmt";
import type { Media, ProductCard as Card } from "@/lib/types";
import { CakeIllustration, LayerStrip } from "../CakeIllustration";
import { Picture } from "../Picture";
import { QuickAddButton, WishButton } from "./CardActions";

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
        <s className="ms-2 opacity-60" aria-label={money(was)}>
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

function ArtWithHover({ product, locale, priority, sizes, swap = true }: { product: Card; locale: Locale; priority?: boolean; sizes?: string; swap?: boolean }) {
  return (
    <>
      <ProductArt product={product} locale={locale} priority={priority} sizes={sizes} className="card-art" />
      {swap && product.hoverImage ? (
        <Picture media={product.hoverImage} locale={locale} sizes={sizes} className="card-art-hover" alt="" />
      ) : null}
    </>
  );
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
  const s = sizes ?? "(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw";
  const cls = `card card-${variant} group ${className ?? ""}`;

  switch (variant) {
    case "floating":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block text-center">
            <div className="card-stage">
              <div className="media cutout aspect-square">
                <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              </div>
            </div>
            <h3 className="display t-4 mt-3">{name}</h3>
            <p className="small muted mt-1 line-clamp-1">{subtitle}</p>
            <PriceTag product={product} locale={locale} m={m} className="mt-2 block text-sm" />
          </Link>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );

    case "cinematic":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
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
          </Link>
          <WishButton product={product} className="absolute end-3 top-3" />
        </article>
      );

    case "fullbleed":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
            <div className="media relative aspect-[3/4]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
              <div className="card-scrim absolute inset-x-0 bottom-0 p-5 pt-16">
                <h3 className="display t-3">{name}</h3>
                <PriceTag product={product} locale={locale} m={m} className="mt-1 block text-sm" />
              </div>
            </div>
          </Link>
          <WishButton product={product} className="absolute end-3 top-3" />
        </article>
      );

    case "minimal":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
            <div className="media aspect-square">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
              <h3 className="text-[0.95rem] font-medium">{name}</h3>
              <PriceTag product={product} locale={locale} m={m} className="text-sm muted" />
            </div>
          </Link>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );

    case "ingredient":
      return (
        <article className={cls}>
          <Link href={href} className="card-link flex gap-3">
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
          </Link>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );

    case "horizontal":
      return (
        <article className={cls}>
          <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-5 sm:gap-8">
            <Link href={href} className="media aspect-square" tabIndex={-1} aria-hidden="true">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes="(min-width: 768px) 20vw, 40vw" />
            </Link>
            <div>
              <Flags product={product} m={m} />
              <h3 className="display t-3 mt-1">
                <Link href={href} className="card-link">
                  {name}
                </Link>
              </h3>
              <p className="muted mt-2 line-clamp-2 text-[0.95rem]">{subtitle}</p>
              {product.sizes.length > 1 ? (
                <p className="small muted mt-2">{product.sizes.map((z) => pickText(z.name, locale).split(/[,،]/)[0]).join(" / ")}</p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <PriceTag product={product} locale={locale} m={m} />
                <QuickAddButton product={product} label={m.common.quickView} />
              </div>
            </div>
          </div>
          <WishButton product={product} className="absolute end-0 top-0" />
        </article>
      );

    case "interactive":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
            <div className="media card-flip aspect-[4/5]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
          </Link>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="display t-4">
                <Link href={href}>{name}</Link>
              </h3>
              <PriceTag product={product} locale={locale} m={m} className="small muted mt-1 block" />
            </div>
            {product.type !== "CUSTOM_CAKE" ? <QuickAddButton product={product} label={m.common.quickView} compact /> : null}
          </div>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );

    case "gift":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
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
          </Link>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );

    case "magazine":
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
            <div className="media aspect-[4/5]">
              <ArtWithHover product={product} locale={locale} priority={priority} sizes={s} />
            </div>
            <h3 className="card-headline display t-2">{name}</h3>
            <p className="card-dek mt-2 line-clamp-2">{subtitle}</p>
            <PriceTag product={product} locale={locale} m={m} className="mt-3 block text-sm" />
          </Link>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );

    case "editorial":
    default:
      return (
        <article className={cls}>
          <Link href={href} className="card-link block">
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
          </Link>
          <WishButton product={product} className="absolute end-2 top-2" />
        </article>
      );
  }
}
