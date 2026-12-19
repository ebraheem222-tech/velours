"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ALLERGEN_NAMES, ALLERGENS, BUILDER_GROUPS, type LocalizedText } from "@velours/shared";
import { ResourcePage } from "@/components/Resource";
import { Check, LocalizedField, MoneyField, NumberField, SelectField, Tag, TextField } from "@/components/ui";
import { catalog2 } from "@/i18n/catalog2";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { useLocale, useT, useText } from "@/lib/locale";

interface BuilderOption {
  id: string;
  group: string;
  key: string;
  name: LocalizedText;
  description: LocalizedText | null;
  active: boolean;
  sortOrder: number;
  priceMinor: number;
  perServingMinor: number;
  perTierMinor: number;
  leadTimeHours: number;
  capacityUnits: number;
  allergens: string[];
  color: string | null;
  render: Record<string, string | number | boolean> | null;
  rules: { minTiers?: number; maxTiers?: number; shapes?: string[]; excludes?: string[] } | null;
  size: { diameterCm: number; servings: number } | null;
}
type Form = Omit<BuilderOption, "id">;

export default function BuilderOptionsPage() {
  const t = useT(catalog2);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const [group, setGroup] = useState("");
  const all = useQuery({ queryKey: ["builder-options"], queryFn: () => api<BuilderOption[]>("/admin/builder/options") });
  const shapes = (all.data ?? []).filter((o) => o.group === "shape");
  return (
    <ResourcePage<BuilderOption, Form>
      title={t.builder}
      intro={t.builderIntro}
      path="/admin/builder/options"
      queryKey="builder-options"
      select={(d) => (d as BuilderOption[]).filter((o) => !group || o.group === group)}
      editPerm="builder.edit"
      deletePerm="builder.edit"
      deleteText={t.deleteOption}
      addLabel={t.addOption}
      rowTitle={(r) => text(r.name)}
      wide
      before={
        <div className="tabs" role="tablist" aria-label={t.group}>
          <button type="button" role="tab" aria-selected={!group} onClick={() => setGroup("")}>
            {c.actions.all}
          </button>
          {BUILDER_GROUPS.map((g) => (
            <button key={g} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)}>
              {t.groups[g]}
            </button>
          ))}
        </div>
      }
      columns={[
        {
          label: c.words.name,
          cell: (r) => (
            <span className="inline-flex items-center gap-2">
              {r.color ? <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 999, background: r.color, border: "1px solid rgb(0 0 0 / 0.15)" }} /> : null}
              {text(r.name)}
            </span>
          ),
        },
        { label: t.group, cell: (r) => t.groups[r.group] ?? r.group },
        {
          label: t.price,
          end: true,
          cell: (r) =>
            [r.priceMinor ? money(r.priceMinor, locale) : "", r.perServingMinor ? `+${money(r.perServingMinor, locale)} / ${t.perServing}` : "", r.perTierMinor ? `+${money(r.perTierMinor, locale)} / ${t.perTier}` : ""]
              .filter(Boolean)
              .join(" ") || "—",
        },
        { label: c.words.status, cell: (r) => <Tag tone={r.active ? "ok" : undefined}>{r.active ? c.words.active : c.words.inactive}</Tag> },
      ]}
      blank={() => ({
        group: group || "sponge",
        key: "",
        name: {},
        description: null,
        active: true,
        sortOrder: 0,
        priceMinor: 0,
        perServingMinor: 0,
        perTierMinor: 0,
        leadTimeHours: 0,
        capacityUnits: 0,
        allergens: [],
        color: null,
        render: null,
        rules: null,
        size: null,
      })}
      toForm={({ id: _id, ...r }) => r}
      toBody={(f) => ({ ...f, size: f.group === "size" ? (f.size ?? { diameterCm: 20, servings: 12 }) : null })}
      renderForm={(f, set, e) => {
        const rules = f.rules ?? {};
        const setRules = (patch: Partial<NonNullable<Form["rules"]>>) => {
          const next = Object.fromEntries(Object.entries({ ...rules, ...patch }).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)));
          set({ rules: Object.keys(next).length ? next : null });
        };
        const others = (all.data ?? []).filter((o) => o.key !== f.key && o.group !== f.group && o.group !== "size");
        return (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label={t.group} value={f.group} onChange={(g) => set({ group: g })} options={BUILDER_GROUPS.map((g) => ({ value: g, label: t.groups[g] ?? g }))} />
              <TextField label={t.key} value={f.key} dir="ltr" onChange={(key) => set({ key: key.toLowerCase() })} hint={t.keyHint} error={e.key} />
            </div>
            <LocalizedField label={c.words.name} value={f.name} onChange={(name) => set({ name })} required maxLength={80} error={e.name} />
            <LocalizedField label={t.description} value={f.description} onChange={(description) => set({ description })} maxLength={300} />
            <div className="grid gap-4 sm:grid-cols-3">
              <MoneyField label={t.price} value={f.priceMinor} onChange={(v) => set({ priceMinor: v ?? 0 })} />
              <MoneyField label={t.perServing} value={f.perServingMinor} onChange={(v) => set({ perServingMinor: v ?? 0 })} />
              <MoneyField label={t.perTier} value={f.perTierMinor} onChange={(v) => set({ perTierMinor: v ?? 0 })} />
              <NumberField label={t.leadTime} value={f.leadTimeHours} min={0} onChange={(v) => set({ leadTimeHours: v ?? 0 })} />
              <NumberField label={t.kitchenUnits} value={f.capacityUnits} min={0} max={100} onChange={(v) => set({ capacityUnits: v ?? 0 })} />
              <NumberField label={c.words.sortOrder} value={f.sortOrder} onChange={(v) => set({ sortOrder: v ?? 0 })} />
            </div>
            {f.group === "size" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField label={t.diameter} value={f.size?.diameterCm ?? 20} min={5} max={80} onChange={(v) => set({ size: { servings: f.size?.servings ?? 12, diameterCm: v ?? 20 } })} />
                <NumberField label={t.servings} value={f.size?.servings ?? 12} min={1} max={500} onChange={(v) => set({ size: { diameterCm: f.size?.diameterCm ?? 20, servings: v ?? 1 } })} />
              </div>
            ) : null}
            <div className="flex flex-wrap items-end gap-4">
              <Check label={t.colour} checked={Boolean(f.color)} onChange={(on) => set({ color: on ? (f.color ?? "#c9a35e") : null })} />
              {f.color ? <input type="color" aria-label={t.colour} className="input" style={{ width: 64, padding: 2 }} value={f.color} onChange={(ev) => set({ color: ev.target.value })} /> : null}
              <Check label={c.words.active} checked={f.active} onChange={(active) => set({ active })} />
            </div>
            <fieldset className="m-0 border-0 p-0">
              <legend className="field-label mb-1">{t.allergens}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {ALLERGENS.map((a) => (
                  <Check key={a} label={text(ALLERGEN_NAMES[a])} checked={f.allergens.includes(a)} onChange={(on) => set({ allergens: on ? [...f.allergens, a] : f.allergens.filter((x) => x !== a) })} />
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label={t.minTiers} value={rules.minTiers ?? null} nullable min={1} max={6} hint={t.rulesHint} onChange={(v) => setRules({ minTiers: v ?? undefined })} />
              <NumberField label={t.maxTiers} value={rules.maxTiers ?? null} nullable min={1} max={6} onChange={(v) => setRules({ maxTiers: v ?? undefined })} />
            </div>
            {f.group !== "shape" && shapes.length ? (
              <fieldset className="m-0 border-0 p-0">
                <legend className="field-label mb-1">{t.shapesOnly}</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {shapes.map((s) => (
                    <Check
                      key={s.key}
                      label={text(s.name)}
                      checked={(rules.shapes ?? []).includes(s.key)}
                      onChange={(on) => setRules({ shapes: on ? [...(rules.shapes ?? []), s.key] : (rules.shapes ?? []).filter((x) => x !== s.key) })}
                    />
                  ))}
                </div>
                <p className="hint mt-1">{t.rulesHint}</p>
              </fieldset>
            ) : null}
            <fieldset className="m-0 border-0 p-0">
              <legend className="field-label mb-1">{t.excludes}</legend>
              <div className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {others.map((o) => (
                  <Check
                    key={o.id}
                    label={
                      <>
                        {text(o.name)} <span className="tiny muted">({t.groups[o.group]})</span>
                      </>
                    }
                    checked={(rules.excludes ?? []).includes(o.key)}
                    onChange={(on) => setRules({ excludes: on ? [...(rules.excludes ?? []), o.key] : (rules.excludes ?? []).filter((x) => x !== o.key) })}
                  />
                ))}
              </div>
            </fieldset>
          </>
        );
      }}
    />
  );
}
