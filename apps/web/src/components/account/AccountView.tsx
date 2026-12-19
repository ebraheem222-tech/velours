"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addressSchema, formatMoney, LOCALES, nameSchema, ORDER_STATUS_NAMES, passwordSchema, phoneSchema, type Locale, type LocalizedText, type OrderStatus } from "@velours/shared";
import { api, ApiError } from "@/lib/client-api";
import { errorText, fmt } from "@/lib/fmt";
import { formatDate, formatDay } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import type { Paged } from "@/lib/types";

type Profile = { id: string; email: string; name: string; phone: string | null; locale: Locale; marketingOptIn: boolean };
type OrderRow = {
  number: string;
  status: OrderStatus;
  day: string;
  totalMinor: number;
  createdAt: string;
  items: { name: LocalizedText; quantity: number; productType: string; imageUrl: string | null }[];
};
type Address = { id: string; label: string; recipient: string; phone: string; city: string; street: string; building: string; floor: string; apartment: string; notes: string; isDefault: boolean };
type Design = { id: string; name: string; quoteMinor: number; updatedAt: string };

const LANGUAGE_NAMES: Record<Locale, string> = { ar: "العربية", he: "עברית", en: "English" };

function useErr() {
  const { m } = useStore();
  return (e: unknown) => errorText(m, e instanceof ApiError ? e.code : undefined);
}

export function AccountView() {
  const { m, href } = useStore();
  const router = useRouter();
  const qc = useQueryClient();
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api<Profile>("/account") });
  const signOut = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      qc.clear();
      router.push(href("/"));
      router.refresh();
    },
  });
  const sections = [
    ["orders", m.account.orders],
    ["details", m.account.profile],
    ["addresses", m.account.addresses],
    ["designs", m.account.designs],
    ["security", m.account.security],
  ] as const;
  return (
    <div className="wrap account-layout">
      <nav className="account-nav" aria-label={m.account.title}>
        <ul>
          {sections.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
          <li>
            <Link href={href("/wishlist")}>{m.common.wishlist}</Link>
          </li>
        </ul>
        <button type="button" className="link small mt-6" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
          {m.account.signOut}
        </button>
      </nav>
      <div className="account-main">
        {profile.data ? <p className="lede">{fmt(m.account.welcome, { name: profile.data.name.split(" ")[0] ?? "" })}</p> : null}
        <Orders />
        {profile.data ? <Details profile={profile.data} /> : <div className="skeleton h-48" />}
        <Addresses />
        <Designs />
        <Security />
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="account-section" aria-labelledby={`h-${id}`}>
      <h2 id={`h-${id}`} className="display t-3">
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Orders() {
  const { m, href, locale, text } = useStore();
  const { data, isLoading } = useQuery({ queryKey: ["account-orders"], queryFn: () => api<Paged<OrderRow>>("/account/orders?pageSize=20") });
  return (
    <Section id="orders" title={m.account.orders}>
      {isLoading ? (
        <div className="skeleton h-24" />
      ) : !data?.items.length ? (
        <p className="muted">
          {m.account.noOrders}{" "}
          <Link href={href("/shop")} className="link">
            {m.common.shopNow}
          </Link>
        </p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {data.items.map((o) => (
            <li key={o.number}>
              <Link href={href(`/account/orders/${o.number}`)} className="account-order">
                <span className="flex -space-x-3 rtl:space-x-reverse" aria-hidden="true">
                  {o.items.slice(0, 3).map((i, k) => (
                    <span key={k} className="media h-12 w-12 rounded-full border-2 border-[var(--c-ground)]">
                      {i.imageUrl ? <img src={i.imageUrl} alt="" className="h-full w-full object-contain" loading="lazy" /> : null}
                    </span>
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="num block font-medium">{o.number}</span>
                  <span className="small muted block truncate">{o.items.map((i) => (i.productType === "CUSTOM_CAKE" ? m.cart.customCake : text(i.name))).join(", ")}</span>
                </span>
                <span className="small">{formatDay(o.day, locale, { day: "numeric", month: "short", year: "numeric" })}</span>
                <span className="tag">{text(ORDER_STATUS_NAMES[o.status])}</span>
                <span className="num text-end">{formatMoney(o.totalMinor, "ILS", locale)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Details({ profile }: { profile: Profile }) {
  const { m } = useStore();
  const ui = useUi();
  const qc = useQueryClient();
  const toErr = useErr();
  const [v, setV] = useState({ name: profile.name, phone: profile.phone ?? "", locale: profile.locale, marketingOptIn: profile.marketingOptIn });
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api<Profile>("/account", { method: "PATCH", body: v }),
    onSuccess: (p) => {
      qc.setQueryData(["profile"], p);
      void qc.invalidateQueries({ queryKey: ["me"] });
      ui.toast({ text: m.common.saved, tone: "ok" });
    },
    onError: (e) => setError(toErr(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!nameSchema.safeParse(v.name).success) return setError(m.forms.required);
    if (v.phone && !phoneSchema.safeParse(v.phone).success) return setError(m.forms.invalidPhone);
    save.mutate();
  };
  return (
    <Section id="details" title={m.account.profile}>
      <form onSubmit={submit} className="grid max-w-xl gap-4" noValidate>
        <p className="small muted" dir="ltr">
          {profile.email}
        </p>
        <div className="field">
          <label htmlFor="ac-name">{m.account.name}</label>
          <input id="ac-name" className="input" autoComplete="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="ac-phone">{m.account.phone}</label>
          <input id="ac-phone" className="input" type="tel" dir="ltr" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="ac-lang">{m.common.language}</label>
          <select id="ac-lang" className="select" value={v.locale} onChange={(e) => setV({ ...v, locale: e.target.value as Locale })}>
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_NAMES[l]}
              </option>
            ))}
          </select>
        </div>
        <label className="check">
          <input type="checkbox" checked={v.marketingOptIn} onChange={(e) => setV({ ...v, marketingOptIn: e.target.checked })} />
          <span>{m.account.marketingOn}</span>
        </label>
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary w-fit" disabled={save.isPending}>
          {save.isPending ? <span className="spinner" /> : null}
          {m.common.save}
        </button>
      </form>
    </Section>
  );
}

const blankAddress = { label: "", recipient: "", phone: "", city: "", street: "", building: "", floor: "", apartment: "", notes: "", isDefault: false };

function Addresses() {
  const { m } = useStore();
  const qc = useQueryClient();
  const toErr = useErr();
  const list = useQuery({ queryKey: ["addresses"], queryFn: () => api<Address[]>("/account/addresses") });
  const [editing, setEditing] = useState<(typeof blankAddress & { id?: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["addresses"] });
  const save = useMutation({
    mutationFn: (a: typeof blankAddress & { id?: string }) => {
      const { id, ...body } = a;
      return id ? api(`/account/addresses/${id}`, { method: "PUT", body }) : api("/account/addresses", { method: "POST", body });
    },
    onSuccess: () => {
      setEditing(null);
      void refresh();
    },
    onError: (e) => setError(toErr(e)),
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/account/addresses/${id}`, { method: "DELETE" }), onSuccess: refresh });
  const makeDefault = useMutation({
    mutationFn: (a: Address) => {
      const { id, ...rest } = a;
      return api(`/account/addresses/${id}`, { method: "PUT", body: { ...rest, isDefault: true } });
    },
    onSuccess: refresh,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    const r = addressSchema.safeParse(editing);
    if (!r.success) return setError(m.errors.invalid_input!);
    save.mutate(editing);
  };
  const field = (k: keyof typeof blankAddress, label: string, opts: { dir?: "ltr"; optional?: boolean } = {}) => (
    <div className="field">
      <label htmlFor={`ad-${k}`}>
        {label}
        {opts.optional ? <span className="muted font-normal"> ({m.common.optional})</span> : null}
      </label>
      <input id={`ad-${k}`} className="input" dir={opts.dir} value={String(editing?.[k] ?? "")} onChange={(e) => setEditing((x) => (x ? { ...x, [k]: e.target.value } : x))} />
    </div>
  );
  return (
    <Section id="addresses" title={m.account.addresses}>
      {list.data?.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.data.map((a) => (
            <li key={a.id} className="address-card">
              <p className="font-medium">
                {a.label || a.recipient}
                {a.isDefault ? <span className="tag ms-2">{m.account.default}</span> : null}
              </p>
              <p className="small muted mt-1">
                {[a.street, a.building, a.city].filter(Boolean).join(", ")}
                <br />
                <span dir="ltr">{a.phone}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-4 small">
                <button type="button" className="link" onClick={() => setEditing({ ...blankAddress, ...a })}>
                  {m.common.edit}
                </button>
                {!a.isDefault ? (
                  <button type="button" className="link" onClick={() => makeDefault.mutate(a)}>
                    {m.account.makeDefault}
                  </button>
                ) : null}
                <button type="button" className="link muted" onClick={() => remove.mutate(a.id)}>
                  {m.common.remove}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {editing ? (
        <form onSubmit={submit} className="mt-6 grid max-w-2xl gap-4 sm:grid-cols-2" noValidate>
          {field("label", m.account.addresses, { optional: true })}
          {field("recipient", m.checkout.recipient)}
          {field("phone", m.checkout.phone, { dir: "ltr" })}
          {field("city", m.checkout.city)}
          {field("street", m.checkout.street)}
          <div className="grid grid-cols-3 gap-3">
            {field("building", m.checkout.building)}
            {field("floor", m.checkout.floor)}
            {field("apartment", m.checkout.apartment)}
          </div>
          <div className="sm:col-span-2">{field("notes", m.checkout.addressNotes, { optional: true })}</div>
          {error ? (
            <p className="field-error sm:col-span-2" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex gap-3 sm:col-span-2">
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>
              {save.isPending ? <span className="spinner" /> : null}
              {m.common.save}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(null)}>
              {m.common.cancel}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-quiet mt-5" onClick={() => setEditing({ ...blankAddress })}>
          {m.account.addAddress}
        </button>
      )}
    </Section>
  );
}

function Designs() {
  const { m, href, locale } = useStore();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["designs"], queryFn: () => api<Design[]>("/builder/designs") });
  const remove = useMutation({ mutationFn: (id: string) => api(`/builder/designs/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["designs"] }) });
  return (
    <Section id="designs" title={m.account.designs}>
      {!list.data?.length ? (
        <p className="muted">{m.account.noDesigns}</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {list.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <span>
                <span className="block font-medium">{d.name}</span>
                <span className="small muted">
                  {formatDate(d.updatedAt, locale)}, <span className="num">{formatMoney(d.quoteMinor, "ILS", locale)}</span>
                </span>
              </span>
              <span className="flex gap-4 small">
                <Link href={`${href("/build")}?design=${d.id}`} className="link">
                  {m.builder.load}
                </Link>
                <button type="button" className="link muted" onClick={() => remove.mutate(d.id)}>
                  {m.common.remove}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Security() {
  const { m, href } = useStore();
  const ui = useUi();
  const router = useRouter();
  const qc = useQueryClient();
  const toErr = useErr();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closePass, setClosePass] = useState("");
  const [closeError, setCloseError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: () => api("/account/password", { method: "POST", body: { current, password } }),
    onSuccess: () => {
      setCurrent("");
      setPassword("");
      ui.toast({ text: m.account.passwordChanged, tone: "ok" });
    },
    onError: (e) => setError(toErr(e)),
  });
  const close = useMutation({
    mutationFn: () => api("/account", { method: "DELETE", body: { password: closePass } }),
    onSuccess: () => {
      qc.clear();
      ui.toast({ text: m.account.closed, tone: "ok" });
      router.push(href("/"));
      router.refresh();
    },
    onError: (e) => setCloseError(toErr(e)),
  });
  return (
    <Section id="security" title={m.account.security}>
      <form
        className="grid max-w-xl gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (!passwordSchema.safeParse(password).success) return setError(m.account.passwordRule);
          change.mutate();
        }}
      >
        <div className="field">
          <label htmlFor="pw-current">{m.account.currentPassword}</label>
          <input id="pw-current" className="input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pw-new">{m.account.newPassword}</label>
          <input id="pw-new" className="input" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="small muted">{m.account.passwordRule}</p>
        </div>
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-quiet w-fit" disabled={change.isPending}>
          {m.account.changePassword}
        </button>
      </form>

      <div className="mt-12 border-t border-line pt-8">
        <h3 className="font-medium">{m.account.close}</h3>
        <p className="small muted mt-2 max-w-[60ch]">{m.account.closeHint}</p>
        {closing ? (
          <form
            className="mt-4 grid max-w-md gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setCloseError(null);
              close.mutate();
            }}
          >
            <div className="field">
              <label htmlFor="close-pass">{m.account.closeConfirm}</label>
              <input id="close-pass" className="input" type="password" autoComplete="current-password" required value={closePass} onChange={(e) => setClosePass(e.target.value)} />
            </div>
            {closeError ? (
              <p className="field-error" role="alert">
                {closeError}
              </p>
            ) : null}
            <div className="flex gap-3">
              <button type="submit" className="btn btn-quiet" disabled={close.isPending || !closePass}>
                {m.account.close}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setClosing(false)}>
                {m.common.cancel}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="link small mt-4" onClick={() => setClosing(true)}>
            {m.account.close}
          </button>
        )}
      </div>
    </Section>
  );
}
