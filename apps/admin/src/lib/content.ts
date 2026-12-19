export interface ContentRow {
  key: string;
  version: number;
  hasDraft: boolean;
  draftUpdatedAt: string | null;
  publishedAt: string | null;
}

/** "page:about" → "about" for names; the URL keeps the key, encoded. */
export const docName = (key: string) => (key.startsWith("page:") ? key.slice(5) : key);

/** Where a document shows on the storefront, for the preview link. */
export const docPath = (key: string) => (key.startsWith("page:") ? `/${key.slice(5)}` : "");
