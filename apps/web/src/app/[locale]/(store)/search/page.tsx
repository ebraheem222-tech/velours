import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { Listing } from "@/components/catalog/Listing";
import { PageHead } from "@/components/catalog/PageHead";
import { fmt } from "@/lib/fmt";
import { readListing } from "@/lib/listing";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { getTheme } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/search", (await getMessages(locale)).search.title, undefined, { index: false });
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [theme, sp] = await Promise.all([getTheme(locale), searchParams]);
  const state = readListing(sp);
  return (
    <>
      <PageHead locale={locale} title={state.q ? fmt(m.search.resultsFor, { q: state.q }) : m.search.title}>
        <form role="search" action={`/${locale}/search`} className="search-form mt-8">
          <label className="sr-only" htmlFor="search-page-q">
            {m.search.title}
          </label>
          <input id="search-page-q" name="q" type="search" defaultValue={state.q} placeholder={m.search.placeholder} className="input" autoComplete="off" maxLength={80} />
          <button className="btn btn-primary" type="submit">
            {m.common.search}
          </button>
        </form>
      </PageHead>
      <Listing locale={locale} m={m} theme={theme} state={state} path="/search" base={{}} />
    </>
  );
}
