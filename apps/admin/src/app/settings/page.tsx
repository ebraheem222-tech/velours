"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CURRENCIES, LOCALES, type SettingKey, type SettingValue } from "@velours/shared";
import { Check, ErrorBox, Loading, LocalizedField, MoneyField, NumberField, PageHead, SaveButton, SelectField, Tag, TextField } from "@/components/ui";
import { settingsT } from "@/i18n/settings";
import { useT, useText } from "@/lib/locale";
import { useSaveSetting, useSettings } from "@/lib/settings";

const LANGUAGE_NAMES: Record<string, string> = { ar: "العربية", he: "עברית", en: "English" };

export default function SettingsPage() {
  const t = useT(settingsT);
  const text = useText();
  const q = useSettings();
  const s = q.data?.settings;
  return (
    <>
      <PageHead title={t.title} intro={t.intro} />
      {q.isLoading ? (
        <Loading h={500} />
      ) : q.error || !s ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {s.store ? (
            <Group k="store" initial={s.store} sensitive>
              {(v, set) => (
                <>
                  <fieldset className="m-0 border-0 p-0">
                    <legend className="field-label mb-1">{t.languages}</legend>
                    <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                      {LOCALES.map((l) => (
                        <Check
                          key={l}
                          label={LANGUAGE_NAMES[l]}
                          checked={v.locales.includes(l)}
                          onChange={(on) => set({ locales: on ? LOCALES.filter((x) => x === l || v.locales.includes(x)) : v.locales.filter((x) => x !== l) })}
                        />
                      ))}
                    </div>
                  </fieldset>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <SelectField label={t.defaultLanguage} value={v.defaultLocale} onChange={(defaultLocale) => set({ defaultLocale })} options={v.locales.map((l) => ({ value: l, label: LANGUAGE_NAMES[l]! }))} />
                    <SelectField label={t.currency} value={v.currency} onChange={(currency) => set({ currency })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
                    <TextField label={t.timezone} value={v.timezone} dir="ltr" onChange={(timezone) => set({ timezone })} />
                    <TextField label={t.orderPrefix} value={v.orderNumberPrefix} dir="ltr" maxLength={4} onChange={(p) => set({ orderNumberPrefix: p.toUpperCase() })} hint={t.orderPrefixHint} />
                  </div>
                  <Check label={t.demoMode} checked={v.demoMode} onChange={(demoMode) => set({ demoMode })} />
                  <p className="hint m-0">{t.demoModeHint}</p>
                </>
              )}
            </Group>
          ) : null}
          {s.tax ? (
            <Group k="tax" initial={s.tax} sensitive>
              {(v, set) => (
                <>
                  <Check label={t.taxOn} checked={v.enabled} onChange={(enabled) => set({ enabled })} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <NumberField label={t.taxRate} value={v.ratePercent} min={0} max={50} step={0.1} onChange={(r) => set({ ratePercent: r ?? 0 })} />
                    <TextField label={t.taxNumber} value={v.registrationNumber} dir="ltr" maxLength={40} onChange={(registrationNumber) => set({ registrationNumber })} />
                  </div>
                  <Check label={t.pricesInclude} checked={v.pricesIncludeTax} onChange={(pricesIncludeTax) => set({ pricesIncludeTax })} />
                  <LocalizedField label={t.taxLabel} value={v.label} onChange={(label) => set({ label })} maxLength={60} />
                </>
              )}
            </Group>
          ) : null}
          {s.checkout ? (
            <Group k="checkout" initial={s.checkout}>
              {(v, set) => (
                <>
                  <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
                    <Check label={t.deliveryOn} checked={v.deliveryEnabled} onChange={(deliveryEnabled) => set({ deliveryEnabled })} />
                    <Check label={t.pickupOn} checked={v.pickupEnabled} onChange={(pickupEnabled) => set({ pickupEnabled })} />
                    <Check label={t.guestOn} checked={v.guestCheckout} onChange={(guestCheckout) => set({ guestCheckout })} />
                    <Check label={t.giftOn} checked={v.giftMessages} onChange={(giftMessages) => set({ giftMessages })} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <MoneyField label={t.minOrderStore} value={v.minOrderMinor} onChange={(m) => set({ minOrderMinor: m ?? 0 })} />
                    <NumberField label={t.holdMinutes} value={v.pendingPaymentMinutes} min={5} max={240} onChange={(m) => set({ pendingPaymentMinutes: m ?? 30 })} />
                    <TextField label={t.termsVersion} value={v.termsVersion} dir="ltr" maxLength={20} onChange={(termsVersion) => set({ termsVersion })} hint={t.termsVersionHint} />
                  </div>
                </>
              )}
            </Group>
          ) : null}
          {s.notifications ? (
            <Group k="notifications" initial={s.notifications}>
              {(v, set) => (
                <>
                  <TextField label={t.ownerEmail} type="email" dir="ltr" value={v.ownerEmail} onChange={(ownerEmail) => set({ ownerEmail })} />
                  <Check label={t.alertOn} checked={v.newOrderAlert} onChange={(newOrderAlert) => set({ newOrderAlert })} />
                  <Check label={t.customerEmails} checked={v.customerEmails} onChange={(customerEmails) => set({ customerEmails })} />
                  <Check label={t.customerSms} checked={v.customerSms} onChange={(customerSms) => set({ customerSms })} />
                </>
              )}
            </Group>
          ) : null}
          {s.builder ? (
            <Group k="builder" initial={s.builder}>
              {(v, set) => (
                <>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <MoneyField label={t.perServing} value={v.basePerServingMinor} onChange={(m) => set({ basePerServingMinor: m ?? 0 })} />
                    <MoneyField label={t.tierStructure} value={v.tierStructureMinor} onChange={(m) => set({ tierStructureMinor: m ?? 0 })} />
                    <MoneyField label={t.inscriptionPrice} value={v.inscriptionMinor} onChange={(m) => set({ inscriptionMinor: m ?? 0 })} />
                    <NumberField label={t.minLead} value={v.minLeadTimeHours} min={0} onChange={(n) => set({ minLeadTimeHours: n ?? 0 })} />
                    <NumberField label={t.extraLeadPerTier} value={v.extraLeadHoursPerTierAbove2} min={0} onChange={(n) => set({ extraLeadHoursPerTierAbove2: n ?? 0 })} />
                    <NumberField label={t.inscriptionMax} value={v.inscriptionMaxLength} min={0} max={80} onChange={(n) => set({ inscriptionMaxLength: n ?? 0 })} />
                    <NumberField label={t.maxTiers} value={v.maxTiers} min={1} max={6} onChange={(n) => set({ maxTiers: n ?? 1 })} />
                    <NumberField label={t.maxToppings} value={v.maxToppings} min={0} max={10} onChange={(n) => set({ maxToppings: n ?? 0 })} />
                    <NumberField label={t.maxFruits} value={v.maxFruits} min={0} max={10} onChange={(n) => set({ maxFruits: n ?? 0 })} />
                    <NumberField label={t.maxChocolates} value={v.maxChocolates} min={0} max={10} onChange={(n) => set({ maxChocolates: n ?? 0 })} />
                    <NumberField label={t.servingsPerUnit} value={v.servingsPerCapacityUnit} min={1} max={200} onChange={(n) => set({ servingsPerCapacityUnit: n ?? 1 })} />
                  </div>
                  <Check label={t.referenceImage} checked={v.allowReferenceImage} onChange={(allowReferenceImage) => set({ allowReferenceImage })} />
                </>
              )}
            </Group>
          ) : null}
          {q.data ? (
            <section className="sheet sheet-pad grid gap-3">
              <h2 className="m-0">{t.groups.services}</h2>
              <dl className="m-0 grid gap-2">
                <Service name={t.payments} state={q.data.services.payments.some((p) => p.key !== "sandbox") ? "ok" : q.data.services.payments.length ? "test" : "off"}>
                  {q.data.services.payments.map((p) => text(p.label)).join(" / ") || null}
                </Service>
                <Service name={t.email} state={q.data.services.email ? "ok" : "off"} />
                <Service name={t.sms} state={q.data.services.sms ? "ok" : "off"} />
                <Service name={t.storage} state={q.data.services.storage === "local" ? "test" : "ok"}>
                  {t.storageKinds[q.data.services.storage] ?? q.data.services.storage}
                </Service>
                <Service name={t.jobs} state={q.data.services.jobs === "memory" ? "test" : "ok"}>
                  {t.jobKinds[q.data.services.jobs] ?? q.data.services.jobs}
                </Service>
              </dl>
              <p className="hint m-0">{t.servicesHint}</p>
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}

function Service({ name, state, children }: { name: string; state: "ok" | "test" | "off"; children?: ReactNode }) {
  const t = useT(settingsT);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-2" style={{ borderColor: "var(--a-line)" }}>
      <dt className="font-medium">{name}</dt>
      <dd className="m-0 flex flex-wrap items-center gap-2 small">
        {children ? <span className="muted">{children}</span> : null}
        <Tag tone={state === "ok" ? "ok" : state === "test" ? "info" : "warn"}>{state === "ok" ? t.connected : state === "test" ? t.testMode : t.notConnected}</Tag>
      </dd>
    </div>
  );
}

function Group<K extends SettingKey>({
  k,
  initial,
  sensitive,
  children,
}: {
  k: K;
  initial: SettingValue<K>;
  sensitive?: boolean;
  children: (v: SettingValue<K>, set: (patch: Partial<SettingValue<K>>) => void) => ReactNode;
}) {
  const t = useT(settingsT);
  const [v, setV] = useState(initial);
  useEffect(() => setV(initial), [initial]);
  const save = useSaveSetting(k, t.savedGroup);
  const changed = JSON.stringify(v) !== JSON.stringify(initial);
  return (
    <form
      className="sheet sheet-pad grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(v);
      }}
    >
      <h2 className="m-0">{(t.groups as Record<string, string>)[k]}</h2>
      {children(v, (patch) => setV((x) => ({ ...x, ...patch })))}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {sensitive ? <span className="hint">{t.sensitiveHint}</span> : null}
        <SaveButton busy={save.isPending} disabled={!changed} />
      </div>
    </form>
  );
}
