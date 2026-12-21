import Link from "next/link";
import type { ReactNode } from "react";
import type { Locale } from "@velours/shared";
import type { Media } from "@/lib/types";
import { Picture } from "../Picture";

/** The top of a catalogue or content page: title, a short introduction and, when there is one, a picture. */
export function PageHead({
  locale,
  title,
  intro,
  picture,
  pictureAlt = "",
  crumbs,
  children,
  className,
}: {
  locale: Locale;
  title: string;
  intro?: string | null;
  picture?: Media | null;
  pictureAlt?: string;
  crumbs?: { href: string; label: string }[];
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`page-head wrap ${picture ? "has-picture" : ""} ${className ?? ""}`}>
      <div className="page-head-text">
        {crumbs?.length ? (
          <nav aria-label="Breadcrumb" className="crumbs small muted">
            <ol>
              {crumbs.map((c) => (
                <li key={c.href}>
                  <Link href={c.href}>{c.label}</Link>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <h1 className="display t-1">{title}</h1>
        {intro ? <p className="lede muted mt-4 max-w-[52ch]">{intro}</p> : null}
        {children}
      </div>
      {picture ? (
        <div className="page-head-picture" aria-hidden={pictureAlt ? undefined : true}>
          <Picture media={picture} locale={locale} alt={pictureAlt} sizes="(min-width: 1024px) 30vw, 60vw" fit="contain" priority />
        </div>
      ) : null}
    </header>
  );
}

/** Every category with its picture in one row, so shoppers can move sideways through the shop. */
export function CategoryStrip({ categories, current, allHref, allLabel, locale }: { categories: { slug: string; label: string; href: string; image?: Media | null }[]; current?: string; allHref: string; allLabel: string; locale: Locale }) {
  const pictures = categories.some((c) => c.image);
  return (
    <nav className="category-strip wrap" aria-label={allLabel} data-pictures={pictures ? "true" : undefined}>
      <ul className="scrollbar-none">
        <li>
          <Link href={allHref} aria-current={!current ? "page" : undefined}>
            {pictures ? (
              <span className="category-round category-all" aria-hidden="true">
                {categories
                  .filter((c) => c.image)
                  .slice(0, 3)
                  .map((c) => (
                    <Picture key={c.slug} media={c.image!} locale={locale} alt="" sizes="48px" fit="contain" />
                  ))}
              </span>
            ) : null}
            {allLabel}
          </Link>
        </li>
        {categories.map((c) => (
          <li key={c.slug}>
            <Link href={c.href} aria-current={current === c.slug ? "page" : undefined}>
              {pictures ? (
                <span className="category-round" aria-hidden="true">
                  {c.image ? <Picture media={c.image} locale={locale} alt="" sizes="112px" fit="contain" /> : null}
                </span>
              ) : null}
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
