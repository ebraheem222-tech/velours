import "@/styles/store.css";
import "@/styles/pages.css";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { QuickView } from "@/components/product/QuickView";
import { MobileMenu, Toasts, UtilityBar } from "@/components/store/Chrome";
import { Footer } from "@/components/store/Footer";
import { Header } from "@/components/store/Header";
import { SearchOverlay } from "@/components/store/SearchOverlay";
import { messages } from "@/lib/messages";
import { getBootstrap, getTheme, isPreview } from "@/lib/server-api";
import { StoreProvider } from "@/lib/store-context";

export default async function StoreLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [boot, preview] = await Promise.all([getBootstrap(locale), isPreview()]);
  const m = messages(locale);
  const theme = await getTheme(locale);
  const storeName = pickText(boot.site.storeName, locale);
  const nav = boot.categories.map((c) => ({ slug: c.slug, name: c.name }));
  const a = boot.banners.announcement;
  return (
    <StoreProvider value={{ locale, m, currency: "ILS", demoMode: boot.store.demoMode, storeName, themeKey: theme.key, timezone: boot.store.timezone, taxLabel: boot.tax.enabled ? pickText(boot.tax.label, locale) : "" }}>
      <a href="#main" className="skip-link">
        {m.common.skip}
      </a>
      {preview ? (
        <div className="preview-bar">
          <span>{m.common.preview}</span>
          <a href="?preview=0" className="link">
            {m.common.leavePreview}
          </a>
        </div>
      ) : null}
      <UtilityBar text={a.enabled ? pickText(a.text, locale) : ""} link={a.enabled ? a.href : ""} demo={boot.store.demoMode} />
      <Header categories={nav} storeName={storeName} />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <Footer boot={boot} locale={locale} m={m} />
      <CartDrawer />
      <SearchOverlay popular={nav.slice(0, 6)} />
      <QuickView />
      <MobileMenu categories={nav} />
      <Toasts />
    </StoreProvider>
  );
}
