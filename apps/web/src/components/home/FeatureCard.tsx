import { pickText, type Locale } from "@velours/shared";
import type { Messages } from "@/lib/messages";
import type { ProductCard as Card } from "@/lib/types";
import { Pour } from "../motion/Scenery";
import { WishButton } from "../store/CardActions";
import { CardLink } from "../store/CardLink";
import { ArtWithHover, flavourColours, PriceTag } from "../store/ProductCard";

/**
 * One cake given the whole width, in light of its own flavour's colour. It is a card like the
 * others: active, glaze runs along its edge and the cake is cut.
 */
export function FeatureCard({ product, locale, m }: { product: Card; locale: Locale; m: Messages }) {
  const name = pickText(product.name, locale);
  const href = product.type === "CUSTOM_CAKE" ? `/${locale}/build` : `/${locale}/p/${product.slug}`;
  return (
    <article className="card card-feature" style={flavourColours(product)} data-card="" data-tilt="">
      <CardLink href={href} className="card-link feature-grid">
        <span className="feature-set" aria-hidden="true">
          <Pour wide />
        </span>
        <span className="feature-cake">
          <ArtWithHover product={product} locale={locale} sizes="(min-width: 1024px) 45vw, 92vw" />
        </span>
        <span className="feature-copy">
          <h3 className="display t-1">{name}</h3>
          <span className="lede">{pickText(product.subtitle, locale)}</span>
          <PriceTag product={product} locale={locale} m={m} className="feature-price" />
          <span className="btn btn-primary">{m.home.orderThis}</span>
        </span>
      </CardLink>
      <WishButton product={{ id: product.id, slug: product.slug, type: product.type, name: product.name, available: product.available }} className="absolute end-5 top-5" />
    </article>
  );
}
