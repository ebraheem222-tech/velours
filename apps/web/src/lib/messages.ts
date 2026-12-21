import type { Locale } from "@velours/shared";
import { STORE_TEXT, type StoreText } from "@velours/shared/store-text";

/*
 * Interface text of the storefront. The built-in wording lives in @velours/shared/store-text (the
 * admin lists it too); the bakery's own wording is laid over it by getMessages() in
 * server-messages.ts, which pages use.
 */
export type Messages = StoreText;

/** The built-in wording only. Pages use getMessages(), which includes the bakery's own. */
export function messages(locale: Locale): Messages {
  return STORE_TEXT[locale];
}

export { fmt, errorText } from "./fmt";
