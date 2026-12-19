"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { useStore } from "@/lib/store-context";

/** Confirms or ends a newsletter subscription from the link in the email. Runs only in a browser. */
export function NewsletterLink() {
  const { m, href } = useStore();
  const sp = useSearchParams();
  const confirm = sp.get("confirm");
  const leave = sp.get("leave");
  const email = sp.get("e") ?? "";
  const [state, setState] = useState<"working" | "confirmed" | "left" | "invalid">(confirm || leave ? "working" : "invalid");
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current || !(confirm || leave) || !email) return;
    sent.current = true;
    api(confirm ? "/newsletter/confirm" : "/newsletter/unsubscribe", { method: "POST", body: { email, token: confirm ?? leave } })
      .then(() => setState(confirm ? "confirmed" : "left"))
      .catch(() => setState("invalid"));
  }, [confirm, leave, email]);
  const text = { working: m.newsletter.confirming, confirmed: m.newsletter.confirmed, left: m.newsletter.left, invalid: m.newsletter.invalid }[state];
  return (
    <div className="wrap empty-state min-h-[40svh] content-center text-center">
      <p className="lede" role="status">
        {state === "working" ? <span className="spinner me-3" /> : null}
        {text}
      </p>
      {state !== "working" ? (
        <Link href={href("/")} className="btn btn-quiet mt-8">
          {m.notFound.home}
        </Link>
      ) : null}
    </div>
  );
}
