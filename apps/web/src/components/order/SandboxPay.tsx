"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { errorText } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";

/** The test gateway's buttons. Each choice goes through the same signed webhook as a real payment. */
export function SandboxPay({ paymentId, cancelUrl }: { paymentId: string; cancelUrl: string }) {
  const { m } = useStore();
  const [busy, setBusy] = useState<"succeeded" | "failed" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finish = async (outcome: "succeeded" | "failed") => {
    setBusy(outcome);
    setError(null);
    try {
      const r = await api<{ redirectUrl: string }>(`/payments/sandbox/${paymentId}/complete`, { method: "POST", body: { outcome } });
      window.location.assign(r.redirectUrl);
    } catch (e) {
      setError(errorText(m, e instanceof ApiError ? e.code : undefined));
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-3">
      <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => finish("succeeded")}>
        {busy === "succeeded" ? <span className="spinner" /> : null}
        {m.sandbox.succeed}
      </button>
      <button type="button" className="btn btn-quiet" disabled={Boolean(busy)} onClick={() => finish("failed")}>
        {busy === "failed" ? <span className="spinner" /> : null}
        {m.sandbox.fail}
      </button>
      <a href={cancelUrl} className="link small justify-self-center mt-2">
        {m.sandbox.cancel}
      </a>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
