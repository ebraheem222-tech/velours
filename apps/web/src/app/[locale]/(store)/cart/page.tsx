import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { CartView } from "@/components/cart/CartView";
import { messages } from "@/lib/messages";
import { pageMeta } from "@/lib/seo";
import { apiGet } from "@/lib/server-api";
import type { Cart } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/cart", messages(locale).cart.title, undefined, { index: false });
}

export default async function CartPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // The visitor's bag, read with their cookies, so the page arrives filled in (no loading flash).
  // If that fails the page still works: the browser loads the bag itself.
  const cart = await apiGet<Cart>("/api/v1/cart", { locale, session: true }).catch(() => undefined);
  return (
    <>
      <PageHead locale={locale} title={messages(locale).cart.title} />
      <CartView initial={cart} />
    </>
  );
}
