import "@/styles/home.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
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
} from "@/components/home/Sections";
import { Story } from "@/components/home/Story";
import { messages } from "@/lib/messages";
import { getBootstrap, getHome, getTheme } from "@/lib/server-api";
import type { HomeSectionData } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const boot = await getBootstrap(locale);
  return { title: { absolute: `${pickText(boot.site.storeName, locale)}: ${pickText(boot.site.tagline, locale)}` }, alternates: { canonical: `/${locale}` } };
}

function Section({ s, ctx }: { s: HomeSectionData; ctx: HomeCtx }) {
  switch (s.type) {
    case "hero":
      return <Hero s={s} ctx={ctx} />;
    case "collections":
      return <Collections s={s} ctx={ctx} />;
    case "bestsellers":
      return <Bestsellers s={s} ctx={ctx} />;
    case "story":
      return <Story s={s} locale={ctx.locale} m={ctx.m} look={ctx.theme.scene} product={ctx.featured} />;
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
    default:
      return null;
  }
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [boot, home] = await Promise.all([getBootstrap(locale), getHome(locale)]);
  const theme = await getTheme(locale);
  const sections = home.sections.filter((s) => s.enabled);
  const hero = sections.find((s): s is Extract<HomeSectionData, { type: "hero" }> => s.type === "hero");
  const ctx: HomeCtx = { locale, m: messages(locale), theme, boot, featured: hero?.featured ?? null };
  return (
    <div className="home" data-theme-hero={theme.hero}>
      {sections.map((s) => (
        <Section key={s.id} s={s} ctx={ctx} />
      ))}
    </div>
  );
}
