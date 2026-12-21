import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { CartView } from "@/components/cart/CartView";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { EARLIEST, firstOpenDay } from "@/lib/availability";
import { apiGet } from "@/lib/server-api";
import type { Availability, Cart } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/cart", (await getMessages(locale)).cart.title, undefined, { index: false });
}

export default async function CartPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // The visitor's bag, read with their cookies, so the page arrives filled in (no loading flash).
  // If that fails the page still works: the browser loads the bag itself.
  const cart = await apiGet<Cart>("/api/v1/cart", { locale, session: true }).catch(() => undefined);
  const day = cart?.lines.length ? await apiGet<Availability>(`/api/v1${EARLIEST}`, { locale, session: true }).then(firstOpenDay, () => undefined) : undefined;
  return (
    <>
      <PageHead locale={locale} title={(await getMessages(locale)).cart.title} />
      <CartView initial={cart} initialDay={day} />
    </>
  );
}
