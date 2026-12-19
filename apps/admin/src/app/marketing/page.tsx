"use client";

import { useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { ResourcePage } from "@/components/Resource";
import { Check, Drawer, Empty, ErrorBox, Loading, LocalizedField, MoneyField, NumberField, PageHead, Pager, SaveButton, SelectField, Tag, TextField, toast, useErrorText, useFieldErrors } from "@/components/ui";
import { common } from "@/i18n/common";
import { marketingT } from "@/i18n/marketing";
import { api, newKey } from "@/lib/api";
import { date, dayEdge, dayOf, money } from "@/lib/format";
import { fmt, useLocale, useT, useText } from "@/lib/locale";

type Tab = "coupons" | "promotions" | "gifts";

interface Named {
  id: string;
  name: LocalizedText;
}

export default function MarketingPage() {
  const t = useT(marketingT);
  const [tab, setTab] = useState<Tab>("coupons");
  const tabs = (
    <div className="tabs" role="tablist">
      {(["coupons", "promotions", "gifts"] as const).map((k) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
          {t.tabs[k]}
        </button>
      ))}
    </div>
  );
  return tab === "coupons" ? <Coupons tabs={tabs} /> : tab === "promotions" ? <Promotions tabs={tabs} /> : <GiftCards tabs={tabs} />;
}

/** Products, categories and collections to pick from. */
function usePickLists() {
  const products = useQuery({ queryKey: ["products-pick"], queryFn: () => api<{ items: Named[] }>("/admin/products?pageSize=100"), staleTime: 60_000 });
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Named[]>("/admin/categories"), staleTime: 60_000 });
  const collections = useQuery({ queryKey: ["collections"], queryFn: () => api<Named[]>("/admin/collections"), staleTime: 60_000 });
  return { products: products.data?.items ?? [], categories: categories.data ?? [], collections: collections.data ?? [] };
}

function PickList({ label, items, picked, onChange, hint }: { label: string; items: Named[]; picked: string[]; onChange: (ids: string[]) => void; hint?: ReactNode }) {
  const text = useText();
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="field-label mb-1">{label}</legend>
      <div className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
        {items.map((x) => (
          <Check key={x.id} label={text(x.name)} checked={picked.includes(x.id)} onChange={(on) => onChange(on ? [...picked, x.id] : picked.filter((id) => id !== x.id))} />
        ))}
      </div>
      {hint ? <p className="hint mt-1">{hint}</p> : null}
    </fieldset>
  );
}

/** "1 Jan – 31 Jan 2027", "Ends 31 Dec 2026", or "—". */
function usePeriod() {
  const t = useT(marketingT);
  const locale = useLocale();
  return (r: { startsAt: string | null; endsAt: string | null }) =>
    r.startsAt && r.endsAt ? `${date(r.startsAt, locale)} – ${date(r.endsAt, locale)}` : r.startsAt ? `${t.starts} ${date(r.startsAt, locale)}` : r.endsAt ? `${t.ends} ${date(r.endsAt, locale)}` : "—";
}

const edges = (f: { startsAt: string; endsAt: string }) => ({ startsAt: f.startsAt ? dayEdge(f.startsAt, "start") : null, endsAt: f.endsAt ? dayEdge(f.endsAt, "end") : null });

// ── Discount codes ──

interface Coupon {
  id: string;
  code: string;
  description: string | null;
  kind: "PERCENT" | "FIXED" | "FREE_DELIVERY";
  value: number;
  minSubtotalMinor: number;
  maxDiscountMinor: number | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  productIds: string[];
  categoryIds: string[];
  isActive: boolean;
  usedCount: number;
}
type CouponForm = Omit<Coupon, "id" | "usedCount" | "startsAt" | "endsAt"> & { startsAt: string; endsAt: string };

function Coupons({ tabs }: { tabs: ReactNode }) {
  const t = useT(marketingT);
  const c = useT(common);
  const locale = useLocale();
  const lists = usePickLists();
  const period = usePeriod();
  const valueText = (r: Pick<Coupon, "kind" | "value">) => (r.kind === "PERCENT" ? `${r.value}%` : r.kind === "FIXED" ? money(r.value, locale) : t.couponKinds.FREE_DELIVERY);
  return (
    <ResourcePage<Coupon, CouponForm>
      title={t.marketing}
      intro={t.marketingIntro}
      before={tabs}
      path="/admin/coupons"
      queryKey="coupons"
      editPerm="marketing.edit"
      deletePerm="marketing.edit"
      canDelete={(r) => r.usedCount === 0}
      deleteText={t.deleteCoupon}
      addLabel={t.addCoupon}
      rowTitle={(r) => r.code}
      wide
      columns={[
        { label: t.code, cell: (r) => <span dir="ltr">{r.code}</span> },
        { label: t.kind, cell: (r) => valueText(r) },
        { label: t.used, end: true, cell: (r) => (r.usageLimit ? fmt(t.usedOf, { used: r.usedCount, limit: r.usageLimit }) : r.usedCount) },
        { label: t.period, cell: (r) => <span className="small">{period(r)}</span> },
        { label: c.words.status, cell: (r) => <Tag tone={r.isActive ? "ok" : undefined}>{r.isActive ? c.words.active : c.words.inactive}</Tag> },
      ]}
      blank={() => ({ code: "", description: null, kind: "PERCENT", value: 10, minSubtotalMinor: 0, maxDiscountMinor: null, startsAt: "", endsAt: "", usageLimit: null, perCustomerLimit: null, productIds: [], categoryIds: [], isActive: true })}
      toForm={({ id: _id, usedCount: _u, ...r }) => ({ ...r, startsAt: dayOf(r.startsAt), endsAt: dayOf(r.endsAt) })}
      toBody={(f) => ({ ...f, ...edges(f), value: f.kind === "FREE_DELIVERY" ? 0 : f.value, maxDiscountMinor: f.kind === "PERCENT" ? f.maxDiscountMinor : null })}
      renderForm={(f, set, e) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t.code} value={f.code} dir="ltr" maxLength={32} onChange={(code) => set({ code: code.toUpperCase().replace(/\s/g, "") })} hint={t.codeHint} error={e.code} />
            <SelectField
              label={t.kind}
              value={f.kind}
              onChange={(k) => {
                const kind = k as Coupon["kind"];
                set({ kind, value: kind === "PERCENT" ? 10 : kind === "FIXED" ? 2000 : 0 });
              }}
              options={Object.entries(t.couponKinds).map(([value, label]) => ({ value, label }))}
            />
            {f.kind === "PERCENT" ? <NumberField label={t.percent} value={f.value} min={1} max={100} onChange={(v) => set({ value: v ?? 0 })} error={e.value} /> : null}
            {f.kind === "FIXED" ? <MoneyField label={t.amount} value={f.value} onChange={(v) => set({ value: v ?? 0 })} error={e.value} /> : null}
            {f.kind === "PERCENT" ? <MoneyField label={t.maxDiscount} value={f.maxDiscountMinor} nullable onChange={(v) => set({ maxDiscountMinor: v })} hint={t.maxDiscountHint} /> : null}
            <MoneyField label={t.minSubtotal} value={f.minSubtotalMinor} onChange={(v) => set({ minSubtotalMinor: v ?? 0 })} />
            <TextField label={t.starts} type="date" value={f.startsAt} onChange={(startsAt) => set({ startsAt })} />
            <TextField label={t.ends} type="date" value={f.endsAt} onChange={(endsAt) => set({ endsAt })} error={e.endsAt} />
            <NumberField label={t.usageLimit} value={f.usageLimit} nullable min={1} onChange={(usageLimit) => set({ usageLimit })} hint={t.noLimit} />
            <NumberField label={t.perCustomer} value={f.perCustomerLimit} nullable min={1} onChange={(perCustomerLimit) => set({ perCustomerLimit })} hint={t.noLimit} />
          </div>
          <TextField label={t.description} value={f.description} maxLength={200} onChange={(d) => set({ description: d || null })} />
          <PickList label={t.onlyCategories} items={lists.categories} picked={f.categoryIds} onChange={(categoryIds) => set({ categoryIds })} />
          <PickList label={t.onlyProducts} items={lists.products} picked={f.productIds} onChange={(productIds) => set({ productIds })} hint={t.everywhere} />
          <Check label={c.words.active} checked={f.isActive} onChange={(isActive) => set({ isActive })} />
        </>
      )}
    />
  );
}

// ── Automatic discounts ──

interface Promotion {
  id: string;
  name: LocalizedText;
  kind: "PERCENT_CATEGORY" | "PERCENT_COLLECTION" | "PERCENT_PRODUCTS";
  value: number;
  targetIds: string[];
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  banner: { text: LocalizedText; link?: string } | null;
}
type PromotionForm = Omit<Promotion, "id" | "startsAt" | "endsAt"> & { startsAt: string; endsAt: string };

function Promotions({ tabs }: { tabs: ReactNode }) {
  const t = useT(marketingT);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const lists = usePickLists();
  const period = usePeriod();
  const targets = (kind: Promotion["kind"]) => (kind === "PERCENT_CATEGORY" ? lists.categories : kind === "PERCENT_COLLECTION" ? lists.collections : lists.products);
  return (
    <ResourcePage<Promotion, PromotionForm>
      title={t.marketing}
      intro={t.marketingIntro}
      before={tabs}
      path="/admin/promotions"
      queryKey="promotions"
      editPerm="marketing.edit"
      deletePerm="marketing.edit"
      deleteText={t.deletePromotion}
      addLabel={t.addPromotion}
      rowTitle={(r) => text(r.name)}
      wide
      columns={[
        { label: c.words.name, cell: (r) => text(r.name) },
        { label: t.percentOff, end: true, cell: (r) => `${r.value}%` },
        {
          label: t.appliesTo,
          cell: (r) => {
            const names = targets(r.kind)
              .filter((x) => r.targetIds.includes(x.id))
              .map((x) => text(x.name));
            return <span className="small">{names.length ? names.slice(0, 3).join(locale === "ar" ? "، " : ", ") + (names.length > 3 ? ` +${names.length - 3}` : "") : fmt(t.targetsN, { n: r.targetIds.length })}</span>;
          },
        },
        { label: t.period, cell: (r) => <span className="small">{period(r)}</span> },
        { label: c.words.status, cell: (r) => <Tag tone={r.isActive ? "ok" : undefined}>{r.isActive ? c.words.active : c.words.inactive}</Tag> },
      ]}
      blank={() => ({ name: {}, kind: "PERCENT_CATEGORY", value: 10, targetIds: [], startsAt: "", endsAt: "", isActive: true, banner: null })}
      toForm={({ id: _id, ...r }) => ({ ...r, startsAt: dayOf(r.startsAt), endsAt: dayOf(r.endsAt) })}
      toBody={(f) => ({ ...f, ...edges(f) })}
      renderForm={(f, set, e) => (
        <>
          <LocalizedField label={c.words.name} value={f.name} onChange={(name) => set({ name })} required maxLength={80} error={e.name} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label={t.kind} value={f.kind} onChange={(kind) => set({ kind: kind as Promotion["kind"], targetIds: [] })} options={Object.entries(t.promoKinds).map(([value, label]) => ({ value, label }))} />
            <NumberField label={t.percentOff} value={f.value} min={1} max={90} onChange={(v) => set({ value: v ?? 1 })} error={e.value} />
            <TextField label={t.starts} type="date" value={f.startsAt} onChange={(startsAt) => set({ startsAt })} />
            <TextField label={t.ends} type="date" value={f.endsAt} onChange={(endsAt) => set({ endsAt })} error={e.endsAt} />
          </div>
          <PickList label={t.appliesTo} items={targets(f.kind)} picked={f.targetIds} onChange={(targetIds) => set({ targetIds })} />
          {e.targetIds ? <p className="err m-0">{e.targetIds}</p> : null}
          <Check label={t.bannerOn} checked={Boolean(f.banner)} onChange={(on) => set({ banner: on ? { text: {}, link: "/shop" } : null })} />
          {f.banner ? (
            <>
              <LocalizedField label={t.bannerText} value={f.banner.text} onChange={(bt) => set({ banner: { ...f.banner!, text: bt } })} maxLength={160} />
              <TextField label={t.bannerLink} value={f.banner.link ?? ""} dir="ltr" maxLength={200} onChange={(link) => set({ banner: { ...f.banner!, link } })} hint={t.bannerLinkHint} />
            </>
          ) : null}
          <Check label={c.words.active} checked={f.isActive} onChange={(isActive) => set({ isActive })} />
        </>
      )}
    />
  );
}

// ── Gift cards ──

interface GiftCard {
  id: string;
  last4: string;
  initialMinor: number;
  balanceMinor: number;
  currency: string;
  isActive: boolean;
  expiresAt: string | null;
  recipientName: string | null;
  recipientEmail: string | null;
  createdAt: string;
  transactions: { id: string; kind: string; amountMinor: number; note: string | null; createdAt: string }[];
}

function GiftCards({ tabs }: { tabs: ReactNode }) {
  const t = useT(marketingT);
  const c = useT(common);
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const [issuing, setIssuing] = useState(false);
  const [open, setOpen] = useState<GiftCard | null>(null);
  const q = useQuery({
    queryKey: ["gift-cards", page],
    queryFn: () => api<{ items: GiftCard[]; page: number; pages: number }>("/admin/gift-cards", { query: { page, pageSize: 30 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHead
        title={t.marketing}
        intro={t.marketingIntro}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setIssuing(true)}>
            {t.issue}
          </button>
        }
      />
      {tabs}
      {q.isLoading ? (
        <Loading h={300} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : q.data?.items.length ? (
        <>
          <div className="sheet table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t.code}</th>
                  <th>{t.recipientName}</th>
                  <th className="end">{t.value}</th>
                  <th className="end">{t.balance}</th>
                  <th>{t.expires}</th>
                  <th>{c.words.status}</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((g) => (
                  <tr key={g.id} className="row-link" onClick={() => setOpen(g)}>
                    <td>
                      <button type="button" className="link num" onClick={(e) => (e.stopPropagation(), setOpen(g))}>
                        {fmt(t.endingIn, { last4: g.last4 })}
                      </button>
                    </td>
                    <td>
                      <bdi>{g.recipientName || "—"}</bdi>
                    </td>
                    <td className="end num">{money(g.initialMinor, locale, g.currency)}</td>
                    <td className="end num">{money(g.balanceMinor, locale, g.currency)}</td>
                    <td className="small">{g.expiresAt ? date(g.expiresAt, locale) : t.never}</td>
                    <td>{g.isActive ? <Tag tone="ok">{c.words.active}</Tag> : <Tag>{t.off}</Tag>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={q.data.page} pages={q.data.pages} onPage={setPage} />
        </>
      ) : (
        <div className="sheet">
          <Empty />
        </div>
      )}
      {issuing ? <IssueGiftCard onClose={() => setIssuing(false)} /> : null}
      {open ? <AdjustGiftCard card={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function IssueGiftCard({ onClose }: { onClose: () => void }) {
  const t = useT(marketingT);
  const c = useT(common);
  const qc = useQueryClient();
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const [f, setF] = useState({ amountMinor: 20000 as number | null, expiresAt: "", recipientName: "", recipientEmail: "", from: "", message: "", send: false, locale: "ar" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [key] = useState(newKey);
  const [issued, setIssued] = useState<{ code: string } | null>(null);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const issue = useMutation({
    mutationFn: () =>
      api<{ id: string; code: string; last4: string }>("/admin/gift-cards", {
        method: "POST",
        idempotencyKey: key,
        body: {
          amountMinor: f.amountMinor,
          expiresAt: f.expiresAt ? dayEdge(f.expiresAt, "end") : null,
          recipientName: f.recipientName.trim() || null,
          recipientEmail: f.recipientEmail.trim() || null,
          from: f.from.trim(),
          message: f.message.trim() || null,
          send: f.send && Boolean(f.recipientEmail.trim()),
          locale: f.locale,
        },
      }),
    onSuccess: (r) => {
      toast(t.issued);
      setIssued({ code: r.code });
      void qc.invalidateQueries({ queryKey: ["gift-cards"] });
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  if (issued) {
    return (
      <Drawer
        title={t.issued}
        onClose={onClose}
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t.done}
          </button>
        }
      >
        <div className="notice notice-info">{t.codeOnce}</div>
        <p className="num m-0 text-center text-2xl font-semibold tracking-wider" dir="ltr" data-testid="gift-code">
          {issued.code}
        </p>
        <div className="flex justify-center">
          <button
            type="button"
            className="btn"
            onClick={() => {
              void navigator.clipboard?.writeText(issued.code).then(() => toast(t.copied));
            }}
          >
            {t.copy}
          </button>
        </div>
      </Drawer>
    );
  }
  return (
    <Drawer
      title={t.issue}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {c.actions.cancel}
          </button>
          <SaveButton busy={issue.isPending} form="issue-form">
            {t.issue}
          </SaveButton>
        </>
      }
    >
      <form
        id="issue-form"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          issue.mutate();
        }}
      >
        <p className="small muted m-0">{t.issueIntro}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField label={t.value} value={f.amountMinor} onChange={(amountMinor) => set({ amountMinor })} error={errors.amountMinor} />
          <TextField label={t.expires} type="date" value={f.expiresAt} onChange={(expiresAt) => set({ expiresAt })} />
          <TextField label={t.recipientName} value={f.recipientName} maxLength={80} onChange={(recipientName) => set({ recipientName })} error={errors.recipientName} />
          <TextField label={t.recipientEmail} type="email" dir="ltr" value={f.recipientEmail} onChange={(recipientEmail) => set({ recipientEmail })} error={errors.recipientEmail} />
          <TextField label={t.from} value={f.from} maxLength={80} onChange={(from) => set({ from })} />
        </div>
        <TextField label={t.message} value={f.message} multiline rows={3} maxLength={300} onChange={(message) => set({ message })} />
        <Check label={t.sendEmail} checked={f.send} onChange={(send) => set({ send })} />
        {f.send ? (
          <SelectField
            label={t.emailLanguage}
            value={f.locale}
            onChange={(locale) => set({ locale })}
            options={[
              { value: "ar", label: "العربية" },
              { value: "he", label: "עברית" },
              { value: "en", label: "English" },
            ]}
          />
        ) : null}
      </form>
    </Drawer>
  );
}

function AdjustGiftCard({ card, onClose }: { card: GiftCard; onClose: () => void }) {
  const t = useT(marketingT);
  const c = useT(common);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const [amount, setAmount] = useState<number | null>(null);
  const [active, setActive] = useState(card.isActive);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => api(`/admin/gift-cards/${card.id}/adjust`, { method: "POST", body: { amountMinor: amount ?? 0, isActive: active, note: note.trim() } }),
    onSuccess: () => {
      toast(t.adjusted);
      void qc.invalidateQueries({ queryKey: ["gift-cards"] });
      onClose();
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  const changed = (amount ?? 0) !== 0 || active !== card.isActive;
  return (
    <Drawer
      title={fmt(t.endingIn, { last4: card.last4 })}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {c.actions.cancel}
          </button>
          <SaveButton busy={save.isPending} form="adjust-gift" disabled={!changed || note.trim().length < 3} />
        </>
      }
    >
      <dl className="kv m-0">
        <dt>{t.value}</dt>
        <dd className="num">{money(card.initialMinor, locale, card.currency)}</dd>
        <dt>{t.balance}</dt>
        <dd className="num">{money(card.balanceMinor, locale, card.currency)}</dd>
        <dt>{t.expires}</dt>
        <dd>{card.expiresAt ? date(card.expiresAt, locale) : t.never}</dd>
        <dt>{t.recipientEmail}</dt>
        <dd dir="ltr">{card.recipientEmail || "—"}</dd>
      </dl>
      <form
        id="adjust-gift"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <h3 className="m-0">{t.adjust}</h3>
        <MoneyField label={t.change} value={amount} nullable onChange={setAmount} hint={t.changeHint} error={errors.amountMinor} />
        <Check label={card.isActive ? t.switchOff : t.switchOn} checked={active !== card.isActive} onChange={(on) => setActive(on ? !card.isActive : card.isActive)} />
        <TextField label={t.note} value={note} maxLength={200} onChange={setNote} error={errors.note} />
      </form>
      <section>
        <h3 className="mb-2">{t.history}</h3>
        <ul className="m-0 grid list-none gap-1.5 p-0 small">
          {card.transactions.map((x) => (
            <li key={x.id} className="flex justify-between gap-3">
              <span>
                {t.txKinds[x.kind] ?? x.kind}
                <span className="muted tiny block">
                  {date(x.createdAt, locale)}
                  {x.note ? (
                    <>
                      {": "}
                      <bdi>{x.note}</bdi>
                    </>
                  ) : null}
                </span>
              </span>
              <span className="num" dir="ltr">
                {x.amountMinor > 0 ? "+" : x.amountMinor < 0 ? "−" : ""}
                {money(Math.abs(x.amountMinor), locale, card.currency)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Drawer>
  );
}
