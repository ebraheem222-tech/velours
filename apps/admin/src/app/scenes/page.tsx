"use client";

import type { HomeDoc } from "@velours/shared";
import { DocEditor } from "@/components/content/DocEditor";
import { ScenesEditor } from "@/components/content/ScenesEditor";
import { scenesT } from "@/i18n/scenes";
import { useT } from "@/lib/locale";

/** The homepage's videos: the opening scene, the film of a cake being made, and cinematic scenes. */
export default function ScenesPage() {
  const t = useT(scenesT);
  return (
    <DocEditor contentKey="home" title={t.title} lead={t.intro} back={{ href: "/content/home", label: t.allSections }}>
      {(doc, set) => <ScenesEditor doc={doc as HomeDoc} set={set} />}
    </DocEditor>
  );
}
