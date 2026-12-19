"use client";

import { ALLERGEN_NAMES, ALLERGENS, type AllergenKey, type LocalizedText } from "@velours/shared";
import { ResourcePage } from "@/components/Resource";
import { Check, LocalizedField, SelectField, TextField } from "@/components/ui";
import { catalog2 } from "@/i18n/catalog2";
import { common } from "@/i18n/common";
import { useJoin, useT, useText } from "@/lib/locale";

interface Ingredient {
  id: string;
  name: LocalizedText;
  allergens: string[];
  unit: string;
  notes: string | null;
  _count: { products: number };
}
type Form = { name: LocalizedText; allergens: string[]; unit: string; notes: string | null };

export default function IngredientsPage() {
  const t = useT(catalog2);
  const c = useT(common);
  const text = useText();
  const join = useJoin();
  return (
    <ResourcePage<Ingredient, Form>
      title={t.ingredients}
      intro={t.ingredientsIntro}
      path="/admin/ingredients"
      queryKey="ingredients"
      editPerm="products.edit"
      deletePerm="products.delete"
      deleteText={t.deleteIngredient}
      addLabel={t.addIngredient}
      rowTitle={(r) => text(r.name)}
      columns={[
        { label: c.words.name, cell: (r) => text(r.name) },
        { label: t.unit, cell: (r) => t.units[r.unit] ?? r.unit },
        { label: t.allergens, cell: (r) => <span className="small">{join(...r.allergens.map((a) => text(ALLERGEN_NAMES[a as AllergenKey]))) || "—"}</span> },
        { label: t.usedIn, cell: (r) => r._count.products, end: true },
      ]}
      blank={() => ({ name: {}, allergens: [], unit: "g", notes: null })}
      toForm={(r) => ({ name: r.name, allergens: r.allergens, unit: r.unit, notes: r.notes })}
      renderForm={(f, set, e) => (
        <>
          <LocalizedField label={c.words.name} value={f.name} onChange={(name) => set({ name })} required maxLength={80} error={e.name} />
          <SelectField label={t.unit} value={f.unit} onChange={(unit) => set({ unit })} options={Object.entries(t.units).map(([value, label]) => ({ value, label }))} />
          <fieldset className="m-0 border-0 p-0">
            <legend className="field-label mb-1">{t.allergens}</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {ALLERGENS.map((a) => (
                <Check key={a} label={text(ALLERGEN_NAMES[a])} checked={f.allergens.includes(a)} onChange={(on) => set({ allergens: on ? [...f.allergens, a] : f.allergens.filter((x) => x !== a) })} />
              ))}
            </div>
          </fieldset>
          <TextField label={t.notes} value={f.notes} onChange={(notes) => set({ notes: notes || null })} maxLength={300} />
        </>
      )}
    />
  );
}
