import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { RegisterForm } from "@/components/account/AuthForms";
import { PageHead } from "@/components/catalog/PageHead";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/account/register", (await getMessages(locale)).account.register, undefined, { index: false });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  return (
    <>
      <PageHead locale={locale} title={m.account.register} />
      <div className="wrap pb-20">
        <RegisterForm />
      </div>
    </>
  );
}
