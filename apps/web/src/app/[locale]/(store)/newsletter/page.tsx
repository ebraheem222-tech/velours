import type { Metadata } from "next";
import { NewsletterLink } from "@/components/content/NewsletterLink";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function NewsletterPage() {
  return (
    <NewsletterLink />
  );
}
