import "../globals.css";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { direction, isLocale, LOCALES, pickText } from "@velours/shared";
import { fontVariables } from "@/lib/fonts";
import { preloadThemeFonts } from "@/lib/font-preload";
import { getBootstrap, getTheme, getThemes } from "@/lib/server-api";
import { themeStyleTag } from "@/lib/theme-css";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const boot = await getBootstrap(locale);
  const name = pickText(boot.site.storeName, locale);
  const suffix = boot.site.seo.titleSuffix || name;
  return {
    metadataBase: new URL(process.env.PUBLIC_WEB_URL ?? "http://localhost:3050"),
    title: { default: `${name}: ${pickText(boot.site.tagline, locale)}`, template: `%s | ${suffix}` },
    description: pickText(boot.site.seo.description, locale),
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) },
    openGraph: { siteName: name, locale, type: "website" },
    // A preview, and a demo shown by link (DEMO_SITE), stay out of search engines.
    robots: boot.preview || boot.store.demoSite ? { index: false, follow: false } : undefined,
  };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const theme = await getTheme(locale);
  return { themeColor: theme.colors.ground, colorScheme: theme.mode };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { theme, other } = await getThemes(locale);
  preloadThemeFonts(theme, locale);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang={locale}
      dir={direction(locale)}
      className={fontVariables}
      data-theme={theme.key}
      data-mode={theme.mode}
      data-texture={theme.texture}
      data-button={theme.shape.button}
      data-ornament={theme.ornament}
      suppressHydrationWarning
    >
      <head>
        <style nonce={nonce} dangerouslySetInnerHTML={{ __html: themeStyleTag(theme, locale, other) }} />
      </head>
      <body className="texture">{children}</body>
    </html>
  );
}
