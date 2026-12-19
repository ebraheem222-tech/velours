"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { Check, Empty, ErrorBox, Loading, PageHead, Tag, toast, useErrorText } from "@/components/ui";
import { production } from "@/i18n/production";
import { api } from "@/lib/api";
import { day as dayLabel } from "@/lib/format";
import { useJoin, useLocale, useT, useText } from "@/lib/locale";
import { STAGE, TASK_STATUS } from "@/lib/production";

interface Task {
  id: string;
  day: string;
  stage: string;
  status: string;
  dueTime: string | null;
  assignee: { id: string; name: string } | null;
  order: { id: string; number: string; status: string; slotLabel: LocalizedText };
}

export default function TasksPage() {
  const t = useT(production);
  const text = useText();
  const join = useJoin();
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const q = useQuery({ queryKey: ["tasks", mine], queryFn: () => api<Task[]>(`/admin/tasks${mine ? "?mine=1" : ""}`), refetchInterval: 60_000 });
  const tick = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api(`/admin/tasks/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
    onError: (e) => toast(err(e), true),
  });
  const rows = (q.data ?? []).filter((k) => showDone || k.status !== "DONE");
  const days = [...new Set(rows.map((k) => k.day))];
  return (
    <>
      <PageHead
        title={t.tasksTitle}
        intro={t.tasksIntro}
        actions={
          <div className="flex flex-wrap gap-4">
            <Check label={t.mine} checked={mine} onChange={setMine} />
            <Check label={text(TASK_STATUS.DONE!)} checked={showDone} onChange={setShowDone} />
          </div>
        }
      />
      {q.isLoading ? (
        <Loading h={360} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : rows.length ? (
        <div className="grid gap-5">
          {days.map((d) => (
            <section key={d} className="sheet">
              <h2 className="sheet-pad pb-0">
                <Link href={`/production/${d}`} className="no-underline hover:underline">
                  {dayLabel(d, locale, { weekday: "long", day: "numeric", month: "long" })}
                </Link>
              </h2>
              <div className="table-wrap">
                <table className="data">
                  <tbody>
                    {rows
                      .filter((k) => k.day === d)
                      .map((k) => (
                        <tr key={k.id}>
                          <td style={{ width: "2.5rem" }}>
                            <input
                              type="checkbox"
                              aria-label={text(STAGE[k.stage] ?? { en: k.stage })}
                              checked={k.status === "DONE"}
                              disabled={tick.isPending}
                              onChange={(e) => tick.mutate({ id: k.id, status: e.target.checked ? "DONE" : "TODO" })}
                              style={{ accentColor: "var(--a-ink)", width: "1.05rem", height: "1.05rem" }}
                            />
                          </td>
                          <td className="font-medium">{text(STAGE[k.stage] ?? { en: k.stage })}</td>
                          <td className="small">
                            <Link href={`/orders/${k.order.id}`} className="num">
                              {k.order.number}
                            </Link>{" "}
                            <span className="muted">{join(text(k.order.slotLabel), k.dueTime)}</span>
                          </td>
                          <td className="small">{k.assignee?.name ?? "—"}</td>
                          <td className="end">
                            <Tag tone={k.status === "DONE" ? "ok" : k.status === "DOING" ? "info" : undefined}>{text(TASK_STATUS[k.status] ?? { en: k.status })}</Tag>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="sheet">
          <Empty />
        </div>
      )}
    </>
  );
}
