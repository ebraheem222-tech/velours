import "@/styles/home.css";
import "@/styles/theatre.css";
import "@/styles/scene.css";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { userAgent } from "next/server";
import { isLocale, pickText } from "@velours/shared";
import { HomeSection } from "@/components/home/HomeSection";
import { LazySection } from "@/components/home/LazySection";
import { drawnWithPage, homeContext } from "@/lib/home";
import { getBootstrap } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const boot = await getBootstrap(locale);
  return {
    title: {
      absolute: `${pickText(boot.site.storeName, locale)}: ${pickText(boot.site.tagline, locale)}`,
    },
    alternates: { canonical: `/${locale}` },
  };
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [{ ctx, sections }, head] = await Promise.all([
    homeContext(locale),
    headers(),
  ]);
  const theme = ctx.theme;
  // Search engines read the whole page at once: they get every section in the page itself.
  const everything = userAgent({ headers: head }).isBot;
  return (
    <div className="home" data-theme-hero={theme.hero}>
      {sections.map((s, i) =>
        everything || drawnWithPage(s, i) ? (
          <HomeSection key={s.id} s={s} ctx={ctx} />
        ) : (
          <LazySection
            key={s.id}
            id={s.id}
            type={s.type}
            variant={
              s.type === "cinema"
                ? s.mode === "scroll" || s.frames
                  ? "scroll"
                  : s.size
                : undefined
            }
            order={i}
            locale={locale}
          />
        ),
      )}
      <noscript>
        <p className="wrap section">
          <a className="btn btn-primary" href={`/${locale}/shop`}>
            {ctx.m.common.shopNow}
          </a>
        </p>
      </noscript>
    </div>
  );
}
