"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ResourcePage } from "@/components/Resource";
import { Check, Drawer, Empty, ErrorBox, Loading, PageHead, SaveButton, SelectField, Tag, TextField, toast, useErrorText, useFieldErrors, useStaff } from "@/components/ui";
import { common } from "@/i18n/common";
import { staffT } from "@/i18n/staff";
import { api } from "@/lib/api";
import { date } from "@/lib/format";
import { fmt, useLocale, useT } from "@/lib/locale";
import { PERMISSION_GROUPS, useRoleName } from "@/lib/roles";

interface Member {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  role: { id: string; key: string; name: string } | null;
  totpEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}
interface Role {
  id: string;
  key: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  users: number;
}
type RolesResponse = { roles: Role[]; permissions: Record<string, string> };

/** A readable temporary password: four groups of four, no look-alike characters. */
function makePassword() {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => abc[b % abc.length]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

export default function StaffPage() {
  const t = useT(staffT);
  const [tab, setTab] = useState<"people" | "roles">("people");
  const tabs = (
    <div className="tabs" role="tablist">
      {(["people", "roles"] as const).map((k) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
          {t.tabs[k]}
        </button>
      ))}
    </div>
  );
  return tab === "people" ? <People tabs={tabs} /> : <Roles tabs={tabs} />;
}

function useRoles() {
  return useQuery({ queryKey: ["roles"], queryFn: () => api<RolesResponse>("/admin/roles") });
}

function People({ tabs }: { tabs: ReactNode }) {
  const t = useT(staffT);
  const c = useT(common);
  const locale = useLocale();
  const roleName = useRoleName();
  const q = useQuery({ queryKey: ["staff"], queryFn: () => api<Member[]>("/admin/staff") });
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Member | null>(null);
  return (
    <>
      <PageHead
        title={t.staff}
        intro={t.staffIntro}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            {t.addStaff}
          </button>
        }
      />
      {tabs}
      {q.isLoading ? (
        <Loading h={300} />
      ) : q.error ? (
        <ErrorBox error={q.error} retry={() => q.refetch()} />
      ) : q.data?.length ? (
        <div className="sheet table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t.name}</th>
                <th>{t.email}</th>
                <th>{t.role}</th>
                <th>{t.twoStep}</th>
                <th>{t.lastSignIn}</th>
                <th>{c.words.status}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((m) => (
                <tr key={m.id} className="row-link" onClick={() => setOpen(m)}>
                  <td>
                    <button type="button" className="link font-medium text-start" onClick={(e) => (e.stopPropagation(), setOpen(m))}>
                      <bdi>{m.name}</bdi>
                    </button>
                  </td>
                  <td className="small">
                    <bdi dir="ltr">{m.email}</bdi>
                  </td>
                  <td>{roleName(m.role)}</td>
                  <td>{m.totpEnabled ? <Tag tone="ok">{t.on}</Tag> : <Tag>{t.off}</Tag>}</td>
                  <td className="small">{m.lastLoginAt ? date(m.lastLoginAt, locale) : t.never}</td>
                  <td>{m.isActive ? <Tag tone="ok">{t.active}</Tag> : <Tag tone="bad">{t.disabled}</Tag>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="sheet">
          <Empty />
        </div>
      )}
      {adding ? <AddMember onClose={() => setAdding(false)} /> : null}
      {open ? <EditMember member={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function RoleSelect({ value, onChange, error, disabled }: { value: string; onChange: (v: string) => void; error?: string; disabled?: boolean }) {
  const t = useT(staffT);
  const roles = useRoles();
  const roleName = useRoleName();
  return (
    <fieldset disabled={disabled} className="m-0 border-0 p-0">
      <SelectField label={t.role} value={value} onChange={onChange} error={error} options={[{ value: "", label: "—" }, ...(roles.data?.roles ?? []).map((r) => ({ value: r.id, label: roleName(r) }))]} />
    </fieldset>
  );
}

function AddMember({ onClose }: { onClose: () => void }) {
  const t = useT(staffT);
  const c = useT(common);
  const qc = useQueryClient();
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const [f, setF] = useState({ name: "", email: "", roleId: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const add = useMutation({
    mutationFn: () => api("/admin/staff", { method: "POST", body: f }),
    onSuccess: () => {
      toast(t.added);
      void qc.invalidateQueries({ queryKey: ["staff"] });
      void qc.invalidateQueries({ queryKey: ["roles"] });
      onClose();
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  return (
    <Drawer
      title={t.addStaff}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {c.actions.cancel}
          </button>
          <SaveButton busy={add.isPending} form="add-staff" />
        </>
      }
    >
      <form
        id="add-staff"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <TextField label={t.name} value={f.name} maxLength={120} autoComplete="off" onChange={(name) => set({ name })} error={errors.name} />
        <TextField label={t.email} type="email" dir="ltr" value={f.email} autoComplete="off" onChange={(email) => set({ email })} error={errors.email} />
        <RoleSelect value={f.roleId} onChange={(roleId) => set({ roleId })} error={errors.roleId} />
        <div className="flex items-end gap-2">
          <TextField label={t.tempPassword} dir="ltr" value={f.password} autoComplete="new-password" onChange={(password) => set({ password })} error={errors.password} className="flex-1" />
          <button type="button" className="btn mb-[1px]" onClick={() => set({ password: makePassword() })}>
            {t.generate}
          </button>
        </div>
        <p className="hint m-0">{t.tempHint}</p>
      </form>
    </Drawer>
  );
}

function EditMember({ member, onClose }: { member: Member; onClose: () => void }) {
  const t = useT(staffT);
  const c = useT(common);
  const me = useStaff();
  const qc = useQueryClient();
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const self = me.id === member.id;
  const [f, setF] = useState({ name: member.name, roleId: member.role?.id ?? "", isActive: member.isActive });
  const [pw, setPw] = useState({ password: "", clearTwoStep: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["staff"] });
    void qc.invalidateQueries({ queryKey: ["roles"] });
  };
  const save = useMutation({
    mutationFn: () => api(`/admin/staff/${member.id}`, { method: "PATCH", body: self ? { name: f.name } : f }),
    onSuccess: () => {
      toast(t.saved);
      done();
      onClose();
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  const reset = useMutation({
    mutationFn: () => api(`/admin/staff/${member.id}/reset`, { method: "POST", body: pw }),
    onSuccess: () => {
      toast(t.resetDone);
      setPw({ password: "", clearTwoStep: false });
      done();
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  return (
    <Drawer
      title={member.name}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {c.actions.cancel}
          </button>
          <SaveButton busy={save.isPending} form="edit-staff" />
        </>
      }
    >
      <form
        id="edit-staff"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <TextField label={t.name} value={f.name} maxLength={120} onChange={(name) => setF({ ...f, name })} error={errors.name} />
        <p className="small m-0">
          <bdi dir="ltr">{member.email}</bdi>
        </p>
        <RoleSelect value={f.roleId} onChange={(roleId) => setF({ ...f, roleId })} disabled={self} />
        <fieldset disabled={self} className="m-0 border-0 p-0">
          <Check label={t.access} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
          <p className="hint m-0 mt-1">{t.accessHint}</p>
        </fieldset>
        {self ? <div className="notice notice-info">{t.selfNote}</div> : null}
      </form>
      {!self ? (
        <form
          className="grid gap-3 border-t pt-4"
          style={{ borderColor: "var(--a-line)" }}
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
        >
          <h3 className="m-0">{t.reset}</h3>
          <div className="flex items-end gap-2">
            <TextField label={t.tempPassword} dir="ltr" value={pw.password} autoComplete="new-password" onChange={(password) => setPw({ ...pw, password })} error={errors.password} className="flex-1" />
            <button type="button" className="btn mb-[1px]" onClick={() => setPw({ ...pw, password: makePassword() })}>
              {t.generate}
            </button>
          </div>
          {member.totpEnabled ? <Check label={t.clearTwoStep} checked={pw.clearTwoStep} onChange={(clearTwoStep) => setPw({ ...pw, clearTwoStep })} /> : null}
          <div>
            <button type="submit" className="btn" disabled={reset.isPending || pw.password.length < 10}>
              {t.reset}
            </button>
          </div>
        </form>
      ) : null}
    </Drawer>
  );
}

type RoleForm = { name: string; description: string; permissions: string[] };

function Roles({ tabs }: { tabs: ReactNode }) {
  const t = useT(staffT);
  const c = useT(common);
  const roleName = useRoleName();
  const total = Object.values(PERMISSION_GROUPS).flat().length;
  return (
    <ResourcePage<Role, RoleForm>
      title={t.staff}
      intro={t.staffIntro}
      before={tabs}
      path="/admin/roles"
      queryKey="roles"
      select={(d) => (d as RolesResponse).roles}
      editPerm="staff.manage"
      deletePerm="staff.manage"
      canDelete={(r) => !r.isSystem && r.users === 0}
      readOnly={(r) => r.key === "owner"}
      deleteText={t.deleteRole}
      addLabel={t.addRole}
      rowTitle={(r) => roleName(r)}
      wide
      columns={[
        { label: c.words.name, cell: (r) => roleName(r) },
        { label: t.members, end: true, cell: (r) => r.users },
        { label: t.permissions, cell: (r) => <span className="small">{fmt(t.permissionsN, { n: r.key === "owner" ? total : r.permissions.length, total })}</span> },
      ]}
      blank={() => ({ name: "", description: "", permissions: ["dashboard.view", "orders.view"] })}
      toForm={(r) => ({ name: r.name, description: r.description, permissions: r.permissions })}
      renderForm={(f, set, e, row) => {
        const owner = row?.key === "owner";
        return (
          <>
            {owner ? <div className="notice notice-info">{t.ownerRole}</div> : row?.isSystem ? <p className="hint m-0">{t.systemRole}</p> : null}
            <fieldset disabled={owner} className="m-0 grid gap-4 border-0 p-0">
              <TextField label={t.name} value={f.name} maxLength={60} onChange={(name) => set({ name })} error={e.name} />
              <TextField label={t.description} value={f.description} maxLength={200} onChange={(description) => set({ description })} />
              <div className="grid gap-4">
                <span className="field-label">{t.permissions}</span>
                {(Object.keys(PERMISSION_GROUPS) as (keyof typeof PERMISSION_GROUPS)[]).map((g) => (
                  <fieldset key={g} className="m-0 grid gap-1.5 border-0 p-0">
                    <legend className="small font-medium mb-1">{t.permGroups[g]}</legend>
                    {PERMISSION_GROUPS[g].map((p) => (
                      <Check
                        key={p}
                        label={t.perms[p] ?? p}
                        checked={owner || f.permissions.includes(p)}
                        onChange={(on) => set({ permissions: on ? [...f.permissions, p] : f.permissions.filter((x) => x !== p) })}
                      />
                    ))}
                  </fieldset>
                ))}
              </div>
            </fieldset>
          </>
        );
      }}
    />
  );
}
