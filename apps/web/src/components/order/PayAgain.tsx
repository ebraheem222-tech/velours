"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { errorText } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";

/** Starts a new payment for an unpaid order and sends the visitor to the payment page. */
export function PayAgain({ number, token, label }: { number: string; token?: string; label: string }) {
  const { m } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-2">
      <button
        type="button"
        className="btn btn-primary w-fit"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ redirectUrl: string | null; error: string | null }>(`/orders/${encodeURIComponent(number)}/pay`, { method: "POST", body: { t: token } });
            if (r.redirectUrl) window.location.assign(r.redirectUrl);
            else {
              setError(errorText(m, "payment_unavailable"));
              setBusy(false);
            }
          } catch (e) {
            setError(errorText(m, e instanceof ApiError ? e.code : undefined));
            setBusy(false);
          }
        }}
      >
        {busy ? <span className="spinner" /> : null}
        {label}
      </button>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
