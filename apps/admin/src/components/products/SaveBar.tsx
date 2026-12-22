"use client";

import { Spinner } from "@/components/ui";
import { common } from "@/i18n/common";
import { productsT } from "@/i18n/products";
import { fmt, useJoin, useT } from "@/lib/locale";
import { missing } from "@/lib/product-form";
import type { ProductForm } from "./useProductForm";

/** Always in reach: what is still needed, and the two ways to save. */
export function SaveBar({ form, easy }: { form: ProductForm; easy: boolean }) {
  const t = useT(productsT);
  const c = useT(common);
  const join = useJoin();
  const { f, busy, save, loaded } = form;
  const lacks = missing(f, true);
  const live = loaded?.status === "ACTIVE";
  const refused = Object.keys(form.errors).length > 0;
  const photoSending = Object.values(form.photos.state).includes("sending");
  const line = lacks.length ? fmt(t.needsLine, { list: join(...lacks.map((k) => t.needs[k])) }) : refused ? c.errors.invalid : photoSending ? t.waitPhotos : live ? t.live : loaded ? t.draftNow : f.media.length ? t.ready : t.readyNoPhoto;
  const main = (label: string, status?: string) => (
    <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void save(status)}>
      {busy ? <Spinner /> : null}
      {busy === "photos" ? t.waitPhotos : busy ? c.actions.saving : label}
    </button>
  );
  return (
    <div className="pf-bar">
      <p className="m-0" data-lacks={lacks.length || refused ? true : undefined} role="status">
        {line}
      </p>
      <div>
        {!easy ? (
          main(c.actions.save)
        ) : live ? (
          <>
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void save("DRAFT")}>
              {t.hide}
            </button>
            {main(t.saveLive, "ACTIVE")}
          </>
        ) : (
          <>
            {/* One put away in the archive stays there when it is only corrected. */}
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void save(loaded?.status === "ARCHIVED" ? undefined : "DRAFT")}>
              {loaded?.status === "ARCHIVED" ? c.actions.save : t.saveDraft}
            </button>
            {main(t.publish, "ACTIVE")}
          </>
        )}
      </div>
    </div>
  );
}
