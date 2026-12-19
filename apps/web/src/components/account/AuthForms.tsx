"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { emailSchema, nameSchema, passwordSchema, phoneSchema } from "@velours/shared";
import { api, ApiError } from "@/lib/client-api";
import { errorText } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";
import type { Me } from "@/lib/types";

/** Only addresses on this site are followed after signing in. */
function safeNext(next: string | null, fallback: string): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string | null; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && hint !== error ? <p className="small muted">{hint}</p> : null}
      {error ? (
        <p className="field-error" id={`${id}-err`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function useSubmit() {
  const { m } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(m, e instanceof ApiError ? e.code : undefined));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function LoginForm() {
  const { m, href, locale } = useStore();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const qc = useQueryClient();
  const { busy, error, run } = useSubmit();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const me = await api<Me>("/auth/login", { method: "POST", body: { email, password }, locale });
      qc.setQueryData(["me"], me);
      await qc.invalidateQueries({ queryKey: ["cart"] });
      router.push(safeNext(next, href("/account")));
      router.refresh();
    });
  };
  return (
    <form onSubmit={submit} className="auth-form">
      <Field id="li-email" label={m.account.email}>
        <input id="li-email" className="input" type="email" autoComplete="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field id="li-pass" label={m.account.password}>
        <input id="li-pass" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Link href={href("/account/forgot")} className="link small w-fit">
        {m.account.forgot}
      </Link>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? <span className="spinner" /> : null}
        {m.account.signIn}
      </button>
      <Link href={`${href("/account/register")}${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link small w-fit">
        {m.account.noAccount}
      </Link>
    </form>
  );
}

export function RegisterForm() {
  const { m, href, locale } = useStore();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const qc = useQueryClient();
  const { busy, error, run } = useSubmit();
  const [v, setV] = useState({ name: "", email: "", phone: "", password: "", marketingOptIn: false });
  const [shown, setShown] = useState(false);
  const fieldErrors = {
    name: nameSchema.safeParse(v.name).success ? null : m.forms.required,
    email: emailSchema.safeParse(v.email).success ? null : m.forms.invalidEmail,
    phone: !v.phone || phoneSchema.safeParse(v.phone).success ? null : m.forms.invalidPhone,
    password: passwordSchema.safeParse(v.password).success ? null : m.account.passwordRule,
  };
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setShown(true);
    if (Object.values(fieldErrors).some(Boolean)) return;
    void run(async () => {
      const me = await api<Me>("/auth/register", { method: "POST", body: { ...v, locale }, locale });
      qc.setQueryData(["me"], me);
      await qc.invalidateQueries({ queryKey: ["cart"] });
      router.push(safeNext(next, href("/account")));
      router.refresh();
    });
  };
  const err = (k: keyof typeof fieldErrors) => (shown ? fieldErrors[k] : null);
  return (
    <form onSubmit={submit} className="auth-form" noValidate>
      <Field id="rg-name" label={m.account.name} error={err("name")}>
        <input id="rg-name" className="input" autoComplete="name" value={v.name} onChange={set("name")} aria-invalid={err("name") ? true : undefined} />
      </Field>
      <Field id="rg-email" label={m.account.email} error={err("email")}>
        <input id="rg-email" className="input" type="email" autoComplete="email" dir="ltr" value={v.email} onChange={set("email")} aria-invalid={err("email") ? true : undefined} />
      </Field>
      <Field id="rg-phone" label={`${m.account.phone} (${m.common.optional})`} error={err("phone")}>
        <input id="rg-phone" className="input" type="tel" autoComplete="tel" dir="ltr" value={v.phone} onChange={set("phone")} aria-invalid={err("phone") ? true : undefined} />
      </Field>
      <Field id="rg-pass" label={m.account.password} hint={m.account.passwordRule} error={shown && fieldErrors.password && v.password ? m.account.passwordRule : err("password") && !v.password ? m.forms.required : null}>
        <input id="rg-pass" className="input" type="password" autoComplete="new-password" value={v.password} onChange={set("password")} aria-invalid={err("password") ? true : undefined} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={v.marketingOptIn} onChange={set("marketingOptIn")} />
        <span>{m.account.marketingOn}</span>
      </label>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? <span className="spinner" /> : null}
        {m.account.register}
      </button>
      <Link href={`${href("/account/login")}${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link small w-fit">
        {m.account.haveAccount}
      </Link>
    </form>
  );
}

export function ForgotForm() {
  const { m, href, locale } = useStore();
  const { busy, error, run } = useSubmit();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <div className="auth-form">
        <p className="notice" role="status">
          {m.account.forgotSent}
        </p>
        <Link href={href("/account/login")} className="link small w-fit">
          {m.account.signIn}
        </Link>
      </div>
    );
  }
  return (
    <form
      className="auth-form"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api("/auth/password/forgot", { method: "POST", body: { email, locale } });
          setSent(true);
        });
      }}
    >
      <Field id="fg-email" label={m.account.email}>
        <input id="fg-email" className="input" type="email" autoComplete="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? <span className="spinner" /> : null}
        {m.account.sendLink}
      </button>
    </form>
  );
}

export function ResetForm() {
  const { m, href } = useStore();
  const token = useSearchParams().get("token") ?? "";
  const qc = useQueryClient();
  const { busy, error, run, setError } = useSubmit();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  if (!token || token.length < 20) return <p className="notice">{m.account.resetInvalid}</p>;
  if (done) {
    return (
      <div className="auth-form">
        <p className="notice" role="status">
          {m.account.resetDone}
        </p>
        <Link href={href("/account")} className="btn btn-primary w-fit">
          {m.account.title}
        </Link>
      </div>
    );
  }
  return (
    <form
      className="auth-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!passwordSchema.safeParse(password).success) {
          setError(m.account.passwordRule);
          return;
        }
        void run(async () => {
          await api("/auth/password/reset", { method: "POST", body: { token, password } });
          await qc.invalidateQueries({ queryKey: ["me"] });
          setDone(true);
        });
      }}
    >
      <Field id="rs-pass" label={m.account.newPassword} hint={m.account.passwordRule}>
        <input id="rs-pass" className="input" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error ? (
        <p className="field-error" role="alert">
          {error === m.common.error ? m.account.resetInvalid : error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? <span className="spinner" /> : null}
        {m.common.save}
      </button>
    </form>
  );
}
