"use client";

import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/client-api";
import { errorText } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";
import type { PublicOrder } from "@/lib/types";
import { OrderView } from "./OrderView";

/** Finding an order by its number and email. Contact details in the answer are partly hidden. */
export function TrackForm({ pickupAddress }: { pickupAddress: string }) {
  const { m, locale } = useStore();
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<PublicOrder | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      setOrder(await api<PublicOrder>("/orders/track", { method: "POST", body: { number: number.trim(), email: email.trim() } }));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? m.order.notFound : errorText(m, err instanceof ApiError ? err.code : undefined));
    } finally {
      setBusy(false);
    }
  };

  if (order) {
    return (
      <>
        <OrderView order={order} locale={locale} m={m} pickupAddress={pickupAddress} intro={null} />
        <div className="wrap mt-8">
          <button type="button" className="link small" onClick={() => setOrder(null)}>
            {m.order.lookAgain}
          </button>
        </div>
      </>
    );
  }
  return (
    <form className="wrap grid max-w-xl gap-4 pb-16" onSubmit={submit}>
      <div className="field">
        <label htmlFor="tr-number">{m.order.number.replace("{number}", "").trim()}</label>
        <input id="tr-number" className="input uppercase" value={number} onChange={(e) => setNumber(e.target.value)} required minLength={4} maxLength={30} dir="ltr" autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="tr-email">{m.checkout.email}</label>
        <input id="tr-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required dir="ltr" autoComplete="email" />
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary w-fit" disabled={busy}>
        {busy ? <span className="spinner" /> : null}
        {m.order.trackButton}
      </button>
    </form>
  );
}
