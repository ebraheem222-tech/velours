import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatMoney, isLocale } from "@velours/shared";
import { SandboxPay } from "@/components/order/SandboxPay";
import { fmt } from "@/lib/fmt";
import { getMessages } from "@/lib/server-messages";
import { apiFind } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string; paymentId: string }> };
type SandboxPayment = { paymentId: string; status: string; amountMinor: number; orderNumber: string; cancelUrl: string };

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Stands in for a payment provider's hosted page while the store runs in test mode. */
export default async function SandboxPayPage({ params }: Props) {
  const { locale, paymentId } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const p = await apiFind<SandboxPayment>(`/api/v1/payments/sandbox/${encodeURIComponent(paymentId)}`, { locale, session: true });
  return (
    <div className="wrap grid min-h-[60vh] place-items-center py-16">
      <div className="sandbox-card">
        <p className="tag tag-accent w-fit">{m.checkout.testMode}</p>
        <h1 className="display t-2 mt-5">{m.sandbox.title}</h1>
        {!p ? (
          <p className="mt-4">{m.sandbox.notAvailable}</p>
        ) : (
          <>
            <p className="muted mt-3">{m.sandbox.explain}</p>
            <dl className="mt-8 grid gap-2">
              <div className="flex justify-between gap-4">
                <dt className="muted">{fmt(m.order.number, { number: "" }).trim()}</dt>
                <dd className="num">{p.orderNumber}</dd>
              </div>
              <div className="flex justify-between gap-4 text-xl">
                <dt>{m.sandbox.amount}</dt>
                <dd className="num font-medium">{formatMoney(p.amountMinor, "ILS", locale)}</dd>
              </div>
            </dl>
            <div className="mt-8">{p.status === "CREATED" ? <SandboxPay paymentId={p.paymentId} cancelUrl={p.cancelUrl} /> : <p className="notice">{m.errors.already_paid}</p>}</div>
          </>
        )}
      </div>
    </div>
  );
}
