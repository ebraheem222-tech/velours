"use client";

import { create } from "zustand";
import type { Arrival } from "./basket";

interface Toast {
  id: number;
  text: string;
  tone: "ok" | "error";
  action?: { label: string; href: string };
}

interface UiState {
  cartOpen: boolean;
  searchOpen: boolean;
  menuOpen: boolean;
  quickView: string | null;
  /** A cake on its way into the small basket (lib/basket.ts), and the bag's line that something was put in last. */
  arrival: Arrival | null;
  lastAdded: string | null;
  toasts: Toast[];
  set: (s: Partial<Pick<UiState, "cartOpen" | "searchOpen" | "menuOpen" | "quickView" | "arrival" | "lastAdded">>) => void;
  toast: (t: Omit<Toast, "id">) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useUi = create<UiState>((set) => ({
  cartOpen: false,
  searchOpen: false,
  menuOpen: false,
  quickView: null,
  arrival: null,
  lastAdded: null,
  toasts: [],
  set: (s) => set(s),
  toast: (t) => {
    const id = ++seq;
    set((st) => ({ toasts: [...st.toasts.slice(-2), { ...t, id }] }));
    setTimeout(() => set((st) => ({ toasts: st.toasts.filter((x) => x.id !== id) })), 4500);
  },
  dismiss: (id) => set((st) => ({ toasts: st.toasts.filter((x) => x.id !== id) })),
}));

const RECENT_KEY = "vl_recent_searches";

export function recentSearches(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberSearch(q: string) {
  const term = q.trim();
  if (term.length < 2) return;
  try {
    const list = [term, ...recentSearches().filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // storage unavailable (private mode): recent searches are simply not kept
  }
}

export function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    // ignore
  }
}
