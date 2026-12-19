"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ErrorBox, Loading, PageHead, Tag } from "@/components/ui";
import { contentT } from "@/i18n/content";
import { api } from "@/lib/api";
import { docName, type ContentRow } from "@/lib/content";
import { date } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";

export default function ContentPage() {
  const t = useT(contentT);
  const locale = useLocale();
  const q = useQuery({ queryKey: ["content"], queryFn: () => api<ContentRow[]>("/admin/content") });
  const groups = [
    { title: t.groups.look, rows: (q.data ?? []).filter((r) => !r.key.startsWith("page:")) },
    { title: t.groups.pages, rows: (q.data ?? []).filter((r) => r.key.startsWith("page:")) },
  ];
  return (
    <>
      <PageHead title={t.title} intro={t.intro} />
      {q.isLoading ? (
        <Loading h={400} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {groups.map((g) => (
            <section key={g.title} className="sheet">
              <h2 className="m-0 px-5 pb-2 pt-4">{g.title}</h2>
              <ul className="m-0 list-none p-0">
                {g.rows.map((r) => (
                  <li key={r.key} className="border-t" style={{ borderColor: "var(--a-line)" }}>
                    <Link href={`/content/${encodeURIComponent(r.key)}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-[var(--a-sheet-alt)]">
                      <span className="font-medium">{t.docs[docName(r.key)] ?? r.key}</span>
                      <span className="flex flex-wrap items-center gap-2 small muted">
                        {r.hasDraft ? <Tag tone="warn">{t.unpublished}</Tag> : null}
                        {r.publishedAt ? fmt(t.publishedOn, { date: date(r.publishedAt, locale) }) : t.neverPublished}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
