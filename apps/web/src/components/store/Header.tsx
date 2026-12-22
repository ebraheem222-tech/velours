"use client";

import { CardLink as Link } from "./CardLink";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LOCALE_NAMES, LOCALES, type LocalizedText } from "@velours/shared";
import { hop } from "@/lib/basket";
import { useCart, useMe, useWishlist } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import { ThemeSwitch } from "./ThemeSwitch";
import { IconBasket, IconChevron, IconHeart, IconMenu, IconSearch, IconUser } from "../Icons";

export interface NavCategory {
  slug: string;
  name: LocalizedText;
}

/** The same page in another language. */
export function useLocaleHref() {
  const pathname = usePathname();
  return (target: string) => {
    const parts = pathname.split("/");
    parts[1] = target;
    return parts.join("/") || `/${target}`;
  };
}

export function LanguageLinks({ className }: { className?: string }) {
  const { locale, m } = useStore();
  const to = useLocaleHref();
  return (
    <nav aria-label={m.common.language} className={className}>
      <ul className="flex items-center gap-1">
        {LOCALES.map((l) => (
          <li key={l}>
            <a
              href={to(l)}
              hrefLang={l}
              lang={l}
              aria-current={l === locale ? "true" : undefined}
              className={`lang-link rounded-full px-2 py-1 text-sm ${l === locale ? "font-semibold" : "opacity-85 hover:opacity-100"}`}
            >
              {LOCALE_NAMES[l]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Appetizers are no cakes: once the bakery has a category for them, it gets a place of its own in the menus. */
export const APPETIZERS = "appetizers";

function CakesMenu({ categories, savoury }: { categories: NavCategory[]; savoury?: NavCategory }) {
  const { m, text, href } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <li ref={ref} className="relative">
      <button type="button" className="nav-link inline-flex items-center gap-1" aria-expanded={open} aria-controls="cakes-menu" onClick={() => setOpen((v) => !v)}>
        {m.nav.cakes}
        <IconChevron size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="cakes-menu" hidden={!open} className="mega">
        <ul className="grid grid-cols-2 gap-x-10 gap-y-1 sm:grid-cols-3">
          {categories.map((c) => (
            <li key={c.slug} className={c === savoury ? "nav-narrow" : undefined}>
              <Link href={href(`/c/${c.slug}`)} className="mega-link">
                {text(c.name)}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex gap-6 border-t border-line pt-4 text-sm">
          <Link href={href("/shop")} className="link">
            {m.nav.allProducts}
          </Link>
          <Link href={href("/flavours")} className="link">
            {m.nav.flavours}
          </Link>
        </div>
      </div>
    </li>
  );
}

export function Header({ categories, storeName }: { categories: NavCategory[]; storeName: string }) {
  const { m, text, href, locale } = useStore();
  const ui = useUi();
  const pathname = usePathname();
  const cart = useCart();
  const wish = useWishlist();
  const me = useMe();
  const isHome = pathname === `/${locale}`;
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const count = cart.data?.count ?? 0;
  // The basket up here hops when something was put in, once the panel that covered it is closed.
  const basket = useRef<HTMLButtonElement>(null);
  const seen = useRef<number | null>(null);
  const covered = ui.cartOpen || ui.quickView !== null;
  useEffect(() => {
    if (covered || !cart.data) return;
    if (seen.current !== null && count > seen.current && basket.current) hop(basket.current);
    seen.current = count;
  }, [covered, count, cart.data]);
  const saved = wish.data?.length ?? 0;

  const savoury = categories.find((c) => c.slug === APPETIZERS);
  const nav = (
    <ul className="nav flex items-center gap-4 lg:gap-7">
      {/* On a tablet the row has no room for one more: there it is in the menu of the cakes. */}
      <CakesMenu categories={categories} savoury={savoury} />
      {savoury ? (
        <li className="nav-wide">
          <Link href={href(`/c/${savoury.slug}`)} className="nav-link" aria-current={pathname === href(`/c/${savoury.slug}`) ? "page" : undefined}>
            {text(savoury.name)}
          </Link>
        </li>
      ) : null}
      <li>
        <Link href={href("/build")} className="nav-link" aria-current={pathname.startsWith(href("/build")) ? "page" : undefined}>
          {m.nav.custom}
        </Link>
      </li>
      <li>
        <Link href={href("/weddings")} className="nav-link" aria-current={pathname.startsWith(href("/weddings")) ? "page" : undefined}>
          {m.nav.weddings}
        </Link>
      </li>
      <li>
        <Link href={href("/gifts")} className="nav-link" aria-current={pathname.startsWith(href("/gifts")) ? "page" : undefined}>
          {m.nav.gifts}
        </Link>
      </li>
      <li>
        <Link href={href("/flavours")} className="nav-link" aria-current={pathname.startsWith(href("/flavours")) ? "page" : undefined}>
          {m.nav.flavours}
        </Link>
      </li>
    </ul>
  );

  const actions = (
    <div className="flex items-center gap-0.5">
      <ThemeSwitch />
      <button type="button" className="icon-btn" aria-label={m.common.search} onClick={() => ui.set({ searchOpen: true })}>
        <IconSearch />
      </button>
      <Link href={href(me.data?.customer ? "/account" : "/account/login")} className="icon-btn max-md:!hidden" aria-label={m.common.account}>
        <IconUser />
      </Link>
      <Link href={href("/wishlist")} className="icon-btn max-md:!hidden" aria-label={`${m.common.wishlist}${saved ? ` (${saved})` : ""}`}>
        <IconHeart />
        {saved > 0 ? <span className="badge">{saved}</span> : null}
      </Link>
      <button ref={basket} type="button" className="icon-btn" aria-label={`${m.common.bag} (${count})`} onClick={() => ui.set({ cartOpen: true })}>
        <IconBasket filled={count > 0} />
        {count > 0 ? (
          <span key={count} className="badge badge-pop">
            {count}
          </span>
        ) : null}
      </button>
    </div>
  );

  return (
    <header className="site-header" data-overlay={isHome && !scrolled ? "true" : "false"} data-scrolled={scrolled ? "true" : "false"}>
      <div className="wrap header-row">
        <div className="header-start flex items-center gap-1">
          <button type="button" className="icon-btn md:!hidden" aria-label={m.common.menu} onClick={() => ui.set({ menuOpen: true })}>
            <IconMenu />
          </button>
        </div>
        <Link href={href("/")} className="wordmark display" aria-label={storeName}>
          {storeName}
        </Link>
        <nav aria-label={m.nav.shop} className="header-nav max-md:hidden">
          {nav}
        </nav>
        <div className="header-end">{actions}</div>
      </div>
    </header>
  );
}
