"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LOCALES, type Locale, type LocalizedText } from "@velours/shared";
import { common } from "@/i18n/common";
import { ApiError } from "@/lib/api";
import { fromMinor, toMinor } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";

// ——— Toasts ———

type Toast = { id: number; text: string; bad?: boolean };
let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
export function toast(text: string, bad = false) {
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, text, bad }];
  toastListeners.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    toastListeners.forEach((l) => l());
  }, bad ? 6000 : 3000);
}
export function Toasts() {
  const list = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts,
    () => toasts,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast${t.bad ? " toast-bad" : ""}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** A readable message for any failed call. */
export function useErrorText() {
  const c = useT(common);
  return (e: unknown): string => {
    if (!(e instanceof ApiError)) return c.errors.network;
    if (e.code === "wrong_password") return c.errors.wrongPassword;
    // The server words its refusals in English: known ones are said in the admin's language.
    if (e.code === "csrf") return c.errors.otherSite;
    if (e.code === "confirm_password") return c.errors.confirmPassword;
    if (e.code === "two_step_required" || e.code === "admin_ip" || e.code === "blocked") return c.errors.upload[e.code] ?? c.errors.forbidden;
    if (e.status === 403) return c.errors.forbidden;
    if (e.status === 404) return c.errors.notFound;
    if (e.status === 429) return c.errors.rateLimited;
    if (e.code === "validation" || e.code === "invalid_input") return c.errors.invalid;
    if (c.errors.upload[e.code]) return c.errors.upload[e.code]!;
    return e.message || c.errors.generic;
  };
}

/** Field errors from a 400 response, by dotted path ("variants.0.priceMinor"). Raw server wording. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !Array.isArray(e.details)) return {};
  const out: Record<string, string> = {};
  for (const d of e.details) out[d.path] ??= d.message;
  return out;
}

/** The same, in the admin's language: the server writes English, so other languages get a wording per kind of problem. */
export function useFieldErrors() {
  const c = useT(common);
  const locale = useLocale();
  return (e: unknown): Record<string, string> => {
    if (!(e instanceof ApiError) || !Array.isArray(e.details)) return {};
    const out: Record<string, string> = {};
    for (const d of e.details) {
      if (out[d.path]) continue;
      // Messages the API wrote itself ("custom") read well in English; the validator's built-in ones do not.
      if (locale === "en" && d.code === "custom") out[d.path] = d.message;
      else if (d.code === "too_small" && /array/.test(d.message)) out[d.path] = c.errors.fieldPick;
      else out[d.path] = d.code === "too_small" || d.code === "invalid_type" ? c.errors.fieldMissing : d.code === "too_big" ? c.errors.fieldTooLong : d.code === "invalid_format" ? c.errors.fieldFormat : c.errors.fieldCheck;
    }
    return out;
  };
}

// ——— Staff context ———

export interface Staff {
  id: string;
  email: string;
  name: string;
  locale: string;
  role: { key: string; name: string };
  permissions: string[];
  totpEnabled: boolean;
}
const StaffCtx = createContext<Staff | null>(null);
export const StaffProvider = StaffCtx.Provider;
export function useStaff(): Staff {
  return useContext(StaffCtx)!;
}
export function useCan() {
  const s = useContext(StaffCtx);
  return (p: string) => Boolean(s?.permissions.includes(p));
}

// ——— Layout pieces ———

export function PageHead({ title, intro, actions }: { title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {intro ? <p>{intro}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Loading({ h = 160 }: { h?: number }) {
  return <div className="skeleton" style={{ height: h }} aria-label="…" />;
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const text = useErrorText();
  const c = useT(common);
  return (
    <div className="notice notice-bad flex flex-wrap items-center justify-between gap-3" role="alert">
      <span>{text(error)}</span>
      {retry ? (
        <button type="button" className="btn btn-small" onClick={retry}>
          {c.actions.retry}
        </button>
      ) : null}
    </div>
  );
}

export function Empty({ children }: { children?: ReactNode }) {
  const c = useT(common);
  return <p className="muted py-8 text-center">{children ?? c.words.empty}</p>;
}

export function Tag({ tone, children }: { tone?: "ok" | "warn" | "bad" | "info" | "ink"; children: ReactNode }) {
  return <span className={`tag${tone ? ` tag-${tone}` : ""}`}>{children}</span>;
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const c = useT(common);
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-3">
      <button type="button" className="btn btn-small" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {c.actions.previous}
      </button>
      <span className="small muted num">{fmt(c.words.page, { n: page, total: pages })}</span>
      <button type="button" className="btn btn-small" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {c.actions.next}
      </button>
    </div>
  );
}

// ——— Fields ———

export function Field({ label, hint, error, children, className, htmlFor }: { label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={`field ${className ?? ""}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="err">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  type = "text",
  dir,
  className,
  placeholder,
  maxLength,
  multiline,
  rows,
  required,
  autoComplete,
}: {
  label: ReactNode;
  value: string | null | undefined;
  onChange: (v: string) => void;
  hint?: ReactNode;
  error?: string;
  type?: string;
  dir?: "ltr" | "rtl" | "auto";
  className?: string;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
  rows?: number;
  required?: boolean;
  autoComplete?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={id}>
      {multiline ? (
        <textarea id={id} className="textarea" dir={dir} rows={rows ?? 4} value={value ?? ""} maxLength={maxLength} placeholder={placeholder} aria-invalid={error ? true : undefined} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          id={id}
          className="input"
          type={type}
          dir={dir}
          value={value ?? ""}
          maxLength={maxLength}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

export function NumberField({ label, value, onChange, hint, error, min, max, step, className, nullable }: { label: ReactNode; value: number | null | undefined; onChange: (v: number | null) => void; hint?: ReactNode; error?: string; min?: number; max?: number; step?: number; className?: string; nullable?: boolean }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={id}>
      <input
        id={id}
        className="input num"
        type="number"
        inputMode="decimal"
        dir="ltr"
        min={min}
        max={max}
        step={step ?? 1}
        value={value ?? ""}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          const t = e.target.value;
          if (t === "") return onChange(nullable ? null : 0);
          const n = Number(t);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </Field>
  );
}

/** Shekels on screen, agorot in the data. */
export function MoneyField({ label, value, onChange, hint, error, className, nullable }: { label: ReactNode; value: number | null | undefined; onChange: (minor: number | null) => void; hint?: ReactNode; error?: string; className?: string; nullable?: boolean }) {
  const id = useId();
  const [text, setText] = useState(fromMinor(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(fromMinor(value));
    }
  }, [value]);
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={id}>
      <div className="relative">
        <span className="muted pointer-events-none absolute inset-y-0 start-3 grid place-items-center text-sm">₪</span>
        <input
          id={id}
          className="input num ps-7"
          inputMode="decimal"
          dir="ltr"
          value={text}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setText(e.target.value);
            const m = toMinor(e.target.value);
            last.current = m ?? (nullable ? null : 0);
            onChange(last.current);
          }}
        />
      </div>
    </Field>
  );
}

export function Check({ label, checked, onChange, hint, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint ? <span className="hint block">{hint}</span> : null}
      </span>
    </label>
  );
}

export function SelectField<T extends string>({ label, value, onChange, options, hint, error, className }: { label: ReactNode; value: T | "" | null | undefined; onChange: (v: T) => void; options: { value: T | ""; label: string }[]; hint?: ReactNode; error?: string; className?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={id}>
      <select id={id} className="select" value={value ?? ""} onChange={(e) => onChange(e.target.value as T)} aria-invalid={error ? true : undefined}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

const LANG_DIR: Record<Locale, "rtl" | "ltr"> = { ar: "rtl", he: "rtl", en: "ltr" };

/** One text in the three store languages. Arabic first: it is the store's main language. */
export function LocalizedField({
  label,
  value,
  onChange,
  multiline,
  rows,
  hint,
  error,
  maxLength,
  required,
}: {
  label: ReactNode;
  value: LocalizedText | null | undefined;
  onChange: (v: LocalizedText) => void;
  multiline?: boolean;
  rows?: number;
  hint?: ReactNode;
  error?: string;
  maxLength?: number;
  required?: boolean;
}) {
  const c = useT(common);
  const id = useId();
  const v = value ?? {};
  const langName: Record<Locale, string> = { ar: c.words.arabic, he: c.words.hebrew, en: c.words.english };
  const missing = required ? LOCALES.filter((l) => !v[l]?.trim()) : [];
  return (
    <fieldset className="field m-0 border-0 p-0">
      <legend className="field-label mb-1">{label}</legend>
      <div className="lang-tabs">
        {LOCALES.map((l) => (
          <div key={l} className="lang-row">
            <label htmlFor={`${id}-${l}`} className="lang-code" title={langName[l]}>
              {l}
            </label>
            {multiline ? (
              <textarea id={`${id}-${l}`} className="textarea" dir={LANG_DIR[l]} lang={l} rows={rows ?? 3} maxLength={maxLength} value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />
            ) : (
              <input id={`${id}-${l}`} className="input" dir={LANG_DIR[l]} lang={l} maxLength={maxLength} value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />
            )}
          </div>
        ))}
      </div>
      {error ? <p className="err">{error}</p> : missing.length && missing.length < 3 ? <p className="hint">{missing.map((l) => fmt(c.words.missingTranslation, { lang: langName[l] })).join(", ")}</p> : hint ? <p className="hint">{hint}</p> : null}
    </fieldset>
  );
}

// ——— Panels ———

export function Drawer({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const c = useT(common);
  const ref = useRef<HTMLDivElement>(null);
  // Runs once per opening: the parent passes a new onClose on every render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>(".drawer-body input, .drawer-body select, .drawer-body textarea")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, []);
  return (
    <>
      <div className="drawer-back" onClick={onClose} />
      <div className={`drawer${wide ? " drawer-wide" : ""}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} ref={ref}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>
            {c.actions.close}
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer ? <footer>{footer}</footer> : null}
      </div>
    </>
  );
}

/** Asks before a destructive action. */
export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (v: boolean) => void } | null>(null);
  const c = useT(common);
  const ask = (text: string) => new Promise<boolean>((resolve) => setState({ text, resolve }));
  const node = state ? (
    <div className="modal" role="alertdialog" aria-modal="true">
      <div>
        <h2>{c.words.areYouSure}</h2>
        <p className="muted">{state.text}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="btn"
            autoFocus
            onClick={() => {
              state.resolve(false);
              setState(null);
            }}
          >
            {c.actions.cancel}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              state.resolve(true);
              setState(null);
            }}
          >
            {c.actions.confirm}
          </button>
        </div>
      </div>
    </div>
  ) : null;
  return { ask, node };
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function SaveButton({ busy, children, disabled, form }: { busy?: boolean; children?: ReactNode; disabled?: boolean; form?: string }) {
  const c = useT(common);
  return (
    <button type="submit" form={form} className="btn btn-primary" disabled={busy || disabled}>
      {busy ? <Spinner /> : null}
      {busy ? c.actions.saving : (children ?? c.actions.save)}
    </button>
  );
}
