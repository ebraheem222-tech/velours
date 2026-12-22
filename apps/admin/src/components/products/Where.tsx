"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Spinner, toast, useErrorText } from "@/components/ui";
import { productsT } from "@/i18n/products";
import { api } from "@/lib/api";
import { useLocale, useT, useText } from "@/lib/locale";
import { APPETIZERS, categoriesFor, usualCategory, type Kind } from "@/lib/product-kinds";
import { Card, Chip, Chips } from "./parts";
import { NEW_APPETIZERS, type ProductForm } from "./useProductForm";

/** The category, offered from those this kind of product is already in. */
export function Where({ form, kind }: { form: ProductForm; kind: Kind }) {
  const t = useT(productsT);
  const text = useText();
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const { f, set, cats, loaded, prefill } = form;
  const [all, setAll] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = cats.data ?? [];
  const { first, rest } = categoriesFor(kind, rows);
  const chosen = rest.find((c) => c.id === f.categoryId);
  // The first appetizer brings its category along: it is made when the product is saved.
  const makes = kind === "appetizer" && cats.data && !rows.some((c) => c.slug === APPETIZERS.slug || (c.kinds ?? []).includes("appetizer"));

  useEffect(() => {
    if (loaded || !cats.data || f.categoryId) return;
    const usual = usualCategory(kind, rows);
    if (makes) prefill({ categoryId: NEW_APPETIZERS });
    else if (usual) prefill({ categoryId: usual.id });
  }, [cats.data]);

  const create = async () => {
    const written = name?.trim();
    if (!written || busy) return;
    setBusy(true);
    try {
      const c = await api<{ id: string }>("/admin/categories", { method: "POST", body: { name: { [locale]: written } } });
      await qc.invalidateQueries({ queryKey: ["categories"] });
      set("categoryId", c.id);
      setName(null);
    } catch (e) {
      toast(err(e), true);
    } finally {
      setBusy(false);
    }
  };
  const pick = (id: string) => set("categoryId", f.categoryId === id ? null : id);
  return (
    <Card title={t.category}>
      {cats.isLoading ? (
        <Spinner />
      ) : (
        <Chips label={t.category} hideLabel>
          {makes ? (
            <Chip on={f.categoryId === NEW_APPETIZERS} onClick={() => pick(NEW_APPETIZERS)}>
              {text(APPETIZERS.name)}
            </Chip>
          ) : null}
          {[...first, ...(all ? rest : chosen ? [chosen] : [])].map((c) => (
            <Chip key={c.id} on={f.categoryId === c.id} onClick={() => pick(c.id)}>
              {text(c.name)}
              {c.isActive ? null : <span className="muted small">({t.hidden})</span>}
            </Chip>
          ))}
          {rest.length && !all ? (
            <button type="button" className="link small px-1" onClick={() => setAll(true)}>
              {t.allCategories}
            </button>
          ) : null}
          {name === null ? (
            <button type="button" className="link small px-1" onClick={() => setName("")}>
              + {t.newCategory}
            </button>
          ) : null}
        </Chips>
      )}
      {name !== null ? (
        <div className="pf-inline">
          <input
            className="input"
            autoFocus
            value={name}
            maxLength={80}
            placeholder={t.newCategoryName}
            aria-label={t.newCategoryName}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void create();
            }}
          />
          <button type="button" className="btn" disabled={busy || !name.trim()} onClick={() => void create()}>
            {busy ? <Spinner /> : null}
            {t.addToGift}
          </button>
          <button type="button" className="btn btn-ghost" aria-label={t.clear} onClick={() => setName(null)}>
            ×
          </button>
        </div>
      ) : null}
      {!f.categoryId && cats.data ? <p className="hint m-0">{t.noCategory}</p> : null}
    </Card>
  );
}
