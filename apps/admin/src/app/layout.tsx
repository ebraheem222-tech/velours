import "./globals.css";
import "./products.css";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { isLocale, type Locale } from "@velours/shared";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = { title: { default: "Velours admin", template: "%s · Velours admin" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#241c18" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get("vl_admin_lang")?.value ?? "";
  const locale: Locale = isLocale(saved) ? saved : "ar";
  return (
    <html lang={locale} dir={locale === "en" ? "ltr" : "rtl"}>
      <body>
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
