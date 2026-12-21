import { notFound } from "next/navigation";
import { THEME_KEYS, type ThemeKey } from "@velours/shared";
import { RenderView } from "./RenderView";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };

/** Only available in development, or when VELOURS_RENDER=1 is set while rendering pictures. */
export default async function RenderPage({ params, searchParams }: Props) {
  if (process.env.NODE_ENV === "production" && process.env.VELOURS_RENDER !== "1") notFound();
  const { slug } = await params;
  const q = await searchParams;
  const theme = (THEME_KEYS as readonly string[]).includes(q.theme ?? "") ? (q.theme as ThemeKey) : "studio";
  return (
    <RenderView
      slug={slug}
      theme={theme}
      view={q.view === "whole" ? "whole" : q.view === "hero" ? "hero" : "section"}
      width={Math.min(2400, Number(q.w) || 1200)}
      height={Math.min(2400, Number(q.h) || 1200)}
      azimuth={q.az ? Number(q.az) : undefined}
      elevation={q.el ? Number(q.el) : undefined}
      wide={q.wide ? Number(q.wide) : undefined}
      front={q.front ? Number(q.front) : undefined}
      zoom={q.zoom ? Number(q.zoom) : undefined}
      samples={Math.max(0, Math.min(8192, Number(q.trace) || 0))}
      background={q.bg && /^[0-9a-fA-F]{6}$/.test(q.bg) ? `#${q.bg}` : q.bg === "theme" ? "theme" : undefined}
    />
  );
}
