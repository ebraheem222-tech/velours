import "@/styles/builder.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, type BuilderCatalog } from "@velours/shared";
import { CakeBuilder } from "@/components/builder/CakeBuilder";
import { PageHead } from "@/components/catalog/PageHead";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiGet, getTheme } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const m = await getMessages(locale);
  return pageMeta(locale, "/build", m.builder.title, m.builder.intro);
}

export default async function BuildPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [data, theme] = await Promise.all([
    apiGet<BuilderCatalog & { product: { id: string; slug: string } | null }>("/api/v1/builder", { locale, revalidate: 30 }),
    getTheme(locale),
  ]);
  if (!data.product) notFound();
  const { product, ...catalog } = data;
  return (
    <>
      <PageHead locale={locale} title={m.builder.title} intro={m.builder.intro} />
      <CakeBuilder catalog={catalog} productId={product.id} look={theme.scene} />
    </>
  );
}
