"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Devices } from "@/components/Devices";
import { PageHead, Tag, TextField, toast, useErrorText, useFieldErrors, useStaff } from "@/components/ui";
import { staffT } from "@/i18n/staff";
import { api } from "@/lib/api";
import { useJoin, useT } from "@/lib/locale";
import { useRoleName } from "@/lib/roles";

export default function MePage() {
  const t = useT(staffT);
  const me = useStaff();
  const join = useJoin();
  const roleName = useRoleName();
  return (
    <>
      <PageHead title={t.me} intro={t.meIntro} />
      <p className="m-0 mb-5">
        <strong>
          <bdi>{me.name}</bdi>
        </strong>
        <span className="muted"> {join(roleName(me.role), me.email)}</span>
      </p>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <PasswordCard />
        <TwoStepCard />
        <section className="sheet sheet-pad grid gap-3 xl:col-span-2">
          <h2 className="m-0">{t.myDevices}</h2>
          <Devices mine />
        </section>
      </div>
    </>
  );
}

function PasswordCard() {
  const t = useT(staffT);
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const qc = useQueryClient();
  const [f, setF] = useState({ current: "", password: "", repeat: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const change = useMutation({
    mutationFn: () => api("/admin/auth/password", { method: "POST", body: { current: f.current, password: f.password } }),
    onSuccess: () => {
      toast(t.passwordChanged);
      setF({ current: "", password: "", repeat: "" });
      setErrors({});
      void qc.invalidateQueries({ queryKey: ["my-sessions"] });
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  const mismatch = f.repeat.length > 0 && f.repeat !== f.password;
  return (
    <form
      className="sheet sheet-pad grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!mismatch) change.mutate();
      }}
    >
      <h2 className="m-0">{t.password}</h2>
      <TextField label={t.current} type="password" dir="ltr" autoComplete="current-password" value={f.current} onChange={(current) => setF({ ...f, current })} error={errors.current} />
      <TextField label={t.newPassword} type="password" dir="ltr" autoComplete="new-password" value={f.password} onChange={(password) => setF({ ...f, password })} hint={t.passwordHint} error={errors.password} />
      <TextField label={t.repeat} type="password" dir="ltr" autoComplete="new-password" value={f.repeat} onChange={(repeat) => setF({ ...f, repeat })} error={mismatch ? t.mismatch : undefined} />
      <div>
        <button type="submit" className="btn btn-primary" disabled={change.isPending || !f.current || f.password.length < 10 || f.repeat !== f.password}>
          {t.changePassword}
        </button>
      </div>
    </form>
  );
}

function TwoStepCard() {
  const t = useT(staffT);
  const me = useStaff();
  const qc = useQueryClient();
  const err = useErrorText();
  const [setup, setSetup] = useState<{ secret: string; url: string } | null>(null);
  const [code, setCode] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["me"] });
  const start = useMutation({
    mutationFn: () => api<{ secret: string; url: string }>("/admin/auth/totp/setup", { method: "POST" }),
    onSuccess: (r) => {
      setSetup(r);
      setCode("");
    },
    onError: (e) => toast(err(e), true),
  });
  const enable = useMutation({
    mutationFn: () => api("/admin/auth/totp/enable", { method: "POST", body: { code } }),
    onSuccess: () => {
      toast(t.turnedOn);
      setSetup(null);
      setCode("");
      void refresh();
    },
    onError: (e) => toast(err(e), true),
  });
  const disable = useMutation({
    mutationFn: () => api("/admin/auth/totp/disable", { method: "POST", body: { code } }),
    onSuccess: () => {
      toast(t.turnedOff);
      setCode("");
      void refresh();
    },
    onError: (e) => toast(err(e), true),
  });
  const codeField = (
    <TextField label={t.code} dir="ltr" autoComplete="one-time-code" value={code} maxLength={6} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} className="max-w-48" />
  );
  return (
    <section className="sheet sheet-pad grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0">{t.twoStep}</h2>
        {me.totpEnabled ? <Tag tone="ok">{t.on}</Tag> : <Tag tone="warn">{t.off}</Tag>}
      </div>
      <p className="small muted m-0">{t.twoStepIntro}</p>
      {me.totpEnabled ? (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            disable.mutate();
          }}
        >
          <p className="m-0">{t.twoStepOn}</p>
          <p className="hint m-0">{t.turnOffHint}</p>
          {codeField}
          <div>
            <button type="submit" className="btn btn-danger" disabled={disable.isPending || code.length !== 6}>
              {t.turnOff}
            </button>
          </div>
        </form>
      ) : setup ? (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            enable.mutate();
          }}
        >
          <p className="m-0 small">{t.step1}</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="num rounded px-3 py-2 text-lg tracking-wider" dir="ltr" style={{ background: "var(--a-sheet-alt)" }} data-testid="totp-secret">
              {setup.secret.match(/.{1,4}/g)!.join(" ")}
            </code>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                void navigator.clipboard?.writeText(setup.secret).then(() => toast(t.copied));
              }}
            >
              {t.copy}
            </button>
          </div>
          <a className="link small" href={setup.url}>
            {t.openApp}
          </a>
          <p className="m-0 small">{t.step2}</p>
          {codeField}
          <div>
            <button type="submit" className="btn btn-primary" disabled={enable.isPending || code.length !== 6}>
              {t.turnOn}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="m-0">{t.twoStepOff}</p>
          <div>
            <button type="button" className="btn btn-primary" disabled={start.isPending} onClick={() => start.mutate()}>
              {t.setUp}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
