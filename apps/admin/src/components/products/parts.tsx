"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { LOCALES, type Locale, type LocalizedText } from "@velours/shared";
import { Field } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { fmt, useJoin, useLocale, useT } from "@/lib/locale";
import { hasText } from "@/lib/product-form";

/** After the control that had the focus is gone: the one now in its place, or the last, or somewhere near. */
export function focusSoon(selector: string, at = 0, otherwise?: string) {
  requestAnimationFrame(() => {
    const all = document.querySelectorAll<HTMLElement>(selector);
    (all[Math.min(at, all.length - 1)] ?? (otherwise ? document.querySelector<HTMLElement>(otherwise) : null))?.focus();
  });
}

/** One question of the easy form. */
export function Card({ title, hint, optional, children }: { title: string; hint?: ReactNode; optional?: boolean; children: ReactNode }) {
  const t = useT(productsT);
  const id = useId();
  return (
    <section className="sheet sheet-pad pf-card" aria-labelledby={id}>
      <div>
        <h2 id={id} className="m-0">
          {title} {optional ? <span className="pf-optional">{t.optional}</span> : null}
        </h2>
        {hint ? <p className="hint m-0 mt-1">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A question most products can do without: closed until it is wanted, or already answered. */
export function Fold({ title, hint, open: start = false, bad = false, children }: { title: string; hint?: ReactNode; open?: boolean; /** Something in it needs attention: it opens. */ bad?: boolean; children: ReactNode }) {
  const t = useT(productsT);
  const id = useId();
  const [open, setOpen] = useState(start);
  useEffect(() => {
    if (bad) setOpen(true);
  }, [bad]);
  return (
    <section className="sheet pf-fold" data-open={open || undefined}>
      <h2 className="m-0">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          <span>
            {title} <span className="pf-optional">{t.optional}</span>
          </span>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h2>
      <div id={id} hidden={!open} className="pf-fold-body">
        {hint ? <p className="hint m-0">{hint}</p> : null}
        {children}
      </div>
    </section>
  );
}

export function Chips({ label, hideLabel, children }: { label: string; hideLabel?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className={hideLabel ? "sr-only" : "field-label m-0 mb-1.5"}>
        {label}
      </p>
      <div className="pf-chips">{children}</div>
    </div>
  );
}

export function Chip({ on, onClick, colour, children, disabled, label }: { on: boolean; onClick: () => void; colour?: string; children: ReactNode; disabled?: boolean; label?: string }) {
  return (
    <button type="button" className="pf-chip" aria-pressed={on} aria-label={label} disabled={disabled} onClick={onClick}>
      {colour ? <span className="pf-dot" style={{ background: colour }} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

const DIR: Record<Locale, "rtl" | "ltr"> = { ar: "rtl", he: "rtl", en: "ltr" };

/**
 * A text in the language the admin is used in, with the other two one tap away. A text that exists only
 * in another language opens them by itself, so that nothing looks empty that is not.
 */
export function OneText({
  label,
  value,
  onChange,
  placeholder,
  hint,
  error,
  maxLength,
  multiline,
  optional,
  autoFocus,
  hideLabel,
}: {
  label: string;
  value: LocalizedText | null | undefined;
  onChange: (v: LocalizedText) => void;
  placeholder?: string;
  hint?: ReactNode;
  error?: string;
  maxLength?: number;
  multiline?: boolean;
  optional?: boolean;
  autoFocus?: boolean;
  /** The card around it already asks the question. */
  hideLabel?: boolean;
}) {
  const t = useT(productsT);
  const join = useJoin();
  const locale = useLocale();
  const id = useId();
  const v = value ?? {};
  const others = LOCALES.filter((l) => l !== locale);
  const [open, setOpen] = useState(() => hasText(v) && !v[locale]?.trim());
  const empty = others.filter((l) => !v[l]?.trim());
  const input = (l: Locale, more: { id: string; placeholder?: string; label?: string }) => {
    const props = {
      id: more.id,
      dir: DIR[l],
      lang: l,
      maxLength,
      placeholder: more.placeholder,
      "aria-label": more.label,
      "aria-invalid": error && l === locale ? (true as const) : undefined,
      value: v[l] ?? "",
      onChange: (e: { target: { value: string } }) => onChange({ ...v, [l]: e.target.value }),
    };
    return multiline ? <textarea className="textarea" rows={3} {...props} /> : <input className="input" autoFocus={autoFocus && l === locale} autoComplete="off" {...props} />;
  };
  return (
    <Field
      htmlFor={id}
      label={
        <span className={hideLabel ? "sr-only" : undefined}>
          {label} {optional ? <span className="pf-optional">{t.optional}</span> : null}
        </span>
      }
      hint={hint}
      error={error}
    >
      {input(locale, { id, placeholder })}
      {open ? (
        others.map((l) => (
          <div key={l} className="pf-lang">
            <span aria-hidden="true">{t.langs[l]}</span>
            {input(l, { id: `${id}-${l}`, label: `${label}, ${t.langs[l]}` })}
          </div>
        ))
      ) : (
        <button
          type="button"
          className="link pf-translate"
          onClick={() => {
            setOpen(true);
            requestAnimationFrame(() => document.getElementById(`${id}-${empty[0] ?? others[0]}`)?.focus());
          }}
        >
          {empty.length ? fmt(t.translate, { langs: join(...empty.map((l) => t.langs[l])) }) : t.translated}
        </button>
      )}
    </Field>
  );
}

/** A number with a minus and a plus: easier than typing on a phone. */
export function Stepper({ value, onChange, min = 1, max = 50, less, more }: { value: number; onChange: (n: number) => void; min?: number; max?: number; less: string; more: string }) {
  return (
    <span className="pf-stepper">
      <button type="button" aria-label={less} onClick={() => onChange(value - 1)} disabled={value < min}>
        −
      </button>
      <span className="num" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label={more} onClick={() => onChange(value + 1)} disabled={value >= max}>
        +
      </button>
    </span>
  );
}
