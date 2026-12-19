"use client";

import type { ReactNode } from "react";
import { common } from "@/i18n/common";
import { useT } from "@/lib/locale";

/** A titled panel in a content editor. */
export function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="sheet sheet-pad grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Up, down and remove for one item of an ordered list. */
export function ItemTools({ index, count, onMove, onRemove, label }: { index: number; count: number; onMove: (from: number, to: number) => void; onRemove?: () => void; label: string }) {
  const c = useT(common);
  return (
    <span className="flex gap-1">
      <button type="button" className="btn btn-small btn-ghost" disabled={index === 0} aria-label={`${c.actions.moveUp}: ${label}`} title={c.actions.moveUp} onClick={() => onMove(index, index - 1)}>
        ↑
      </button>
      <button type="button" className="btn btn-small btn-ghost" disabled={index === count - 1} aria-label={`${c.actions.moveDown}: ${label}`} title={c.actions.moveDown} onClick={() => onMove(index, index + 1)}>
        ↓
      </button>
      {onRemove ? (
        <button type="button" className="btn btn-small btn-ghost" aria-label={`${c.actions.remove}: ${label}`} title={c.actions.remove} onClick={onRemove}>
          ×
        </button>
      ) : null}
    </span>
  );
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
}

export const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
