"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { contactSchema, inquirySchema } from "@velours/shared";
import { api, ApiError } from "@/lib/client-api";
import { errorText } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";

type Values = Record<string, string>;

/** Shared parts of the contact and event forms: fields, a hidden trap for bots, sending state. */
function useForm(initial: Values) {
  const { m } = useStore();
  const [v, setV] = useState<Values>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const bind = (k: string) => ({
    value: v[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((x) => ({ ...x, [k]: e.target.value })),
    "aria-invalid": errors[k] ? (true as const) : undefined,
    "aria-describedby": errors[k] ? `${k}-err` : undefined,
  });
  const send = async (path: string, body: unknown, check: () => Record<string, string>) => {
    const errs = check();
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setState("sending");
    setError(null);
    try {
      await api(path, { method: "POST", body });
      setState("sent");
    } catch (e) {
      setError(errorText(m, e instanceof ApiError ? e.code : undefined));
      setState("idle");
    }
  };
  return { v, bind, errors, state, error, send };
}

function Field({ id, label, error, children, className }: { id: string; label: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`field ${className ?? ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p className="field-error" id={`${id.split("-").pop()}-err`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Real people never see or fill this field; the API refuses any message where it has a value. */
function Trap({ bind }: { bind: ReturnType<typeof useForm>["bind"] }) {
  return (
    <div aria-hidden="true" className="sr-only">
      <label>
        Website
        <input tabIndex={-1} autoComplete="off" {...bind("website")} />
      </label>
    </div>
  );
}

function issuesToErrors(issues: { path: PropertyKey[] }[], text: (k: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0]);
    out[k] ??= text(k);
  }
  return out;
}

export function ContactForm() {
  const { m } = useStore();
  const id = useId();
  const f = useForm({ name: "", email: "", phone: "", subject: "", message: "", website: "" });
  const text = (k: string) => (k === "email" ? m.forms.invalidEmail : k === "phone" ? m.forms.invalidPhone : f.v[k] ? m.forms.tooShort : m.forms.required);
  if (f.state === "sent") return <p className="notice" role="status">{m.forms.sent}</p>;
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void f.send("/contact", f.v, () => {
          const r = contactSchema.safeParse(f.v);
          return r.success ? {} : issuesToErrors(r.error.issues, text);
        });
      }}
    >
      <Field id={`${id}-name`} label={m.forms.name} error={f.errors.name}>
        <input id={`${id}-name`} className="input" autoComplete="name" {...f.bind("name")} />
      </Field>
      <Field id={`${id}-email`} label={m.forms.email} error={f.errors.email}>
        <input id={`${id}-email`} className="input" type="email" autoComplete="email" dir="ltr" {...f.bind("email")} />
      </Field>
      <Field id={`${id}-phone`} label={`${m.forms.phone} (${m.common.optional})`} error={f.errors.phone}>
        <input id={`${id}-phone`} className="input" type="tel" autoComplete="tel" dir="ltr" {...f.bind("phone")} />
      </Field>
      <Field id={`${id}-subject`} label={m.forms.subject} error={f.errors.subject}>
        <input id={`${id}-subject`} className="input" {...f.bind("subject")} />
      </Field>
      <Field id={`${id}-message`} label={m.forms.message} error={f.errors.message} className="sm:col-span-2">
        <textarea id={`${id}-message`} className="textarea" rows={6} dir="auto" {...f.bind("message")} />
      </Field>
      <Trap bind={f.bind} />
      {f.error ? (
        <p className="field-error sm:col-span-2" role="alert">
          {f.error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary w-fit" disabled={f.state === "sending"}>
        {f.state === "sending" ? <span className="spinner" /> : null}
        {f.state === "sending" ? m.forms.sending : m.forms.send}
      </button>
    </form>
  );
}

export function InquiryForm({ kinds }: { kinds: ("WEDDING" | "EVENT" | "CORPORATE")[] }) {
  const { m } = useStore();
  const id = useId();
  const f = useForm({ kind: kinds[0]!, name: "", email: "", phone: "", eventDate: "", guests: "", budget: "", venue: "", message: "", website: "" });
  const kindName = { WEDDING: m.forms.kindWedding, EVENT: m.forms.kindEvent, CORPORATE: m.forms.kindCorporate };
  const text = (k: string) =>
    k === "email" ? m.forms.invalidEmail : k === "phone" ? m.forms.invalidPhone : k === "eventDate" ? m.errors.date_invalid! : f.v[k] ? m.forms.tooShort : m.forms.required;
  if (f.state === "sent") return <p className="notice" role="status">{m.forms.sent}</p>;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        const body = { ...f.v, guests: Number.parseInt(f.v.guests ?? "", 10) || 0 };
        void f.send("/inquiries", body, () => {
          const r = inquirySchema.safeParse(body);
          return r.success ? {} : issuesToErrors(r.error.issues, text);
        });
      }}
    >
      {kinds.length > 1 ? (
        <Field id={`${id}-kind`} label={m.forms.eventType} className="sm:col-span-2">
          <select id={`${id}-kind`} className="select" {...f.bind("kind")}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {kindName[k]}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field id={`${id}-name`} label={m.forms.name} error={f.errors.name}>
        <input id={`${id}-name`} className="input" autoComplete="name" {...f.bind("name")} />
      </Field>
      <Field id={`${id}-email`} label={m.forms.email} error={f.errors.email}>
        <input id={`${id}-email`} className="input" type="email" autoComplete="email" dir="ltr" {...f.bind("email")} />
      </Field>
      <Field id={`${id}-phone`} label={m.forms.phone} error={f.errors.phone}>
        <input id={`${id}-phone`} className="input" type="tel" autoComplete="tel" dir="ltr" {...f.bind("phone")} />
      </Field>
      <Field id={`${id}-eventDate`} label={m.forms.eventDate} error={f.errors.eventDate}>
        <input id={`${id}-eventDate`} className="input" type="date" min={today} {...f.bind("eventDate")} />
      </Field>
      <Field id={`${id}-guests`} label={m.forms.guests} error={f.errors.guests}>
        <input id={`${id}-guests`} className="input" type="number" inputMode="numeric" min={1} max={5000} {...f.bind("guests")} />
      </Field>
      <Field id={`${id}-budget`} label={m.forms.budget}>
        <input id={`${id}-budget`} className="input" {...f.bind("budget")} />
      </Field>
      <Field id={`${id}-venue`} label={m.forms.venue} className="sm:col-span-2">
        <input id={`${id}-venue`} className="input" {...f.bind("venue")} />
      </Field>
      <Field id={`${id}-message`} label={m.forms.message} error={f.errors.message} className="sm:col-span-2">
        <textarea id={`${id}-message`} className="textarea" rows={5} dir="auto" {...f.bind("message")} />
      </Field>
      <Trap bind={f.bind} />
      {f.error ? (
        <p className="field-error sm:col-span-2" role="alert">
          {f.error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary w-fit" disabled={f.state === "sending"}>
        {f.state === "sending" ? <span className="spinner" /> : null}
        {f.state === "sending" ? m.forms.sending : m.forms.send}
      </button>
    </form>
  );
}
