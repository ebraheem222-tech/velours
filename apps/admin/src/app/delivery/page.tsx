"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { HoursSettings, LocalizedText } from "@velours/shared";
import { ResourcePage } from "@/components/Resource";
import { Check, ErrorBox, Loading, LocalizedField, MoneyField, NumberField, PageHead, SaveButton, SelectField, Tag, TextField } from "@/components/ui";
import { common } from "@/i18n/common";
import { settingsT } from "@/i18n/settings";
import { money } from "@/lib/format";
import { fmt, useJoin, useLocale, useT, useText } from "@/lib/locale";
import { useSaveSetting, useSettings } from "@/lib/settings";

interface Zone {
  id: string;
  name: LocalizedText;
  cities: string[];
  feeMinor: number;
  freeOverMinor: number | null;
  minOrderMinor: number;
  extraLeadHours: number;
  isActive: boolean;
  sortOrder: number;
}
type ZoneForm = Omit<Zone, "id" | "cities"> & { citiesText: string };
interface Slot {
  id: string;
  key: string;
  label: LocalizedText;
  start: string;
  end: string;
  fulfillment: "DELIVERY" | "PICKUP" | "BOTH";
  maxOrders: number | null;
  weekdays: number[];
  isActive: boolean;
  sortOrder: number;
}
type SlotForm = Omit<Slot, "id">;

type Tab = "zones" | "times" | "hours";

export default function DeliveryPage() {
  const t = useT(settingsT);
  const [tab, setTab] = useState<Tab>("zones");
  const tabs = (
    <div className="tabs" role="tablist">
      {(["zones", "times", "hours"] as const).map((k) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
          {t.tabs[k]}
        </button>
      ))}
    </div>
  );
  return tab === "zones" ? <Zones tabs={tabs} /> : tab === "times" ? <Times tabs={tabs} /> : <Hours tabs={tabs} />;
}

function Zones({ tabs }: { tabs: ReactNode }) {
  const t = useT(settingsT);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const sep = locale === "ar" ? "، " : ", ";
  return (
    <ResourcePage<Zone, ZoneForm>
      title={t.delivery}
      intro={t.deliveryIntro}
      before={tabs}
      path="/admin/zones"
      queryKey="zones"
      editPerm="delivery.edit"
      deletePerm="delivery.edit"
      deleteText={t.deleteZone}
      addLabel={t.addZone}
      rowTitle={(r) => text(r.name)}
      columns={[
        { label: c.words.name, cell: (r) => text(r.name) },
        {
          label: t.cities,
          cell: (r) => (
            <span className="small">
              {r.cities.slice(0, 4).map((city, i) => (
                <span key={i}>
                  {i ? sep : ""}
                  <bdi>{city}</bdi>
                </span>
              ))}
              {r.cities.length > 4 ? <span className="muted"> {fmt(t.moreN, { n: r.cities.length - 4 })}</span> : null}
            </span>
          ),
        },
        { label: t.fee, end: true, cell: (r) => money(r.feeMinor, locale) },
        { label: t.freeOver, end: true, cell: (r) => (r.freeOverMinor !== null ? money(r.freeOverMinor, locale) : "—") },
        { label: c.words.status, cell: (r) => <Tag tone={r.isActive ? "ok" : undefined}>{r.isActive ? c.words.active : c.words.inactive}</Tag> },
      ]}
      blank={() => ({ name: {}, citiesText: "", feeMinor: 2500, freeOverMinor: null, minOrderMinor: 0, extraLeadHours: 0, isActive: true, sortOrder: 0 })}
      toForm={({ id: _id, cities, ...r }) => ({ ...r, citiesText: cities.join("\n") })}
      toBody={({ citiesText, ...f }) => ({
        ...f,
        cities: citiesText
          .split(/[\n,،]/)
          .map((s) => s.trim())
          .filter(Boolean),
      })}
      renderForm={(f, set, e) => (
        <>
          <LocalizedField label={c.words.name} value={f.name} onChange={(name) => set({ name })} maxLength={80} />
          <TextField label={t.cities} value={f.citiesText} multiline rows={6} className="per-line" onChange={(citiesText) => set({ citiesText })} hint={t.citiesHint} error={e.cities} />
          <div className="grid gap-4 sm:grid-cols-2">
            <MoneyField label={t.fee} value={f.feeMinor} onChange={(v) => set({ feeMinor: v ?? 0 })} />
            <MoneyField label={t.freeOver} value={f.freeOverMinor} nullable onChange={(v) => set({ freeOverMinor: v })} hint={t.freeOverHint} />
            <MoneyField label={t.minOrder} value={f.minOrderMinor} onChange={(v) => set({ minOrderMinor: v ?? 0 })} />
            <NumberField label={t.extraLead} value={f.extraLeadHours} min={0} max={240} onChange={(v) => set({ extraLeadHours: v ?? 0 })} hint={t.extraLeadHint} />
            <NumberField label={c.words.sortOrder} value={f.sortOrder} onChange={(v) => set({ sortOrder: v ?? 0 })} />
          </div>
          <Check label={c.words.active} checked={f.isActive} onChange={(isActive) => set({ isActive })} />
        </>
      )}
    />
  );
}

function Times({ tabs }: { tabs: ReactNode }) {
  const t = useT(settingsT);
  const c = useT(common);
  const text = useText();
  const join = useJoin();
  const forName = { BOTH: t.both, DELIVERY: t.deliveryOnly, PICKUP: t.pickupOnly };
  return (
    <ResourcePage<Slot, SlotForm>
      title={t.delivery}
      intro={t.deliveryIntro}
      before={tabs}
      path="/admin/slots"
      queryKey="slots"
      editPerm="delivery.edit"
      deletePerm="delivery.edit"
      deleteText={t.deleteTime}
      addLabel={t.addTime}
      rowTitle={(r) => text(r.label)}
      columns={[
        { label: t.label, cell: (r) => text(r.label) },
        { label: `${t.start} / ${t.end}`, cell: (r) => <span className="num">{`${r.start}–${r.end}`}</span> },
        { label: t.forWhat, cell: (r) => forName[r.fulfillment] },
        { label: t.weekdays, cell: (r) => <span className="small">{r.weekdays.length === 7 ? c.actions.all : join(...r.weekdays.map((d) => t.days[d]))}</span> },
        { label: c.words.status, cell: (r) => <Tag tone={r.isActive ? "ok" : undefined}>{r.isActive ? c.words.active : c.words.inactive}</Tag> },
      ]}
      blank={() => ({ key: "", label: {}, start: "09:00", end: "12:00", fulfillment: "BOTH", maxOrders: null, weekdays: [0, 1, 2, 3, 4, 5], isActive: true, sortOrder: 0 })}
      toForm={({ id: _id, ...r }) => r}
      renderForm={(f, set, e) => (
        <>
          <LocalizedField label={t.label} value={f.label} onChange={(label) => set({ label })} maxLength={60} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t.key} value={f.key} dir="ltr" onChange={(key) => set({ key: key.toLowerCase() })} hint={t.keyHint} error={e.key} />
            <SelectField
              label={t.forWhat}
              value={f.fulfillment}
              onChange={(fulfillment) => set({ fulfillment })}
              options={(["BOTH", "DELIVERY", "PICKUP"] as const).map((k) => ({ value: k, label: forName[k] }))}
            />
            <TextField label={t.start} type="time" value={f.start} onChange={(start) => set({ start })} error={e.start} />
            <TextField label={t.end} type="time" value={f.end} onChange={(end) => set({ end })} error={e.end} />
            <NumberField label={t.maxOrders} value={f.maxOrders} nullable min={1} onChange={(maxOrders) => set({ maxOrders })} hint={t.maxOrdersHint} />
            <NumberField label={c.words.sortOrder} value={f.sortOrder} onChange={(v) => set({ sortOrder: v ?? 0 })} />
          </div>
          <fieldset className="m-0 border-0 p-0">
            <legend className="field-label mb-1">{t.weekdays}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {t.days.map((d, i) => (
                <Check
                  key={i}
                  label={d}
                  checked={f.weekdays.includes(i)}
                  onChange={(on) => set({ weekdays: on ? [...f.weekdays, i].sort() : f.weekdays.filter((x) => x !== i) })}
                />
              ))}
            </div>
            {e.weekdays ? <p className="err">{e.weekdays}</p> : null}
          </fieldset>
          <Check label={c.words.active} checked={f.isActive} onChange={(isActive) => set({ isActive })} />
        </>
      )}
    />
  );
}

function Hours({ tabs }: { tabs: ReactNode }) {
  const t = useT(settingsT);
  const q = useSettings();
  const save = useSaveSetting("hours", t.hoursSaved);
  const [h, setH] = useState<HoursSettings | null>(null);
  useEffect(() => {
    if (q.data?.settings.hours) setH(q.data.settings.hours);
  }, [q.data]);
  const caps = h?.capacityByWeekday ?? Array<number | null>(7).fill(null);
  return (
    <>
      <PageHead title={t.delivery} intro={t.deliveryIntro} />
      {tabs}
      {q.isLoading || !h ? (
        q.error ? (
          <ErrorBox error={q.error} />
        ) : (
          <Loading h={400} />
        )
      ) : (
        <form
          className="sheet sheet-pad grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(h);
          }}
        >
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th />
                  <th>{t.open}</th>
                  <th>{t.close}</th>
                  <th>{t.closedDay}</th>
                  <th>{t.capacity}</th>
                </tr>
              </thead>
              <tbody>
                {h.weekly.map((w, i) => (
                  <tr key={w.weekday}>
                    <td className="font-medium">{t.days[w.weekday]}</td>
                    <td>
                      <input
                        type="time"
                        className="input"
                        aria-label={`${t.days[w.weekday]} ${t.open}`}
                        disabled={w.closed}
                        value={w.open}
                        onChange={(e) => setH({ ...h, weekly: h.weekly.map((x, k) => (k === i ? { ...x, open: e.target.value } : x)) })}
                      />
                    </td>
                    <td>
                      <input
                        type="time"
                        className="input"
                        aria-label={`${t.days[w.weekday]} ${t.close}`}
                        disabled={w.closed}
                        value={w.close}
                        onChange={(e) => setH({ ...h, weekly: h.weekly.map((x, k) => (k === i ? { ...x, close: e.target.value } : x)) })}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${t.days[w.weekday]} ${t.closedDay}`}
                        checked={w.closed}
                        style={{ accentColor: "var(--a-ink)", width: "1.05rem", height: "1.05rem" }}
                        onChange={(e) => setH({ ...h, weekly: h.weekly.map((x, k) => (k === i ? { ...x, closed: e.target.checked } : x)) })}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        className="input num"
                        style={{ maxWidth: "7rem" }}
                        dir="ltr"
                        aria-label={`${t.days[w.weekday]} ${t.capacity}`}
                        placeholder={String(h.defaultCapacityUnits)}
                        disabled={w.closed}
                        value={caps[w.weekday] ?? ""}
                        onChange={(e) => {
                          const next = [...caps];
                          next[w.weekday] = e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value)));
                          setH({ ...h, capacityByWeekday: next.every((x) => x === null) ? null : next });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <NumberField label={t.defaultCapacity} value={h.defaultCapacityUnits} min={0} onChange={(v) => setH({ ...h, defaultCapacityUnits: v ?? 0 })} hint={t.defaultCapacityHint} />
            <NumberField label={t.window} value={h.bookingWindowDays} min={1} max={365} onChange={(v) => setH({ ...h, bookingWindowDays: v ?? 60 })} />
          </div>
          <LocalizedField label={t.pickupAddress} value={h.pickupAddress} onChange={(pickupAddress) => setH({ ...h, pickupAddress })} multiline rows={2} maxLength={300} />
          <div className="flex justify-end">
            <SaveButton busy={save.isPending} />
          </div>
        </form>
      )}
    </>
  );
}

