"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import type { BannersDoc, HomeDoc, PageDoc, SiteDoc, ThemeDoc, WordsDoc } from "@velours/shared";
import { BannersEditor } from "@/components/content/BannersEditor";
import { DocEditor } from "@/components/content/DocEditor";
import { HomeEditor } from "@/components/content/HomeEditor";
import { PageEditor } from "@/components/content/PageEditor";
import { SiteEditor } from "@/components/content/SiteEditor";
import { ThemeEditor } from "@/components/content/ThemeEditor";
// Every text of the store comes with it: fetched only for this one document.
const WordsEditor = dynamic(() => import("@/components/content/WordsEditor").then((m) => m.WordsEditor), { ssr: false });

export default function ContentEditorPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key);
  return (
    <DocEditor contentKey={key}>
      {(doc, set) =>
        key === "site" ? (
          <SiteEditor doc={doc as SiteDoc} set={set} />
        ) : key === "theme" ? (
          <ThemeEditor doc={doc as ThemeDoc} set={set} />
        ) : key === "home" ? (
          <HomeEditor doc={doc as HomeDoc} set={set} />
        ) : key === "banners" ? (
          <BannersEditor doc={doc as BannersDoc} set={set} />
        ) : key === "words" ? (
          <WordsEditor doc={doc as WordsDoc} set={set} />
        ) : (
          <PageEditor doc={doc as PageDoc} set={set} />
        )
      }
    </DocEditor>
  );
}
