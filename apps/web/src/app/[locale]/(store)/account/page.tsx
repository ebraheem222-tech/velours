import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isLocale } from "@velours/shared";
import { AccountView } from "@/components/account/AccountView";
import { PageHead } from "@/components/catalog/PageHead";
import { messages } from "@/lib/messages";
import { pageMeta } from "@/lib/seo";
import { apiGet } from "@/lib/server-api";
import type { Me } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/account", messages(locale).account.title, undefined, { index: false });
}

export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const me = await apiGet<Me>("/api/v1/auth/me", { locale, session: true });
  if (!me.customer) redirect(`/${locale}/account/login?next=${encodeURIComponent(`/${locale}/account`)}`);
  return (
    <>
      <PageHead locale={locale} title={messages(locale).account.title} />
      <AccountView />
    </>
  );
}
