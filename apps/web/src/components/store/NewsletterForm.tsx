"use client";

import { useId, useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { errorText } from "@/lib/fmt";
import { useStore } from "@/lib/store-context";

export function NewsletterForm({ tone = "default" }: { tone?: "default" | "inverse" }) {
  const { m, locale } = useStore();
  const id = useId();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [error, setError] = useState("");
  if (state === "done") return <p role="status">{m.home.newsletterSent}</p>;
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const website = (new FormData(e.currentTarget).get("website") as string) ?? "";
        setState("busy");
        try {
          await api("/newsletter", { method: "POST", body: { email, locale, website } });
          setState("done");
        } catch (err) {
          setError(errorText(m, err instanceof ApiError ? err.code : undefined));
          setState("error");
        }
      }}
    >
      <label htmlFor={`${id}-email`} className="sr-only">
        {m.home.newsletterEmail}
      </label>
      <div className={`newsletter-row ${tone === "inverse" ? "newsletter-inverse" : ""}`}>
        <input
          id={`${id}-email`}
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          dir="ltr"
          placeholder={m.home.newsletterEmail}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="input"
          aria-invalid={state === "error"}
          aria-describedby={`${id}-note`}
        />
        <button type="submit" className="btn btn-primary" disabled={state === "busy"}>
          {state === "busy" ? <span className="spinner" /> : null}
          {m.home.newsletterJoin}
        </button>
      </div>
      {/* Left empty by people; filled by form-filling bots. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="sr-only" aria-hidden="true" />
      <p id={`${id}-note`} className={state === "error" ? "field-error" : "small muted"}>
        {state === "error" ? error : m.home.newsletterPrivacy}
      </p>
    </form>
  );
}
