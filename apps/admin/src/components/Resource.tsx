"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { common } from "@/i18n/common";
import { api } from "@/lib/api";
import { useT } from "@/lib/locale";
import { Drawer, Empty, ErrorBox, Loading, PageHead, SaveButton, toast, useCan, useConfirm, useErrorText, useFieldErrors } from "./ui";

export interface Column<T> {
  label: ReactNode;
  cell: (row: T) => ReactNode;
  end?: boolean;
}

/**
 * A list of records with an editing panel: categories, zones, codes and the like.
 * `toForm` turns a record into what the form edits; `blank` is a new one; the form body is sent as is.
 */
export function ResourcePage<T extends { id: string }, F>({
  title,
  intro,
  path,
  queryKey,
  columns,
  blank,
  toForm,
  renderForm,
  editPerm,
  deletePerm,
  addLabel,
  rowTitle,
  canDelete,
  deleteText,
  select,
  wide,
  before,
  toBody,
  readOnly,
}: {
  title: string;
  intro?: ReactNode;
  /** API path of the list, e.g. "/admin/categories". Records live at `${path}/:id`. */
  path: string;
  queryKey: string;
  columns: Column<T>[];
  blank: () => F;
  toForm: (row: T) => F;
  renderForm: (form: F, set: (patch: Partial<F>) => void, errors: Record<string, string>, row: T | null) => ReactNode;
  editPerm: string;
  deletePerm?: string;
  addLabel: string;
  rowTitle: (row: T) => string;
  canDelete?: (row: T) => boolean;
  deleteText?: string;
  /** Picks or filters the rows to show from what the list endpoint returns. */
  select?: (data: unknown) => T[];
  wide?: boolean;
  before?: ReactNode;
  /** Shapes the form into what the API takes (empty dates to null and so on). */
  toBody?: (form: F) => unknown;
  /** Records that can be looked at but not changed (e.g. the owner role). */
  readOnly?: (row: T) => boolean;
}) {
  const c = useT(common);
  const can = useCan();
  const qc = useQueryClient();
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const confirm = useConfirm();
  const list = useQuery({ queryKey: [queryKey], queryFn: () => api<unknown>(path) });
  const rows = list.data === undefined ? undefined : select ? select(list.data) : (list.data as T[]);
  const [editing, setEditing] = useState<{ row: T | null; form: F } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const editable = can(editPerm);

  const save = useMutation({
    mutationFn: () => {
      const body = toBody ? toBody(editing!.form) : editing!.form;
      return editing!.row ? api(`${path}/${editing!.row.id}`, { method: "PUT", body }) : api(path, { method: "POST", body });
    },
    onSuccess: () => {
      toast(c.actions.saved);
      setEditing(null);
      setErrors({});
      void qc.invalidateQueries({ queryKey: [queryKey] });
    },
    onError: (e) => {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
    },
  });
  const remove = useMutation({
    mutationFn: (row: T) => api(`${path}/${row.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast(c.actions.deleted);
      setEditing(null);
      void qc.invalidateQueries({ queryKey: [queryKey] });
    },
    onError: (e) => toast(err(e), true),
  });
  const open = (row: T | null) => {
    setErrors({});
    setEditing({ row, form: row ? toForm(row) : blank() });
  };
  const set = (patch: Partial<F>) => {
    setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
    setErrors((x) => (Object.keys(x).length ? Object.fromEntries(Object.entries(x).filter(([k]) => !Object.keys(patch as object).some((p) => k === p || k.startsWith(`${p}.`)))) : x));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <>
      <PageHead
        title={title}
        intro={intro}
        actions={
          editable ? (
            <button type="button" className="btn btn-primary" onClick={() => open(null)}>
              {addLabel}
            </button>
          ) : null
        }
      />
      {before}
      {list.isLoading ? (
        <Loading h={300} />
      ) : list.error ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : rows?.length ? (
        <div className="sheet table-wrap">
          <table className="data">
            <thead>
              <tr>
                {columns.map((col, i) => (
                  <th key={i} className={col.end ? "end" : undefined}>
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="row-link" onClick={() => open(row)}>
                  {columns.map((col, i) => (
                    <td key={i} className={col.end ? "end num" : undefined}>
                      {i === 0 ? (
                        <button type="button" className="link font-medium text-start" onClick={(e) => (e.stopPropagation(), open(row))}>
                          {col.cell(row)}
                        </button>
                      ) : (
                        col.cell(row)
                      )}
                    </td>
                  ))}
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
      {editing ? (
        <Drawer
          title={editing.row ? rowTitle(editing.row) : addLabel}
          onClose={() => setEditing(null)}
          wide={wide}
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              {editing.row && deletePerm && can(deletePerm) && (!canDelete || canDelete(editing.row)) ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={remove.isPending}
                  onClick={async () => {
                    if (await confirm.ask(deleteText ?? c.words.cannotUndo)) remove.mutate(editing.row!);
                  }}
                >
                  {c.actions.delete}
                </button>
              ) : (
                <span />
              )}
              <span className="flex gap-2">
                <button type="button" className="btn" onClick={() => setEditing(null)}>
                  {c.actions.cancel}
                </button>
                {editable && !(editing.row && readOnly?.(editing.row)) ? <SaveButton busy={save.isPending} form="resource-form" /> : null}
              </span>
            </div>
          }
        >
          <form id="resource-form" onSubmit={submit} className="grid gap-4">
            <fieldset disabled={!editable} className="m-0 grid min-w-0 gap-4 border-0 p-0">
              {renderForm(editing.form, set, errors, editing.row)}
            </fieldset>
          </form>
        </Drawer>
      ) : null}
      {confirm.node}
    </>
  );
}
