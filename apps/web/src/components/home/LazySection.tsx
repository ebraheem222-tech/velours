"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadHomeSections } from "@/app/[locale]/(store)/home-actions";

/*
 * Homepage sections that arrive when the visitor comes near them. The ones waiting are kept in page
 * order; when one is near, it is fetched together with the two after it, in one request, so a
 * visitor scrolling down never waits on a section at a time.
 */
interface Waiting {
  id: string;
  order: number;
  locale: string;
  state: "idle" | "loading" | "done";
  show: (node: ReactNode) => void;
}
const waiting = new Map<string, Waiting>();
let queue: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const batch = queue;
  queue = [];
  if (batch.length === 0) return;
  loadHomeSections(
    batch[0]!.locale,
    batch.map((w) => w.id),
  ).then(
    (nodes) => {
      for (const w of batch) {
        w.state = "done";
        w.show(nodes[w.id] ?? null);
      }
    },
    // Offline for a moment: they are asked for again when the visitor next comes near.
    () => batch.forEach((w) => (w.state = "idle")),
  );
}

function want(id: string) {
  const ahead = [...waiting.values()].filter((w) => w.state === "idle").sort((a, b) => a.order - b.order);
  const at = ahead.findIndex((w) => w.id === id);
  if (at < 0) return;
  for (const w of ahead.slice(at, at + 3)) {
    w.state = "loading";
    queue.push(w);
  }
  timer ??= setTimeout(flush, 0);
}

/** A section's place on the page until it arrives: as tall as the section usually is, so the page keeps its length. */
export function LazySection({ id, type, variant, order, locale }: { id: string; type: string; variant?: string; order: number; locale: string }) {
  const place = useRef<HTMLDivElement>(null);
  const [node, setNode] = useState<ReactNode | undefined>(undefined);

  useEffect(() => {
    const entry: Waiting = { id, order, locale, state: "idle", show: setNode };
    waiting.set(id, entry);
    const el = place.current;
    if (!el) return;
    // Two screens ahead: it is there before the visitor is.
    const io = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && entry.state === "idle" && want(id), { rootMargin: "200% 0px" });
    io.observe(el);
    return () => {
      io.disconnect();
      if (waiting.get(id) === entry) waiting.delete(id);
    };
  }, [id, order, locale]);

  if (node !== undefined) return node;
  return <div ref={place} className="defer" data-type={type} data-variant={variant} aria-hidden="true" />;
}
