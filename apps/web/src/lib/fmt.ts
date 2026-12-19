import type { Messages } from "./messages";

/** Fills {name} placeholders. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Message for an API error code, falling back to the generic error. */
export function errorText(m: { errors: Record<string, string>; common: { error: string } }, code: string | undefined): string {
  return (code && m.errors[code]) || m.common.error;
}

/** Why a day can't be chosen, in a word or two. */
export function dayReason(reason: string | null | undefined, m: Messages): string {
  if (reason === "lead_time") return m.checkout.tooSoon;
  if (reason === "full" || reason === "no_capacity") return m.checkout.full;
  return m.common.closed;
}
