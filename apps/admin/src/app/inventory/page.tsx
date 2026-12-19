"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { Drawer, Empty, ErrorBox, Loading, NumberField, PageHead, SaveButton, SelectField, Tag, TextField, toast, useCan, useErrorText } from "@/components/ui";
import { catalog2 } from "@/i18n/catalog2";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useLocale, useT, useText } from "@/lib/locale";

interface Inventory {
  products: { id: string; name: LocalizedText; slug: string; stockQty: number | null; status: string; variants: { id: string; name: LocalizedText; stockQty: number | null }[] }[];
  movements: { id: string; productId: string; variantId: string | null; delta: number; reason: string; note: string | null; createdAt: string; product: { name: LocalizedText } }[];
}
const LOW = 3;

export default function InventoryPage() {
  const t = useT(catalog2);
  const c = useT(common);
  const text = useText();
  const locale = useLocale();
  const can = useCan();
  const qc = useQueryClient();
  const err = useErrorText();
  const q = useQuery({ queryKey: ["inventory"], queryFn: () => api<Inventory>("/admin/inventory") });
  const [target, setTarget] = useState<{ productId: string; variantId: string | null; label: string } | null>(null);
  const [delta, setDelta] = useState<number | null>(null);
  const [reason, setReason] = useState("RESTOCK");
  const [note, setNote] = useState("");
  const adjust = useMutation({
    mutationFn: () => api("/admin/inventory/adjust", { method: "POST", body: { productId: target!.productId, variantId: target!.variantId, delta, reason, note: note.trim() || undefined } }),
    onSuccess: () => {
      toast(t.adjusted);
      setTarget(null);
      void qc.invalidateQueries({ queryKey: ["inventory"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(err(e), true),
  });
  const rows = (q.data?.products ?? []).flatMap((p) =>
    p.variants.length
      ? p.variants.map((v) => ({ key: v.id, productId: p.id, variantId: v.id as string | null, name: `${text(p.name)}, ${text(v.name)}`, qty: v.stockQty ?? 0 }))
      : [{ key: p.id, productId: p.id, variantId: null as string | null, name: text(p.name), qty: p.stockQty ?? 0 }],
  );
  return (
    <>
      <PageHead title={t.inventory} intro={t.inventoryIntro} />
      {q.isLoading ? (
        <Loading h={300} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="sheet">
            {rows.length ? (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>{c.words.name}</th>
                      <th className="end">{t.inStock}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key}>
                        <td>{r.name}</td>
                        <td className="end num">
                          {r.qty <= LOW ? <Tag tone={r.qty === 0 ? "bad" : "warn"}>{r.qty}</Tag> : r.qty}
                        </td>
                        <td className="end">
                          {can("inventory.edit") ? (
                            <button
                              type="button"
                              className="btn btn-small"
                              onClick={() => {
                                setTarget({ productId: r.productId, variantId: r.variantId, label: r.name });
                                setDelta(null);
                                setReason("RESTOCK");
                                setNote("");
                              }}
                            >
                              {t.adjust}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>{t.noStocked}</Empty>
            )}
          </section>
          <section className="sheet sheet-pad">
            <h2>{t.movements}</h2>
            {q.data?.movements.length ? (
              <ul className="small m-0 grid list-none gap-2 p-0">
                {q.data.movements.map((m) => (
                  <li key={m.id} className="flex justify-between gap-3">
                    <span>
                      {text(m.product.name)}
                      <span className="tiny muted block">
                        {dateTime(m.createdAt, locale)}, {t.reasons[m.reason] ?? m.reason}
                        {m.note ? `: ${m.note}` : ""}
                      </span>
                    </span>
                    <span className="num" dir="ltr">
                      {m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small m-0">{c.words.empty}</p>
            )}
          </section>
        </div>
      )}
      {target ? (
        <Drawer
          title={`${t.adjust}: ${target.label}`}
          onClose={() => setTarget(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setTarget(null)}>
                {c.actions.cancel}
              </button>
              <SaveButton busy={adjust.isPending} form="adjust-form" disabled={!delta} />
            </>
          }
        >
          <form
            id="adjust-form"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (delta) adjust.mutate();
            }}
          >
            <NumberField label={t.change} value={delta} nullable min={-10000} max={10000} onChange={setDelta} hint={t.changeHint} />
            <SelectField
              label={t.reason}
              value={reason}
              onChange={setReason}
              options={[
                { value: "RESTOCK", label: t.reasons.RESTOCK! },
                { value: "ADJUSTMENT", label: t.reasons.ADJUSTMENT! },
              ]}
            />
            <TextField label={t.note} value={note} onChange={setNote} maxLength={200} />
          </form>
        </Drawer>
      ) : null}
    </>
  );
}
