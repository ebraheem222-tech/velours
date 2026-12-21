"use client";

import { useRoleName } from "@/lib/roles";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LOCALES, type Locale } from "@velours/shared";
import { common } from "@/i18n/common";
import { securityT } from "@/i18n/security";
import { api, ApiError, confirmBus, onSignedOut } from "@/lib/api";
import { useJoin, useLocale, useT } from "@/lib/locale";
import { Spinner, StaffProvider, useErrorText, type Staff } from "./ui";

type NavItem = { href: string; label: keyof (typeof common)["en"]["nav"]; perm?: string | string[] };
const NAV: { group: keyof (typeof common)["en"]["nav"]; items: NavItem[] }[] = [
  {
    group: "today",
    items: [
      { href: "/", label: "dashboard", perm: "dashboard.view" },
      { href: "/orders", label: "orders", perm: "orders.view" },
      { href: "/production", label: "production", perm: "production.view" },
      { href: "/tasks", label: "tasks", perm: "production.view" },
    ],
  },
  {
    group: "catalogue",
    items: [
      { href: "/products", label: "products", perm: "products.view" },
      { href: "/categories", label: "categories", perm: "products.view" },
      { href: "/collections", label: "collections", perm: "products.view" },
      { href: "/builder", label: "builder", perm: "products.view" },
      { href: "/ingredients", label: "ingredients", perm: "products.view" },
      { href: "/inventory", label: "inventory", perm: "products.view" },
      { href: "/media", label: "media", perm: "products.view" },
    ],
  },
  {
    group: "sell",
    items: [
      { href: "/delivery", label: "delivery", perm: "delivery.edit" },
      { href: "/customers", label: "customers", perm: "customers.view" },
      { href: "/marketing", label: "marketing", perm: "marketing.edit" },
      { href: "/newsletter", label: "newsletter", perm: "marketing.edit" },
      { href: "/reviews", label: "reviews", perm: "reviews.moderate" },
      { href: "/messages", label: "messages", perm: "messages.view" },
    ],
  },
  {
    group: "website",
    items: [
      { href: "/content", label: "content", perm: "content.edit" },
      { href: "/scenes", label: "scenes", perm: "content.edit" },
      { href: "/content/words", label: "words", perm: "content.edit" },
    ],
  },
  {
    group: "settings",
    items: [
      { href: "/settings", label: "store", perm: ["settings.edit", "delivery.edit", "builder.edit"] },
      { href: "/staff", label: "staff", perm: "staff.manage" },
      { href: "/security", label: "security", perm: "audit.view" },
      { href: "/me", label: "me" },
    ],
  },
];

const LANG_LABEL: Record<Locale, string> = { ar: "العربية", he: "עברית", en: "English" };

export function Shell({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ staff: Staff | null; twoStepRequired?: boolean }>("/admin/auth/me"), staleTime: 60_000 });
  const path = usePathname();
  useEffect(() => onSignedOut(() => qc.setQueryData(["me"], { staff: null })), [qc]);
  if (me.isLoading) {
    return (
      <div className="grid min-h-svh place-items-center">
        <Spinner />
      </div>
    );
  }
  const staff = me.data?.staff ?? null;
  if (!staff) return <Login />;
  return (
    <StaffProvider value={staff}>
      <Frame staff={staff}>{me.data?.twoStepRequired && path !== "/me" ? <TwoStepGate /> : children}</Frame>
      <ConfirmPassword />
    </StaffProvider>
  );
}

/** The owner requires two-step sign-in: until it is set up, the admin shows only the way to do it. */
function TwoStepGate() {
  const t = useT(securityT);
  return (
    <section className="sheet sheet-pad mx-auto mt-10 grid max-w-xl gap-3 text-center" role="alert">
      <h1 className="m-0" style={{ fontSize: "1.3rem" }}>
        {t.gateTitle}
      </h1>
      <p className="muted m-0">{t.gateText}</p>
      <div>
        <Link href="/me" className="btn btn-primary">
          {t.gateButton}
        </Link>
      </div>
    </section>
  );
}

function allowed(staff: Staff, perm?: string | string[]) {
  if (!perm) return true;
  return (Array.isArray(perm) ? perm : [perm]).some((p) => staff.permissions.includes(p));
}

function Frame({ staff, children }: { staff: Staff; children: ReactNode }) {
  const join = useJoin();
  const roleName = useRoleName();
  const c = useT(common);
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const qc = useQueryClient();
  const out = useMutation({
    mutationFn: () => api("/admin/auth/logout", { method: "POST" }),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(["me"], { staff: null });
    },
  });
  const under = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  // The most specific entry wins: /content/words is "Store wording", not "Pages and homepage".
  const here = NAV.flatMap((g) => g.items)
    .filter((i) => under(i.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const current = (href: string) => here?.href === href;
  return (
    <div className="shell">
      <nav className="side" data-open={open} aria-label={c.nav.menu}>
        <Link href="/" className="side-brand">
          {c.brand}
        </Link>
        {NAV.map((g) => {
          const items = g.items.filter((i) => allowed(staff, i.perm));
          if (!items.length) return null;
          return (
            <div key={g.group} className="side-group">
              <p>{c.nav[g.group]}</p>
              {items.map((i) => (
                <Link key={i.href} href={i.href} className="side-link" aria-current={current(i.href) ? "page" : undefined}>
                  {c.nav[i.label]}
                </Link>
              ))}
            </div>
          );
        })}
        <div className="side-group">
          <a href="/" className="side-link" target="_blank" rel="noopener">
            {c.nav.viewStore}
          </a>
          <button type="button" className="side-link w-full cursor-pointer border-0 bg-transparent text-start" style={{ font: "inherit" }} onClick={() => out.mutate()}>
            {c.nav.signOut}
          </button>
        </div>
      </nav>
      {open ? <div className="scrim lg:hidden" onClick={() => setOpen(false)} /> : null}
      <div className="main">
        <div className="topbar">
          <div className="flex items-center gap-3">
            <button type="button" className="btn btn-small lg:hidden" onClick={() => setOpen(true)} aria-expanded={open}>
              {c.nav.menu}
            </button>
            <span className="small muted">{here ? c.nav[here.label] : ""}</span>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitch />
            <span className="small muted hidden sm:inline">
              {join(staff.name, roleName(staff.role))}
            </span>
          </div>
        </div>
        {allowedHere(staff, path) ? children : <p className="notice">{c.words.noPermission}</p>}
      </div>
    </div>
  );
}

function allowedHere(staff: Staff, path: string) {
  const item = NAV.flatMap((g) => g.items)
    .filter((i) => (i.href === "/" ? path === "/" : path === i.href || path.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return !item || allowed(staff, item.perm);
}

function LanguageSwitch() {
  const locale = useLocale();
  const c = useT(common);
  const router = useRouter();
  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">{c.nav.language}</span>
      <select
        className="select btn-small"
        style={{ minHeight: "2rem", width: "auto" }}
        value={locale}
        onChange={(e) => {
          document.cookie = `vl_admin_lang=${e.target.value}; path=/admin; max-age=31536000; samesite=strict`;
          router.refresh();
        }}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {LANG_LABEL[l]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Login() {
  const c = useT(common);
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = useErrorText();
  const login = useMutation({
    mutationFn: () => api("/admin/auth/login", { method: "POST", body: { email, password, ...(needCode ? { code } : {}) } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
    onError: (e) => {
      if (e instanceof ApiError && e.code === "code_required") {
        setNeedCode(true);
        setError(null);
        return;
      }
      if (e instanceof ApiError && e.code === "locked") return setError(c.login.locked);
      if (e instanceof ApiError && e.code === "invalid_credentials") return setError(c.login.wrong);
      if (e instanceof ApiError && e.code === "code_invalid") return setError(c.login.codeWrong);
      setError(text(e));
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    login.mutate();
  };
  return (
    <main className="grid min-h-svh place-items-center p-4">
      <form onSubmit={submit} className="sheet sheet-pad grid w-full max-w-sm gap-4" style={{ padding: "1.75rem" }}>
        <div>
          <p className="small muted m-0">{c.brand}</p>
          <h1 className="m-0 mt-1 text-xl font-semibold">{c.login.title}</h1>
        </div>
        <div className="field">
          <label htmlFor="l-email">{c.login.email}</label>
          <input id="l-email" className="input" type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="l-pass">{c.login.password}</label>
          <input id="l-pass" className="input" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {needCode ? (
          <div className="field">
            <label htmlFor="l-code">{c.login.code}</label>
            <input id="l-code" className="input num" inputMode="numeric" autoComplete="one-time-code" dir="ltr" pattern="\d{6}" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            <p className="hint">{c.login.codeHint}</p>
          </div>
        ) : null}
        {error ? (
          <p className="err" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={login.isPending}>
          {login.isPending ? <Spinner /> : null}
          {login.isPending ? c.login.signingIn : c.login.submit}
        </button>
        <LanguageSwitch />
      </form>
    </main>
  );
}

function ConfirmPassword() {
  const c = useT(common);
  const pending = useSyncExternalStore(confirmBus.subscribe, confirmBus.pending, () => false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const text = useErrorText();
  const confirm = useMutation({
    mutationFn: () => api("/admin/auth/confirm", { method: "POST", body: { password } }),
    onSuccess: () => {
      setPassword("");
      confirmBus.answer(true);
    },
    onError: (e) => setError(text(e)),
  });
  if (!pending) return null;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cp-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          confirm.mutate();
        }}
      >
        <h2 id="cp-title">{c.confirm.title}</h2>
        <p className="muted small">{c.confirm.text}</p>
        <div className="field mt-4">
          <label htmlFor="cp-pass">{c.confirm.password}</label>
          <input id="cp-pass" className="input" type="password" dir="ltr" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? (
          <p className="err mt-2" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPassword("");
              setError(null);
              confirmBus.answer(false);
            }}
          >
            {c.actions.cancel}
          </button>
          <button type="submit" className="btn btn-primary" disabled={confirm.isPending || !password}>
            {confirm.isPending ? <Spinner /> : null}
            {c.confirm.submit}
          </button>
        </div>
      </form>
    </div>
  );
}
