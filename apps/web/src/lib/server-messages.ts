import { cache } from "react";
import type { Locale } from "@velours/shared";
import { withWords } from "@velours/shared/store-text";
import { messages, type Messages } from "./messages";
import { getBootstrap } from "./server-api";

/**
 * The interface text of a page: the built-in wording with the bakery's own laid over it (edited in
 * the admin under "Store wording"). Once per request; the store's details are fetched anyway.
 */
export const getMessages = cache(async (locale: Locale): Promise<Messages> => {
  const boot = await getBootstrap(locale).catch(() => null);
  return withWords(messages(locale), boot?.words);
});
