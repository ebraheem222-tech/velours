import type { StaticImageData } from "next/image";

/**
 * The address of an imported AVIF. next.config.ts sends AVIF files as they are, so the import is their
 * address; the type Next declares for pictures (with a size) describes the other formats.
 */
export const avifUrl = (file: StaticImageData | string): string => (typeof file === "string" ? file : file.src);

/** One of the store's own pictures in both forms: AVIF (npm run assets:avif) and the WebP it was made from. */
export interface ArtImage {
  avif: StaticImageData | string;
  webp: StaticImageData;
}

/**
 * The store's own picture: the AVIF where the browser reads it (a third of the size, and looking the
 * same), the WebP elsewhere. The wrapper takes no room of its own (`.art` is display: contents), so
 * the stylesheet places the picture as if it were the bare image.
 */
export function Art({
  art,
  className,
  priority = false,
  data,
}: {
  art: ArtImage;
  className?: string;
  /** The first picture the page shows: fetched at once, in the page's first bytes. */
  priority?: boolean;
  /** `data-on` for the image, which the stylesheet uses. */
  data?: { on?: boolean };
}) {
  return (
    <picture className="art">
      {priority ? <link rel="preload" as="image" type="image/avif" href={avifUrl(art.avif)} fetchPriority="high" /> : null}
      <source type="image/avif" srcSet={avifUrl(art.avif)} />
      <img
        src={art.webp.src}
        width={art.webp.width}
        height={art.webp.height}
        alt=""
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className={className}
        data-on={data?.on ? "true" : undefined}
      />
    </picture>
  );
}
