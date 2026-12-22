"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalizedText } from "@velours/shared";
import { sendMedia, type Media } from "@/components/Media";
import { toast, useErrorText, useFieldErrors, useStaff } from "@/components/ui";
import { catalog } from "@/i18n/catalog";
import { common } from "@/i18n/common";
import { productsT } from "@/i18n/products";
import { api, ApiError, newKey } from "@/lib/api";
import { fmt, useJoin, useT, useText } from "@/lib/locale";
import { EMPTY, fromLoaded, hasText, isUploading, missing, pickForm, toBody, uploadId, type Form, type Inside, type Loaded, type Variant } from "@/lib/product-form";
import { asBefore, changeSizes, changeWay, wayToShow, type Shelf } from "@/lib/selling";
import { addAllergens, addPicture, APPETIZERS, asInside, asMain, easyKind, fillPlaces, startOf, wayOf, WAYS, type CategoryRow, type Kind, type Way } from "@/lib/product-kinds";

/** Chosen before it exists: the category is made when the product is saved. */
export const NEW_APPETIZERS = "new:appetizers";
const PHOTOS = 20;

interface Kept {
  form: Form;
  media: Record<string, Media>;
  inside: Record<string, Inside>;
  /** Once saving was tried, until an answer comes: the product may be there already, under this id. */
  id?: string;
  /** Nothing was changed after it was sent. */
  asSent?: boolean;
  /** How it is sold, and what the other ways had. */
  way?: Way | null;
  shelf?: Shelf;
}
/** New products being saved right now, by the place of their draft: one that was left behind is not unfinished. */
const underway = new Set<string>();
/** An unfinished new product stays in this browser until it is saved: a phone that rings loses nothing. */
function readKept(key: string | null): Kept | null {
  if (!key || typeof window === "undefined") return null;
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<Kept> | null;
    if (!kept?.form || typeof kept.form !== "object") return null;
    return { form: { ...pickForm(kept.form as unknown as Record<string, unknown>), confirmAllergens: false }, media: kept.media ?? {}, inside: kept.inside ?? {}, id: typeof kept.id === "string" ? kept.id : undefined, asSent: kept.asSent === true, way: kept.way ?? null, shelf: kept.shelf ?? {} };
  } catch {
    return null;
  }
}

export interface Saved {
  id: string;
  slug: string;
  status: string;
  name: LocalizedText;
  /** The person had gone to another page before the answer came. */
  left: boolean;
}

/** Everything both product forms share: what is written, the photos on their way, and saving. */
export function useProductForm({ loaded, kind: startKind, onSaved }: { loaded?: Loaded; kind?: Kind | null; onSaved: (s: Saved) => void }) {
  const t = useT(productsT);
  const ct = useT(catalog);
  const c = useT(common);
  const text = useText();
  const join = useJoin();
  const err = useErrorText();
  const toFieldErrors = useFieldErrors();
  const qc = useQueryClient();
  const staff = useStaff();

  const keepAs = loaded ? null : `vl_admin_new_${staff.id}_${startKind ?? "all"}`;
  const blank = useMemo<Form>(() => ({ ...EMPTY, ...(startKind ? startOf(startKind) : {}) }), [startKind]);
  const [first] = useState(() => {
    const kept = keepAs && underway.has(keepAs) ? null : readKept(keepAs);
    if (kept) return { ...kept, kept: true };
    return { ...(loaded ? fromLoaded(loaded) : { form: blank, media: {}, inside: {} }), id: undefined, asSent: false, way: null, shelf: {}, kept: false };
  });

  const [f, setF] = useState<Form>(first.form);
  const now = useRef(f);
  const [dirty, setDirty] = useState(false);
  const [kept, setKept] = useState(first.kept);
  const [mediaById, showMedia] = useState<Record<string, Media>>(first.media);
  const [insideById, showInside] = useState<Record<string, Inside>>(first.inside);
  // The same two, up to date also between two drawings and after the form has left the screen.
  const known = useRef({ media: first.media, inside: first.inside });
  const setMediaById = (fn: (x: Record<string, Media>) => Record<string, Media>) => showMedia((known.current.media = fn(known.current.media)));
  const setInsideById = (fn: (x: Record<string, Inside>) => Record<string, Inside>) => showInside((known.current.inside = fn(known.current.inside)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"photos" | "saving" | null>(null);
  /** Allergens this form ticked by itself: the person is told so. */
  const [brought, setBrought] = useState<string[]>([]);
  /** The id a new product will have: sending it again finds the same one. */
  const newId = useRef(first.id ?? newKey());
  const unanswered = useRef(Boolean(first.id));
  const sentForm = useRef<Form | null>(null);
  const touched = useRef(false);
  const unkept = useRef(false);
  const lock = useRef(false);
  const gone = useRef(false);
  /** Changes when the form is emptied, so that its parts start afresh too. */
  const [round, setRound] = useState(0);

  const edit = (fn: (p: Form) => Form) => {
    now.current = fn(now.current);
    unkept.current = true;
    touched.current = true;
    setF(now.current);
    setDirty(true);
  };
  const forget = (...keys: string[]) => setErrors((e) => (Object.keys(e).some((x) => keys.some((k) => x === k || x.startsWith(`${k}.`))) ? Object.fromEntries(Object.entries(e).filter(([x]) => !keys.some((k) => x === k || x.startsWith(`${k}.`)))) : e));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    edit((p) => ({ ...p, [k]: v }));
    // A field's error goes away once it is edited; a price may be the product's or a size's.
    forget(k, ...(k === "variants" || k === "basePriceMinor" ? ["variants", "basePriceMinor"] : []));
  };
  const kind = easyKind(f.type);
  const isVideo = (id: string) => known.current.media[id]?.kind === "VIDEO";

  // ——— How it is sold ———
  /** Null until somebody taps one: then it is what the sizes that are there say. */
  const [tapped, setChosenWay] = useState<Way | null>(first.way ?? null);
  const tappedNow = useRef(tapped);
  tappedNow.current = tapped;
  const chosenWay = kind && tapped && WAYS[kind].includes(tapped) ? tapped : null;
  const shelf = useRef<Shelf>(first.shelf ?? {});
  const way: Way = !kind ? "one" : f.variants.length ? (chosenWay && chosenWay !== "one" ? chosenWay : wayOf(kind, f.variants)) : (chosenWay ?? (loaded || f.basePriceMinor ? "one" : WAYS[kind][0]!));
  // As it is now, also for a save that has been waiting for photos.
  const wayNow = useRef(way);
  wayNow.current = way;
  const sell = (sold: { form: Form; shelf: Shelf }) => {
    shelf.current = sold.shelf;
    edit(() => sold.form);
    forget("variants", "basePriceMinor", "stockQty");
  };
  const setWay = (to: Way) => {
    if (to === way) return;
    sell(changeWay(now.current, way, to, shelf.current));
    setChosenWay(to);
  };
  const setSizes = (list: Variant[]) => {
    setChosenWay(way);
    sell(changeSizes(now.current, way, list, shelf.current));
  };
  /** Every detail shows the price itself: one that waits behind a way with nothing chosen comes back. */
  const settleWay = () => {
    const to = wayToShow(now.current, way, shelf.current);
    if (to) setWay(to);
  };
  /** A starting value nobody typed: it does not count as something to keep. */
  const prefill = (patch: Partial<Form>) => {
    now.current = { ...now.current, ...patch };
    setF(now.current);
  };

  /** Ticks allergens, and traces, that come along with something just chosen. */
  const bring = (list: readonly string[], traces: readonly string[] = []) => {
    const fresh = list.filter((a) => !now.current.allergens.includes(a));
    if (fresh.length) set("allergens", addAllergens(now.current.allergens, fresh));
    const maybe = traces.filter((a) => !now.current.allergens.includes(a) && !now.current.mayContain.includes(a));
    if (maybe.length) set("mayContain", addAllergens(now.current.mayContain, maybe));
    if (fresh.length || maybe.length) setBrought((b) => [...new Set([...b, ...fresh, ...maybe])]);
  };

  // ——— Photos: shown at once, sent two at a time while the rest is filled in ———
  const files = useRef(new Map<string, File>());
  const waiting = useRef<string[]>([]);
  const sending = useRef(0);
  const whenSent = useRef<(() => void)[]>([]);
  const [photoState, setPhotoState] = useState<Record<string, "sending" | "failed">>({});
  const failed = useRef(new Set<string>());

  const next = () => {
    while (sending.current < 2 && waiting.current.length) {
      const id = waiting.current.shift()!;
      const file = files.current.get(id);
      // Taken away again before it was its turn.
      if (!file || !now.current.media.some((m) => m.mediaId === id)) continue;
      sending.current++;
      void sendMedia(file)
        .then(
          (m) => {
            setMediaById((x) => ({ ...x, [m.id]: m }));
            const wasKept = !unkept.current;
            edit((p) => ({ ...p, media: p.media.map((x) => (x.mediaId === id ? { ...x, mediaId: m.id } : x)) }));
            // The picture on screen stays the one from this device: the stored one would blink in.
            const shown = objectUrls.current.get(id);
            if (shown) objectUrls.current.set(m.id, shown);
            files.current.delete(id);
            setPhotoState(({ [id]: _, ...rest }) => rest);
            // The person went to another page meanwhile: the photo still belongs to the kept draft.
            if (gone.current && wasKept) keepAfterLeaving();
          },
          (e) => {
            // Also for a save that is waiting for it on a page that was left.
            failed.current.add(id);
            if (gone.current) return;
            setPhotoState((x) => ({ ...x, [id]: "failed" }));
            toast(err(e), true);
          },
        )
        .finally(() => {
          sending.current--;
          next();
        });
    }
    if (!sending.current && !waiting.current.length) for (const go of whenSent.current.splice(0)) go();
  };
  const objectUrls = useRef(new Map<string, string>());
  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const photos = {
    state: photoState,
    url: (id: string) => objectUrls.current.get(id) ?? mediaById[id]?.url,
    add(list: File[]) {
      const pictures = list.filter((x) => x.type.startsWith("image/") || /\.(hei[cf]|avif)$/i.test(x.name));
      if (pictures.length < list.length) toast(t.notPhoto, true);
      const room = PHOTOS - now.current.media.length;
      if (pictures.length > room) toast(t.photoLimit, true);
      const added = pictures.slice(0, Math.max(0, room)).map((file) => {
        const id = uploadId(newKey());
        const url = URL.createObjectURL(file);
        files.current.set(id, file);
        objectUrls.current.set(id, url);
        return { id, url };
      });
      if (!added.length) return;
      setMediaById((x) => ({ ...x, ...Object.fromEntries(added.map((a) => [a.id, { id: a.id, kind: "IMAGE" as const, url: a.url, width: null, height: null, alt: null }])) }));
      setPhotoState((x) => ({ ...x, ...Object.fromEntries(added.map((a) => [a.id, "sending" as const])) }));
      edit((p) => ({ ...p, media: added.reduce((list, a) => addPicture(easyKind(p.type), list, a.id, isVideo), p.media) }));
      waiting.current.push(...added.map((a) => a.id));
      next();
    },
    /** From the library. In every detail (`plain`) nobody guesses that a photo shows the inside. */
    addStored(m: Media, plain = false) {
      if (now.current.media.some((x) => x.mediaId === m.id) || now.current.media.length >= PHOTOS) return;
      setMediaById((x) => ({ ...x, [m.id]: m }));
      edit((p) => ({ ...p, media: addPicture(plain ? null : easyKind(p.type), p.media, m.id, isVideo) }));
    },
    again(id: string) {
      failed.current.delete(id);
      setPhotoState((x) => ({ ...x, [id]: "sending" }));
      waiting.current.push(id);
      next();
    },
    remove(id: string, plain = false) {
      failed.current.delete(id);
      files.current.delete(id);
      setPhotoState(({ [id]: _, ...rest }) => rest);
      edit((p) => {
        const rest = p.media.filter((m) => m.mediaId !== id);
        return { ...p, media: plain ? rest : fillPlaces(easyKind(p.type), rest, isVideo) };
      });
    },
    makeMain: (id: string) => edit((p) => ({ ...p, media: asMain(p.media, id) })),
    makeInside: (id: string) => edit((p) => ({ ...p, media: asInside(p.media, id) })),
  };

  // ——— Keeping an unfinished new product ———
  const written = useRef<string | null>(null);
  const keep = () => {
    if (!keepAs) return;
    unkept.current = false;
    try {
      const form = now.current;
      const media = form.media.filter((m) => !isUploading(m.mediaId));
      const own = known.current.media;
      const draft: Kept = { form: { ...form, media }, media: Object.fromEntries(media.flatMap((m) => (own[m.mediaId] ? [[m.mediaId, own[m.mediaId]!]] : []))), inside: known.current.inside, ...(unanswered.current ? { id: newId.current, asSent: sentForm.current === form } : {}), way: tappedNow.current, shelf: shelf.current };
      written.current = JSON.stringify(draft);
      localStorage.setItem(keepAs, written.current);
    } catch {
      // A full or blocked storage only means it is not kept.
    }
  };
  /** Only while the draft is still the one this form left: it may have been finished somewhere else since. */
  const keepAfterLeaving = () => {
    try {
      if (keepAs && written.current !== null && localStorage.getItem(keepAs) === written.current) keep();
    } catch {
      // Nothing to add to.
    }
  };
  const atExit = useRef(keep);
  atExit.current = keep;
  useEffect(() => {
    if (!keepAs || !dirty) return;
    const id = setTimeout(keep, 400);
    return () => clearTimeout(id);
  }, [f, mediaById, insideById, dirty, keepAs]);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      // What was typed a moment before leaving is kept too.
      if (unkept.current) atExit.current();
    };
  }, []);
  const keepNow = () => (gone.current ? keepAfterLeaving() : keep());
  const drop = () => {
    // Another form for a new product may be open by now, with a draft of its own.
    const mine = !gone.current || (keepAs !== null && localStorage.getItem(keepAs) === written.current);
    unkept.current = false;
    unanswered.current = false;
    sentForm.current = null;
    written.current = null;
    if (keepAs && mine) localStorage.removeItem(keepAs);
  };
  // A photo deleted from the library since then cannot come back with the draft.
  useEffect(() => {
    const ids = first.kept ? first.form.media.map((m) => m.mediaId) : [];
    if (!ids.length) return;
    void api<{ items: Media[] }>("/admin/media", { query: { ids: ids.join(","), pageSize: 60 } })
      .then((r) => {
        const there = new Set(r.items.map((m) => m.id));
        if (ids.some((id) => !there.has(id))) edit((p) => ({ ...p, media: fillPlaces(easyKind(p.type), p.media.filter((m) => !ids.includes(m.mediaId) || there.has(m.mediaId)), isVideo) }));
      })
      .catch(() => undefined);
  }, []);
  const startOver = () => {
    drop();
    newId.current = newKey();
    shelf.current = {};
    setChosenWay(null);
    waiting.current = [];
    files.current.clear();
    failed.current.clear();
    setPhotoState({});
    now.current = blank;
    touched.current = false;
    setF(blank);
    setMediaById(() => ({}));
    setInsideById(() => ({}));
    setErrors({});
    setBrought([]);
    setDirty(false);
    setKept(false);
    setRound((n) => n + 1);
  };

  // The draft was sent, and the page closed before the answer came: is the product there?
  useEffect(() => {
    const id = first.id;
    if (!id) return;
    void api<{ id: string; name: LocalizedText }>(`/admin/products/${id}`)
      .then((p) => {
        // Written on since then: saving puts that on the same product.
        if (!first.asSent || gone.current || lock.current || newId.current !== id) return;
        if (touched.current) {
          newId.current = newKey();
          unanswered.current = false;
          keep();
        } else startOver();
        toast(fmt(t.alreadyAdded, { name: text(p.name) }));
      })
      .catch(() => undefined);
  }, []);

  // Closing the tab asks first when an existing product has changes that are not saved, or a photo is on its way.
  const unsafe = (Boolean(loaded) && dirty) || Object.values(photoState).includes("sending");
  useEffect(() => {
    if (!unsafe) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsafe]);

  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api<CategoryRow[]>("/admin/categories"), staleTime: 60_000 });

  // ——— Saving ———
  /** Goes to the first field that needs something, or to the list of what is wrong. */
  const showProblem = () =>
    // Twice: a closed part that holds the field opens first.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const seen = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].find((x) => x.offsetParent !== null);
        const field = seen("[aria-invalid=true]") ?? seen("[data-bad]") ?? seen("[data-errors]");
        field?.scrollIntoView({ block: "center" });
        field?.focus({ preventScroll: true });
      }),
    );
  const appetizersCategory = async () => {
    try {
      return (await api<{ id: string }>("/admin/categories", { method: "POST", body: APPETIZERS })).id;
    } catch (e) {
      // Someone else has just made it.
      const found = e instanceof ApiError && e.code === "slug_taken" ? (await api<CategoryRow[]>("/admin/categories")).find((x) => x.slug === APPETIZERS.slug) : undefined;
      if (found) return found.id;
      throw e;
    }
  };

  /** Says what is still missing, if anything is. */
  const refused = (status: string) => {
    const p = status === "ACTIVE" ? now.current : asBefore(now.current, wayNow.current, shelf.current);
    const onSale = p.variants.some((v) => v.isActive);
    const lacks = missing({ ...p, status }, status === "ACTIVE");
    // A product whose sizes were all taken away, with nothing in their place, would lose them for good.
    if (loaded?.variants.length && !p.variants.length && !p.basePriceMinor && wayNow.current !== "one" && !lacks.includes("price")) lacks.push("price");
    if (!lacks.length) return false;
    const at: Record<string, string> = {};
    const mark = (path: string) => (at[path] = c.errors.fieldMissing);
    if (lacks.includes("name")) mark("name");
    p.variants.forEach((v, i) => {
      if (lacks.includes("sizeName") && !hasText(v.name)) mark(`variants.${i}.name`);
      if (lacks.includes("price") && v.isActive && !(v.priceMinor > 0)) mark(`variants.${i}.priceMinor`);
      if (lacks.includes("stock") && v.isActive && v.stockQty === null) mark(`variants.${i}.stockQty`);
    });
    if (lacks.includes("price") && !onSale) mark("basePriceMinor");
    if (lacks.includes("stock") && !onSale) mark("stockQty");
    if (lacks.includes("answers"))
      p.optionGroups.forEach((g, i) => {
        if (!hasText(g.name)) mark(`optionGroups.${i}.name`);
        g.options.forEach((o, k) => !hasText(o.name) && mark(`optionGroups.${i}.options.${k}.name`));
      });
    toast(fmt(t.needsInvalid, { list: join(...lacks.map((k) => t.needs[k])) }), true);
    if (!gone.current) {
      setErrors(at);
      showProblem();
    }
    return true;
  };

  const save = async (to?: string) => {
    const status = to ?? now.current.status;
    if (lock.current || refused(status)) return;
    lock.current = true;
    if (keepAs) underway.add(keepAs);
    let leaving = false;
    // An earlier try without an answer: whatever is said this time, that one may have been added.
    const tried = unanswered.current;
    try {
      if (sending.current || waiting.current.length) {
        setBusy("photos");
        await new Promise<void>((go) => whenSent.current.push(go));
      }
      if ([...failed.current].some((id) => now.current.media.some((m) => m.mediaId === id))) {
        toast(t.photoFailed, true);
        return;
      }
      // The form was open while the photos travelled.
      if (refused(status)) return;
      setBusy("saving");
      if (now.current.categoryId === NEW_APPETIZERS) {
        const id = await appetizersCategory();
        edit((p) => ({ ...p, categoryId: id }));
      }
      const sent = now.current;
      const whole = asBefore(sent, wayNow.current, shelf.current);
      const body = toBody({ ...whole, status });
      if (!loaded) {
        // Kept with its id from here on: if the page is closed before the answer comes, the next try finds it.
        unanswered.current = true;
        sentForm.current = sent;
        keepNow();
      }
      const r = loaded ? await api<{ id: string; slug: string }>(`/admin/products/${loaded.id}`, { method: "PUT", body }) : await api<{ id: string; slug: string }>("/admin/products", { method: "POST", body: { ...body, id: newId.current } });
      // A new product is not saved twice: this form stays shut until the next page takes its place.
      leaving = !loaded;
      setErrors({});
      setDirty(false);
      drop();
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["categories"] });
      if (loaded) {
        // New sizes and answers have their own ids now: saving again must find them, not make them anew.
        const fresh = await qc.fetchQuery({ queryKey: ["product", loaded.id], queryFn: () => api<Loaded>(`/admin/products/${loaded.id}`), staleTime: 0, gcTime: 0 }).catch(() => null);
        if (fresh && now.current === sent) {
          const x = fromLoaded(fresh);
          now.current = x.form;
          setF(x.form);
          setMediaById((old) => ({ ...old, ...x.media }));
          setInsideById((old) => ({ ...old, ...x.inside }));
          setBrought([]);
          if (whole !== sent || !x.form.variants.length) setChosenWay(null);
          unkept.current = false;
        }
      }
      onSaved({ id: r.id, slug: r.slug, status: body.status, name: body.name, left: gone.current });
    } catch (e) {
      setErrors(toFieldErrors(e));
      toast(err(e), true);
      if (e instanceof ApiError && e.status < 500) {
        if (!loaded && !tried) {
          unanswered.current = false;
          keepNow();
        }
        if (!gone.current) showProblem();
      }
    } finally {
      if (keepAs) underway.delete(keepAs);
      if (!leaving) {
        lock.current = false;
        setBusy(null);
      }
    }
  };

  /** "variants.1.priceMinor" reads as "Sizes 2". */
  const where = (path: string) => {
    const [top, n] = path.split(".");
    const names: Record<string, string> = {
      name: ct.name,
      subtitle: ct.subtitle,
      slug: c.words.slug,
      basePriceMinor: ct.basePrice,
      compareAtMinor: ct.compareAt,
      variants: ct.variants,
      optionGroups: ct.optionGroups,
      media: ct.sections.pictures,
      ingredients: ct.ingredients,
      allergens: ct.contains,
      mayContain: ct.mayContain,
      anatomy: ct.sections.layers,
      bundleItems: ct.bundleItems,
      stockQty: t.stockNow,
      seo: ct.sections.seo,
      description: ct.description,
      story: ct.story,
    };
    const label = names[top ?? ""] ?? top ?? path;
    return n && /^\d+$/.test(n) ? `${label} ${Number(n) + 1}` : label;
  };

  return {
    f,
    set,
    edit,
    prefill,
    kind,
    way,
    setWay,
    setSizes,
    /** The full form changed the sizes: how it is sold follows from them again. */
    freeWay: () => setChosenWay(null),
    settleWay,
    loaded,
    dirty,
    kept,
    startOver,
    round,
    mediaById,
    insideById,
    /** Remembers a product put into a gift, for its name and picture. */
    know: (x: Inside) => setInsideById((old) => ({ ...old, [x.id]: x })),
    photos,
    bring,
    brought,
    errors,
    E: (path: string): string | undefined => errors[path],
    where,
    cats,
    busy,
    save,
  };
}
export type ProductForm = ReturnType<typeof useProductForm>;
