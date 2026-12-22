"use client";

import Link from "next/link";
import { productsT } from "@/i18n/products";
import { useT } from "@/lib/locale";
import { KINDS, type Kind } from "@/lib/product-kinds";

/** Small drawings in the admin's own colours: a cut cake, a tray of pastries, a tied box. */
export function KindArt({ kind, size = 96 }: { kind: Kind; size?: number }) {
  const line = { stroke: "#6c1d3c", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 96 80" width={size} height={(size * 80) / 96} fill="none" aria-hidden="true" className="pf-art">
      {kind === "cake" ? (
        <>
          <ellipse cx="48" cy="69" rx="38" ry="5" fill="#f1dce4" />
          <path d="M18 38v24c0 4 13 7 30 7s30-3 30-7V38" fill="#f6d5df" {...line} />
          <path d="M18 50c6 4 17 5 30 5s24-1 30-5" fill="none" stroke="#c0466f" strokeWidth="4" />
          <path d="M18 38c0-5 13-9 30-9s30 4 30 9c0 4-1 8-4 8s-3-4-6-4-4 7-8 7-4-5-8-5-4 6-8 6-4-6-8-6-4 4-8 4-3-4-5-4-5-2-5-6z" fill="#fff" {...line} />
          <circle cx="36" cy="32" r="4.5" fill="#c0466f" {...line} />
          <circle cx="60" cy="32" r="4.5" fill="#c0466f" {...line} />
          <path d="M48 29V15" {...line} />
          <path d="M48 6c4 4 3 9 0 9s-4-5 0-9z" fill="#e8b23c" {...line} />
        </>
      ) : kind === "appetizer" ? (
        <>
          <ellipse cx="48" cy="69" rx="40" ry="5" fill="#f1dce4" />
          <path d="M8 54h80l-6 9c-1 2-3 3-5 3H19c-2 0-4-1-5-3z" fill="#fff" {...line} />
          <path d="M16 54l11-20 11 20z" fill="#eec27a" {...line} />
          <path d="M37 54l11-20 11 20z" fill="#e7b05c" {...line} />
          <path d="M58 54l11-20 11 20z" fill="#eec27a" {...line} />
          <path d="M27 34l10-17 11 17M48 34l11-17 10 17" fill="#f3cf92" {...line} />
          <path d="M23 47l2-4M44 47l2-4M65 47l2-4M35 28l2-4M57 28l2-4" {...line} />
        </>
      ) : (
        <>
          <ellipse cx="48" cy="71" rx="34" ry="4" fill="#f1dce4" />
          <path d="M20 40h56v28a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3z" fill="#f6d5df" {...line} />
          <path d="M15 28h66v12H15z" fill="#fff" {...line} />
          <path d="M42 28h12v43H42z" fill="#c0466f" {...line} />
          <path d="M48 28C38 28 28 23 31 15s15 1 17 13zM48 28c10 0 20-5 17-13s-15 1-17 13z" fill="#e98fae" {...line} />
        </>
      )}
    </svg>
  );
}

/** The first page of a new product: which of the three is it? */
export function KindPicker() {
  const t = useT(productsT);
  return (
    <section className="pf-pick">
      <h1>{t.addTitle}</h1>
      <p className="muted">{t.addIntro}</p>
      <ul>
        {KINDS.map((k) => (
          <li key={k}>
            <Link href={`/products/new?kind=${k}`} className="pf-kind">
              <KindArt kind={k} size={132} />
              <b>{t.kind[k]}</b>
              <span>{t.kindText[k]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/products/new?view=all" className="link small muted">
        {t.fullLink}
      </Link>
    </section>
  );
}

/** The same three, small, where products are looked at. */
export function AddButtons() {
  const t = useT(productsT);
  return (
    <ul className="pf-add" aria-label={t.quickAdd}>
      {KINDS.map((k) => (
        <li key={k}>
          <Link href={`/products/new?kind=${k}`}>
            <KindArt kind={k} size={44} />
            <span>{t.add[k]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
