import "../globals.css";
import { fontVariables } from "@/lib/fonts";

/** Development-only page used to draw product pictures from the 3D cakes (see scripts/render-assets.mjs). */
export const metadata = { robots: { index: false, follow: false } };

export default function RenderLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body style={{ margin: 0, background: "transparent" }}>{children}</body>
    </html>
  );
}
