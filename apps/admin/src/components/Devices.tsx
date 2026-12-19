"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Empty, ErrorBox, Loading, Tag, toast, useConfirm, useErrorText } from "@/components/ui";
import { staffT } from "@/i18n/staff";
import { api } from "@/lib/api";
import { deviceName } from "@/lib/device";
import { dateTime } from "@/lib/format";
import { useLocale, useT } from "@/lib/locale";

interface Session {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  ip: string | null;
  userAgent: string | null;
  user?: { name: string; email: string };
  current: boolean;
}

/** Signed-in admin devices: everyone's (security page) or only mine (my account). */
export function Devices({ mine }: { mine?: boolean }) {
  const t = useT(staffT);
  const locale = useLocale();
  const qc = useQueryClient();
  const err = useErrorText();
  const confirm = useConfirm();
  const key = mine ? "my-sessions" : "sessions";
  const q = useQuery({ queryKey: [key], queryFn: () => api<Session[]>(mine ? "/admin/auth/sessions" : "/admin/sessions") });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/admin/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(t.signedOut);
      void qc.invalidateQueries({ queryKey: ["sessions"] });
      void qc.invalidateQueries({ queryKey: ["my-sessions"] });
    },
    onError: (e) => toast(err(e), true),
  });
  if (q.isLoading) return <Loading h={200} />;
  if (q.error) return <ErrorBox error={q.error} retry={() => q.refetch()} />;
  if (!q.data?.length) return <Empty />;
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {mine ? null : <th>{t.who}</th>}
            <th>{t.device}</th>
            <th>{t.ip}</th>
            <th>{t.signedIn}</th>
            <th>{t.lastSeen}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {q.data.map((s) => (
            <tr key={s.id}>
              {mine ? null : (
                <td>
                  <bdi>{s.user?.name ?? "—"}</bdi>
                </td>
              )}
              <td>
                <span dir="ltr">{deviceName(s.userAgent) ?? "—"}</span>
                {s.current ? (
                  <>
                    {" "}
                    <Tag tone="info">{t.thisDevice}</Tag>
                  </>
                ) : null}
              </td>
              <td className="small num">
                <bdi dir="ltr">{s.ip ?? "—"}</bdi>
              </td>
              <td className="small">{dateTime(s.createdAt, locale)}</td>
              <td className="small">{dateTime(s.lastSeenAt, locale)}</td>
              <td className="end">
                {s.current ? null : (
                  <button
                    type="button"
                    className="btn btn-small"
                    disabled={revoke.isPending}
                    onClick={async () => {
                      if (await confirm.ask(t.signOutConfirm)) revoke.mutate(s.id);
                    }}
                  >
                    {t.signOut}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {confirm.node}
    </div>
  );
}
