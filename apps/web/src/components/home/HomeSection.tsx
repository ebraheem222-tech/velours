import { cakeSubject, type HomeSectionData } from "@/lib/types";
import { CinemaScene } from "../scene/CinemaScene";
import {
  Atelier,
  Bestsellers,
  BuilderTeaser,
  Collections,
  Flavours,
  Gallery,
  Gifts,
  Hero,
  Newsletter,
  Reviews,
  Seasonal,
  Signature,
  Weddings,
  type HomeCtx,
} from "./Sections";
import { Story } from "./Story";

/** One section of the homepage, by its type. Rendered with the page, or later when the visitor comes near it. */
export function HomeSection({ s, ctx }: { s: HomeSectionData; ctx: HomeCtx }) {
  switch (s.type) {
    case "hero":
      return <Hero s={s} ctx={ctx} />;
    case "collections":
      return <Collections s={s} ctx={ctx} />;
    case "bestsellers":
      return <Bestsellers s={s} ctx={ctx} />;
    case "story":
      return <Story s={s} locale={ctx.locale} m={ctx.m} look={ctx.theme.scene} otherLook={ctx.other?.scene} product={ctx.featured ? cakeSubject(ctx.featured) : null} theatre={ctx.theme.hero === "theatre"} />;
    case "flavours":
      return <Flavours s={s} ctx={ctx} />;
    case "signature":
      return <Signature s={s} ctx={ctx} />;
    case "seasonal":
      return <Seasonal s={s} ctx={ctx} />;
    case "builder":
      return <BuilderTeaser s={s} ctx={ctx} />;
    case "weddings":
      return <Weddings s={s} ctx={ctx} />;
    case "gifts":
      return <Gifts s={s} ctx={ctx} />;
    case "atelier":
      return <Atelier s={s} ctx={ctx} />;
    case "reviews":
      return <Reviews s={s} ctx={ctx} />;
    case "gallery":
      return <Gallery s={s} ctx={ctx} />;
    case "newsletter":
      return <Newsletter s={s} ctx={ctx} />;
    case "cinema":
      return <CinemaScene s={s} locale={ctx.locale} m={ctx.m} />;
    default:
      return null;
  }
}
