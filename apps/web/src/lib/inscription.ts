"use client";

import { useSyncExternalStore } from "react";

/*
 * What the visitor is writing for the cake on the product page. The box where it is typed (BuyBox)
 * and the picture it appears on (Gallery) are apart, so it is kept here, per product.
 */

const texts = new Map<string, string>();
const listeners = new Set<() => void>();

export function setInscription(productId: string, text: string) {
  if ((texts.get(productId) ?? "") === text) return;
  if (text) texts.set(productId, text);
  else texts.delete(productId);
  for (const l of listeners) l();
}

/** The message for this cake as it is being typed; empty when there is none. */
export function useInscription(productId: string): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => texts.get(productId) ?? "",
    () => "",
  );
}
