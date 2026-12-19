import { pickText, type Locale } from "@velours/shared";
import type { Media } from "@/lib/types";

/**
 * A responsive picture from the API's AVIF and WebP versions. The browser picks the smallest file
 * that fits `sizes`; the blurred preview shows while it loads.
 */
export function Picture({
  media,
  locale,
  sizes = "(min-width: 1024px) 33vw, 90vw",
  priority = false,
  alt,
  className,
  fit,
}: {
  media: Media;
  locale: Locale;
  sizes?: string;
  priority?: boolean;
  alt?: string;
  className?: string;
  fit?: "cover" | "contain";
}) {
  const text = alt ?? pickText(media.alt, locale);
  const objectFit = fit ?? (media.transparent ? "contain" : "cover");
  return (
    <picture className={className}>
      {media.sources.map((s) => (
        <source key={s.type} type={s.type} srcSet={s.srcSet} sizes={sizes} />
      ))}
      <img
        src={media.url}
        alt={text}
        width={media.width ?? undefined}
        height={media.height ?? undefined}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        style={{
          objectFit,
          backgroundImage: media.blur && !media.transparent ? `url(${media.blur})` : undefined,
          backgroundSize: "cover",
          width: "100%",
          height: "100%",
        }}
      />
    </picture>
  );
}
