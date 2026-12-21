import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { ResetForm } from "@/components/account/AuthForms";
import { PageHead } from "@/components/catalog/PageHead";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/account/reset", (await getMessages(locale)).account.resetTitle, undefined, { index: false });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  return (
    <>
      <PageHead locale={locale} title={m.account.resetTitle} />
      <div className="wrap pb-20">
        <ResetForm />
      </div>
    </>
  );
}
