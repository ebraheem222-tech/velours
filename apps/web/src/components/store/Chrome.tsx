"use client";

import { CardLink as Link } from "./CardLink";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import { APPETIZERS, LanguageLinks, type NavCategory } from "./Header";
import { Sheet } from "./Sheet";

/** Thin bar above the header: the store's announcement and the language links. */
export function UtilityBar({ text, link, demo }: { text: string; link: string; demo: boolean }) {
  const { m, href } = useStore();
  return (
    <div className="utility-bar">
      <div className="wrap flex min-h-9 items-center justify-between gap-4 text-xs">
        <p className="min-w-0 truncate">
          {demo ? <span className="me-3 opacity-80">{m.common.demoStore}</span> : null}
          {text ? (
            link ? (
              <Link href={link.startsWith("/") ? href(link) : link} className="link">
                {text}
              </Link>
            ) : (
              text
            )
          ) : null}
        </p>
        <LanguageLinks className="shrink-0 max-md:hidden" />
      </div>
    </div>
  );
}

export function MobileMenu({ categories }: { categories: NavCategory[] }) {
  const { m, text, href } = useStore();
  const ui = useUi();
  const me = useMe();
  const pathname = usePathname();
  const savoury = categories.find((c) => c.slug === APPETIZERS);
  // Close the menu after moving to another page.
  useEffect(() => ui.set({ menuOpen: false }), [pathname]);
  return (
    <Sheet open={ui.menuOpen} onClose={() => ui.set({ menuOpen: false })} side="start" label={m.common.menu} closeLabel={m.common.close}>
      <nav aria-label={m.nav.shop} className="flex h-full flex-col gap-8 overflow-y-auto p-6 pt-16">
        <ul className="grid gap-1">
          {[
            ...(savoury ? [[`/c/${savoury.slug}`, text(savoury.name)]] : []),
            ["/build", m.nav.custom],
            ["/weddings", m.nav.weddings],
            ["/gifts", m.nav.gifts],
            ["/flavours", m.nav.flavours],
            ["/shop", m.nav.allProducts],
          ].map(([p, label]) => (
            <li key={p}>
              <Link href={href(p!)} className="display block py-1.5 text-2xl">
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <div>
          <h2 className="small muted mb-2">{m.nav.cakes}</h2>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {categories.filter((c) => c !== savoury).map((c) => (
              <li key={c.slug}>
                <Link href={href(`/c/${c.slug}`)} className="text-md">
                  {text(c.name)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <ul className="grid gap-2 border-t border-line pt-6 text-md">
          <li>
            <Link href={href(me.data?.customer ? "/account" : "/account/login")}>{me.data?.customer ? m.account.title : m.account.signIn}</Link>
          </li>
          <li>
            <Link href={href("/wishlist")}>{m.common.wishlist}</Link>
          </li>
          <li>
            <Link href={href("/track")}>{m.nav.track}</Link>
          </li>
          <li>
            <Link href={href("/contact")}>{m.nav.contact}</Link>
          </li>
        </ul>
        <LanguageLinks className="mt-auto" />
      </nav>
    </Sheet>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone === "error" ? "toast-error" : ""}`}>
          <span>{t.text}</span>
          {t.action ? (
            <Link href={t.action.href} className="link font-medium" onClick={() => dismiss(t.id)}>
              {t.action.label}
            </Link>
          ) : null}
        </div>
      ))}
    </div>
  );
}
