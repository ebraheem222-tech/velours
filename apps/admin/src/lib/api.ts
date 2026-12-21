"use client";

/**
 * Calls to the API from the admin. A 401 sends staff back to the sign-in screen; a sensitive action
 * the API wants re-confirmed opens the password dialog and is retried once confirmed.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string; code?: string }[],
  ) {
    super(message);
  }
}

type Listener = () => void;
let confirmRequest: { resolve: (ok: boolean) => void } | null = null;
const listeners = new Set<Listener>();
let signedOutHandler: (() => void) | null = null;

export const confirmBus = {
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  pending: () => confirmRequest !== null,
  ask(): Promise<boolean> {
    if (confirmRequest) confirmRequest.resolve(false);
    return new Promise((resolve) => {
      confirmRequest = { resolve };
      listeners.forEach((l) => l());
    });
  },
  answer(ok: boolean) {
    confirmRequest?.resolve(ok);
    confirmRequest = null;
    listeners.forEach((l) => l());
  },
};

export function onSignedOut(fn: () => void) {
  signedOutHandler = fn;
}

export interface CallInit {
  method?: string;
  body?: unknown;
  form?: FormData;
  idempotencyKey?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
}

export function withQuery(path: string, query?: CallInit["query"]): string {
  if (!query) return path;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}${path.includes("?") ? "&" : "?"}${s}` : path;
}

async function once<T>(path: string, init: CallInit): Promise<T> {
  const headers: Record<string, string> = { "X-Velours": "1", accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(withQuery(`/api/v1${path}`, init.query), {
    method: init.method ?? "GET",
    headers,
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    credentials: "same-origin",
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string; details?: { path: string; message: string }[] } } | null;
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? "error", e?.message ?? res.statusText, e?.details);
  }
  return data as T;
}

export async function api<T>(path: string, init: CallInit = {}): Promise<T> {
  try {
    return await once<T>(path, init);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && path !== "/admin/auth/login") signedOutHandler?.();
    if (e instanceof ApiError && e.code === "confirm_password") {
      if (await confirmBus.ask()) return once<T>(path, init);
    }
    throw e;
  }
}

export function newKey(): string {
  // randomUUID exists only on https and localhost; a phone trying the store by its network address
  // has neither.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Downloads a file the API produces (e.g. a CSV), asking for the password first when the API wants it. */
export async function download(path: string, filename: string): Promise<void> {
  const get = () => fetch(`/api/v1${path}`, { headers: { "X-Velours": "1" }, credentials: "same-origin", cache: "no-store" });
  let res = await get();
  if (res.status === 403) {
    const data = (await res.clone().json().catch(() => null)) as { error?: { code: string } } | null;
    if (data?.error?.code === "confirm_password" && (await confirmBus.ask())) res = await get();
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
    if (res.status === 401) signedOutHandler?.();
    throw new ApiError(res.status, data?.error?.code ?? "error", data?.error?.message ?? res.statusText);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
