"use client";

/** Browser calls to the API through this site's own /api/v1 path. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; idempotencyKey?: string; form?: FormData; locale?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = { "X-Velours": "1", accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  if (init.locale) headers["x-locale"] = init.locale;
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    credentials: "same-origin",
    // Someone who adds a cake and leaves the page at once must still find it in the bag.
    keepalive: init.method !== undefined && init.method !== "GET" && !init.form && JSON.stringify(init.body ?? "").length < 30_000,
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as (T & { error?: never }) | { error: { code: string; message: string; details?: { path: string; message: string }[] } } | null;
  if (!res.ok) {
    const err = (data as { error?: { code: string; message: string; details?: { path: string; message: string }[] } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? "error", err?.message ?? res.statusText, err?.details);
  }
  return data as T;
}

export function newIdempotencyKey(): string {
  // randomUUID exists only on https and localhost; a phone trying the store by its network address
  // has neither.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Goes to a payment page or back to the store. A store that runs on a computer gives its own pages
 * the address "localhost", which on a phone means the phone itself: such links stay on the address
 * the visitor is using.
 */
export function goTo(address: string) {
  const url = new URL(address, window.location.href);
  window.location.assign(url.hostname === "localhost" ? `${url.pathname}${url.search}${url.hash}` : address);
}
