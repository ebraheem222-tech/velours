"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { createContext, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ALLERGEN_NAMES,
  cakeConfigSchema,
  previewSpec,
  quoteCake,
  type BuilderCatalog,
  type BuilderGroup,
  type BuilderOption,
  type CakeConfig,
  type MultiGroup,
  type QuoteError,
  type SingleGroup,
} from "@velours/shared";
import { api, ApiError } from "@/lib/client-api";
import { dayReason, errorText, fmt } from "@/lib/fmt";
import { formatDay } from "@/lib/format";
import { useAddToCart } from "@/lib/hooks";
import { useStore } from "@/lib/store-context";
import { useUi } from "@/lib/ui-store";
import { builderSpec } from "@/three/spec";
import type { StageLook } from "@/three/Stage";
import { FlatCake } from "./FlatCake";
import { defaultConfig, groupOptions, multiLimit, normalize, optionCost, optionState, sizeOptions, tierRange } from "./logic";

const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

const STEPS = ["shape", "inside", "outside", "decorate", "details", "when"] as const;
type Step = (typeof STEPS)[number];
const STORAGE_KEY = "vl_cake_design";

type View = "front" | "top" | "cut";
const VIEWS: Record<View, { azimuth: number; elevation: number; cut: boolean }> = {
  front: { azimuth: 70, elevation: 20, cut: false },
  top: { azimuth: 70, elevation: 62, cut: false },
  cut: { azimuth: 45, elevation: 24, cut: true },
};

type Design = { id: string; name: string; config: unknown; quoteMinor: number; updatedAt: string };
type Avail = { leadTimeHours: number; days: { day: string; open: boolean; reason: string | null }[] };

function hasWebGL(): boolean {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

export function CakeBuilder({ catalog, productId, look }: { catalog: BuilderCatalog; productId: string; look: StageLook }) {
  const { m, money, text, taxLabel } = useStore();
  const b = m.builder;
  const sp = useSearchParams();
  const ui = useUi();
  const qc = useQueryClient();
  const byKey = useMemo(() => new Map(catalog.options.map((o) => [o.key, o])), [catalog]);
  const name = (k: string | undefined) => (k ? text(byKey.get(k)?.name) : "");

  const [config, setConfig] = useState<CakeConfig>(() => defaultConfig(catalog));
  const [restored, setRestored] = useState(false);
  const [step, setStep] = useState<Step>("shape");
  const [view, setView] = useState<View>("front");
  const [day, setDay] = useState<string | null>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const panelTop = useRef<HTMLDivElement>(null);

  const set = (patch: Partial<CakeConfig>) => setConfig((c) => normalize({ ...c, ...patch }, catalog));
  const toggle = (g: MultiGroup, key: string) => setConfig((c) => normalize({ ...c, [g]: c[g].includes(key) ? c[g].filter((k) => k !== key) : [...c[g], key] }, catalog));

  // Saved designs (account or this browser) and the design being worked on.
  const designs = useQuery({ queryKey: ["designs"], queryFn: () => api<Design[]>("/builder/designs") });
  const wanted = sp.get("design");
  useEffect(() => {
    if (restored) return;
    if (wanted && !designs.data) return;
    const fromDesign = wanted ? designs.data?.find((d) => d.id === wanted)?.config : undefined;
    let raw: unknown = fromDesign;
    if (!raw) {
      try {
        raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      } catch {
        raw = null;
      }
    }
    const parsed = cakeConfigSchema.safeParse(raw);
    if (parsed.success) setConfig(normalize(parsed.data, catalog));
    setRestored(true);
  }, [restored, wanted, designs.data, catalog]);
  useEffect(() => {
    if (restored) localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }, [config, restored]);
  useEffect(() => setWebgl(hasWebGL()), []);

  const quote = useMemo(() => quoteCake(config, catalog), [config, catalog]);
  const shown = useDeferredValue(config);
  const pv = useMemo(() => previewSpec(shown, catalog), [shown, catalog]);
  const outline = String(byKey.get(shown.shape)?.render?.shape ?? "round");
  const spec = useMemo(() => builderSpec(pv, outline), [pv, outline]);
  const label = [config.tiers === 1 ? b.oneTier : fmt(b.tierCount, { n: config.tiers }), name(config.shape), name(config.frosting), name(config.color)].join(", ");

  const stepIndex = STEPS.indexOf(step);
  const go = (s: Step) => {
    setStep(s);
    const el = panelTop.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const add = useAddToCart();
  const addToBag = async () => {
    try {
      await add.mutateAsync({ productId, quantity: 1, cake: config });
      if (day) await api("/cart/day", { method: "PUT", body: { day } }).catch(() => undefined);
    } catch {
      // The hook already shows what went wrong.
    }
  };

  const errLine = (e: QuoteError) => {
    if (e.code === "incompatible" && e.keys?.length === 2) return `${b.errors.incompatible} ${name(e.keys[0])}, ${name(e.keys[1])}`;
    const vars = Object.fromEntries((e.keys ?? []).map((k, i) => [String(i), k]));
    return fmt(b.errors[e.code], vars);
  };

  const total = quote.ok ? money(quote.totalMinor) : "—";
  const servings = quote.ok ? fmt(b.servings, { n: quote.servings }) : "";

  return (
    <Ctx.Provider value={{ catalog, name }}>
    <div className="builder wrap">
      <div className="builder-stage-col">
        <div className="builder-stage" data-fly={productId}>
          {webgl ? (
            <Stage spec={spec} look={look} label={label} interactive scene="builder" cut={VIEWS[view].cut} azimuth={VIEWS[view].azimuth} elevation={VIEWS[view].elevation} zoom={1.42} className="h-full w-full" />
          ) : (
            <div className="builder-flat">
              <FlatCake pv={pv} outline={outline} label={label} />
            </div>
          )}
          {webgl ? (
            <div className="builder-views" role="radiogroup" aria-label={b.view}>
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}>
                  {b[v]}
                </button>
              ))}
            </div>
          ) : null}
          <p className="builder-hint small">{webgl === false ? b.noWebgl : webgl ? b.rotate : ""}</p>
        </div>
        <p className="builder-disclaimer small">{b.disclaimer}</p>
      </div>

      <div className="builder-panel" ref={panelTop}>
        <ol className="builder-steps scrollbar-none">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" aria-current={s === step ? "step" : undefined} onClick={() => go(s)}>
                <span className="num" aria-hidden="true">
                  {i + 1}
                </span>
                {b.steps[s]}
              </button>
            </li>
          ))}
        </ol>

        <div className="builder-step" key={step}>
          <h2 className="display t-3">{b.steps[step]}</h2>
          <p className="small muted mt-1">{fmt(m.checkout.stepOf, { n: stepIndex + 1, total: STEPS.length })}</p>

          {step === "shape" ? (
            <>
              <Tiles group="shape" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ shape: k })} />
              <Tiers config={config} catalog={catalog} onPick={(n) => set({ tiers: n })} />
              <Sizes config={config} catalog={catalog} onPick={(k) => set({ size: k })} />
            </>
          ) : null}
          {step === "inside" ? (
            <>
              <Tiles group="sponge" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ sponge: k })} swatch />
              <Tiles group="filling" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ filling: k })} swatch />
            </>
          ) : null}
          {step === "outside" ? (
            <>
              <Tiles group="frosting" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ frosting: k })} />
              <Swatches group="color" config={config} catalog={catalog} onPick={(k) => set({ color: k })} />
              <Swatches group="decorColor" config={config} catalog={catalog} onPick={(k) => set({ decorColor: k })} />
            </>
          ) : null}
          {step === "decorate" ? (
            <>
              {(["topping", "fruit", "chocolate"] as const).map((g) => (
                <Multi key={g} group={g} config={config} catalog={catalog} quote={quote} onToggle={(k) => toggle(g, k)} />
              ))}
              <Tiles group="candles" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ candles: k })} />
            </>
          ) : null}
          {step === "details" ? (
            <>
              <Tiles group="occasion" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ occasion: k })} compact />
              <Inscription config={config} max={catalog.settings.inscriptionMaxLength} price={catalog.settings.inscriptionMinor} error={quote.ok ? undefined : quote.errors.find((e) => e.field === "inscription")} onChange={(v) => set({ inscription: v })} errLine={errLine} />
              <Tiles group="packaging" config={config} catalog={catalog} quote={quote} onPick={(k) => set({ packaging: k })} />
              <div className="field mt-8">
                <label htmlFor="cb-notes">
                  {b.instructions} <span className="muted font-normal">({m.common.optional})</span>
                </label>
                <textarea id="cb-notes" className="textarea" rows={4} maxLength={1000} dir="auto" value={config.instructions} onChange={(e) => set({ instructions: e.target.value })} />
              </div>
              {catalog.settings.allowReferenceImage ? <Reference id={config.referenceImageId ?? null} onChange={(id) => set({ referenceImageId: id })} /> : null}
            </>
          ) : null}
          {step === "when" ? (
            <Summary
              config={config}
              quote={quote}
              day={day}
              setDay={setDay}
              designs={designs.data ?? []}
              onLoad={(d) => {
                const parsed = cakeConfigSchema.safeParse(d.config);
                if (parsed.success) {
                  setConfig(normalize(parsed.data, catalog));
                  go("shape");
                }
              }}
              onSaved={() => {
                void qc.invalidateQueries({ queryKey: ["designs"] });
                ui.toast({ text: b.savedDesign, tone: "ok" });
              }}
            />
          ) : null}

          {!quote.ok ? (
            <div className="notice mt-8" role="alert">
              <p>{b.invalid}</p>
              <ul className="mt-2 list-disc ps-5">
                {quote.errors.map((e, i) => (
                  <li key={i}>{errLine(e)}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="builder-foot">
          <div className="builder-price" aria-live="polite">
            <span className="small muted">{b.price}</span>
            <span className="num t-price">{total}</span>
            <span className="small muted">
              {servings}
              {taxLabel ? `, ${taxLabel}` : ""}
            </span>
          </div>
          <div className="flex flex-wrap gap-3">
            {stepIndex > 0 ? (
              <button type="button" className="btn btn-quiet" onClick={() => go(STEPS[stepIndex - 1]!)}>
                {m.common.back}
              </button>
            ) : null}
            {stepIndex < STEPS.length - 1 ? (
              <button type="button" className="btn btn-quiet" onClick={() => go(STEPS[stepIndex + 1]!)}>
                {m.common.next}
              </button>
            ) : null}
            <button type="button" className={`btn ${step === "when" ? "btn-primary" : "btn-quiet"}`} disabled={!quote.ok || add.isPending} onClick={addToBag}>
              {add.isPending ? <span className="spinner" /> : null}
              {b.add}
            </button>
          </div>
        </div>
      </div>

      <div className="builder-bar">
        <span>
          <span className="num block font-medium">{total}</span>
          <span className="small muted">{servings}</span>
        </span>
        {stepIndex < STEPS.length - 1 ? (
          <button type="button" className="btn btn-primary" onClick={() => go(STEPS[stepIndex + 1]!)}>
            {m.common.next}: {b.steps[STEPS[stepIndex + 1]!]}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!quote.ok || add.isPending} onClick={addToBag}>
            {b.add}
          </button>
        )}
      </div>
    </div>
    </Ctx.Provider>
  );
}

// ——— Parts ———

type Quote = ReturnType<typeof quoteCake>;
const Ctx = createContext<{ catalog: BuilderCatalog; name: (k: string | undefined) => string }>(null as never);

function useParts() {
  const store = useStore();
  const ctx = useContext(Ctx);
  const b = store.m.builder;
  const reasonText = (o: BuilderOption, c: CakeConfig): string | null => {
    const st = optionState(c, ctx.catalog, o);
    if (!st.disabled || !st.reason) return null;
    if (st.reason.code === "with") return fmt(b.notWith, { name: ctx.name(st.reason.other) });
    if (st.reason.code === "shape") return b.notShape;
    return null;
  };
  const costText = (o: BuilderOption, q: Quote): string => {
    const c = optionCost(o, q);
    return c > 0 ? `+${store.money(c)}` : b.included;
  };
  return { ...store, ...ctx, b, reasonText, costText };
}

function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="builder-group">
      <legend className="builder-legend">
        <span>{title}</span>
        {note ? <span className="small muted font-normal">{note}</span> : null}
      </legend>
      {children}
    </fieldset>
  );
}

function Tiles({
  group,
  config: c,
  catalog: cat,
  quote: q,
  onPick,
  swatch,
  compact,
}: {
  group: SingleGroup;
  config: CakeConfig;
  catalog: BuilderCatalog;
  quote: Quote;
  onPick: (k: string) => void;
  swatch?: boolean;
  compact?: boolean;
}) {
  const { b, text, reasonText, costText } = useParts();
  const opts = groupOptions(cat, group);
  const priced = !compact && opts.some((o) => optionCost(o, q) > 0);
  return (
    <Group title={b.groups[group as keyof typeof b.groups]}>
      <div className={compact ? "opt-chips" : "opt-grid"}>
        {opts.map((o) => {
          const st = optionState(c, cat, o);
          const why = reasonText(o, c);
          return (
            <label key={o.key} className={compact ? "opt-chip" : "opt"} data-disabled={st.disabled || undefined}>
              <input type="radio" name={`cb-${group}`} className="sr-only" checked={c[group] === o.key} disabled={st.disabled} onChange={() => onPick(o.key)} />
              {swatch && o.color ? <span className="opt-swatch" style={{ background: o.color }} aria-hidden="true" /> : null}
              <span className="opt-name">{text(o.name)}</span>
              {priced ? <span className="opt-cost small num">{costText(o, q)}</span> : null}
              {why ? <span className="opt-why small">{why}</span> : null}
            </label>
          );
        })}
      </div>
    </Group>
  );
}

function Swatches({ group, config: c, catalog: cat, onPick }: { group: "color" | "decorColor"; config: CakeConfig; catalog: BuilderCatalog; onPick: (k: string) => void }) {
  const { b, text, name } = useParts();
  const opts = groupOptions(cat, group);
  return (
    <Group title={b.groups[group]} note={name(c[group])}>
      <div className="swatches">
        {opts.map((o) => (
          <label key={o.key} className="swatch" title={text(o.name)}>
            <input type="radio" name={`cb-${group}`} className="sr-only" checked={c[group] === o.key} onChange={() => onPick(o.key)} />
            <span className="swatch-dot" style={{ background: o.color ?? "#ccc" }} aria-hidden="true" />
            <span className="sr-only">{text(o.name)}</span>
          </label>
        ))}
      </div>
    </Group>
  );
}

function Tiers({ config: c, catalog: cat, onPick }: { config: CakeConfig; catalog: BuilderCatalog; onPick: (n: number) => void }) {
  const { b } = useParts();
  const { min, max } = tierRange(c, cat);
  const counts = Array.from({ length: cat.settings.maxTiers }, (_, i) => i + 1);
  const limited = min > 1 || max < cat.settings.maxTiers;
  return (
    <Group title={b.groups.tiers} note={limited ? fmt(b.errors.tiers_out_of_range, { 0: min, 1: max }) : undefined}>
      <div className="opt-chips">
        {counts.map((n) => (
          <label key={n} className="opt-chip" data-disabled={n < min || n > max || undefined}>
            <input type="radio" name="cb-tiers" className="sr-only" checked={c.tiers === n} disabled={n < min || n > max} onChange={() => onPick(n)} />
            <span className="opt-name">{n === 1 ? b.oneTier : fmt(b.tierCount, { n })}</span>
          </label>
        ))}
      </div>
    </Group>
  );
}

function Sizes({ config: c, catalog: cat, onPick }: { config: CakeConfig; catalog: BuilderCatalog; onPick: (k: string) => void }) {
  const { b, money } = useParts();
  const sizes = sizeOptions(cat);
  return (
    <Group title={b.groups.size}>
      <div className="opt-grid">
        {sizes.map((o, i) => {
          const small = i < c.tiers - 1;
          const alt = small ? null : quoteCake(normalize({ ...c, size: o.key }, cat), cat);
          return (
            <label key={o.key} className="opt" data-disabled={small || undefined}>
              <input type="radio" name="cb-size" className="sr-only" checked={c.size === o.key} disabled={small} onChange={() => onPick(o.key)} />
              <span className="opt-name num">{fmt(b.diameter, { n: o.size!.diameterCm })}</span>
              {alt?.ok ? <span className="opt-cost small num">{money(alt.totalMinor)}</span> : null}
              <span className="opt-why small">{small ? fmt(b.tooSmall, { n: c.tiers }) : alt?.ok ? fmt(b.servings, { n: alt.servings }) : ""}</span>
            </label>
          );
        })}
      </div>
    </Group>
  );
}

function Multi({ group, config: c, catalog: cat, quote: q, onToggle }: { group: MultiGroup; config: CakeConfig; catalog: BuilderCatalog; quote: Quote; onToggle: (k: string) => void }) {
  const { b, text, reasonText, costText } = useParts();
  const opts = groupOptions(cat, group);
  const limit = multiLimit(cat, group);
  return (
    <Group title={b.groups[group]} note={`${fmt(b.upTo, { n: limit })} (${c[group].length}/${limit})`}>
      <div className="opt-grid">
        {opts.map((o) => {
          const st = optionState(c, cat, o);
          const why = reasonText(o, c);
          return (
            <label key={o.key} className="opt" data-disabled={st.disabled || undefined}>
              <input type="checkbox" className="sr-only" checked={c[group].includes(o.key)} disabled={st.disabled} onChange={() => onToggle(o.key)} />
              {o.color ? <span className="opt-swatch" style={{ background: o.color }} aria-hidden="true" /> : null}
              <span className="opt-name">{text(o.name)}</span>
              <span className="opt-cost small num">{costText(o, q)}</span>
              {why ? <span className="opt-why small">{why}</span> : null}
            </label>
          );
        })}
      </div>
    </Group>
  );
}

function Summary({
  config: c,
  quote: q,
  day: d,
  setDay: pickDay,
  designs: saved,
  onLoad,
  onSaved,
}: {
  config: CakeConfig;
  quote: Quote;
  day: string | null;
  setDay: (d: string | null) => void;
  designs: Design[];
  onLoad: (d: Design) => void;
  onSaved: () => void;
}) {
  const { b, m, text, money, name } = useParts();
  return (
    <>
      {q.ok ? (
        <>
          <dl className="builder-lines">
            {q.lines.map((l) => (
              <div key={`${l.group}-${l.key}`}>
                <dt>{l.group === "base" ? `${text(l.name)}, ${q.tiers.map((t) => fmt(b.diameter, { n: t.diameterCm })).join(" / ")}` : text(l.name)}</dt>
                <dd className="num">{money(l.amountMinor)}</dd>
              </div>
            ))}
            <div className="builder-lines-total">
              <dt>{m.cart.total}</dt>
              <dd className="num">{money(q.totalMinor)}</dd>
            </div>
          </dl>
          <dl className="builder-facts">
            <div>
              <dt>{b.groups.sponge}</dt>
              <dd>{name(c.sponge)}</dd>
            </div>
            <div>
              <dt>{b.groups.filling}</dt>
              <dd>{name(c.filling)}</dd>
            </div>
            <div>
              <dt>{b.groups.occasion}</dt>
              <dd>{name(c.occasion)}</dd>
            </div>
            {c.inscription ? (
              <div>
                <dt>{b.inscription}</dt>
                <dd dir="auto">{c.inscription}</dd>
              </div>
            ) : null}
          </dl>
          <div className="mt-8">
            <h3 className="font-medium">{m.product.allergens}</h3>
            <p className="mt-2">{q.allergens.length ? q.allergens.map((a) => text(ALLERGEN_NAMES[a])).join(", ") : "—"}</p>
            <p className="small muted mt-2">{b.allergenNote}</p>
          </div>
          <Dates config={c} lead={q.leadTimeHours} day={d} setDay={pickDay} />
        </>
      ) : null}
      <SaveDesign config={c} disabled={!q.ok} onSaved={onSaved} />
      {saved.length ? (
        <div className="mt-8">
          <h3 className="font-medium">{b.designs}</h3>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {saved.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                <span>
                  <span className="block">{s.name}</span>
                  <span className="small muted num">{money(s.quoteMinor)}</span>
                </span>
                <button type="button" className="link small" onClick={() => onLoad(s)}>
                  {b.load}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function Dates({ config: c, lead, day: d, setDay: pickDay }: { config: CakeConfig; lead: number; day: string | null; setDay: (d: string | null) => void }) {
  const { b, m, locale } = useParts();
  const key = JSON.stringify({ ...c, inscription: "", instructions: "" });
  const avail = useQuery({
    queryKey: ["builder-availability", key],
    queryFn: () => api<Avail>("/builder/availability", { method: "POST", body: { config: c, fulfillment: "PICKUP" } }),
    staleTime: 60_000,
  });
  const days = avail.data?.days ?? [];
  const first = days.find((x) => x.open);
  return (
    <div className="mt-8">
      <h3 className="font-medium">{b.chooseDay}</h3>
      <p className="small muted mt-1">
        {fmt(b.lead, { n: lead })}
        {first ? ` ${fmt(b.earliest, { date: formatDay(first.day, locale, { weekday: "long", day: "numeric", month: "long" }) })}` : ""}
      </p>
      {avail.isLoading ? (
        <div className="skeleton mt-3 h-20" />
      ) : (
        <div className="day-picker scrollbar-none mt-3" role="radiogroup" aria-label={b.chooseDay}>
          {days.map((x) => (
            <button key={x.day} type="button" role="radio" aria-checked={d === x.day} disabled={!x.open} className="day" onClick={() => pickDay(d === x.day ? null : x.day)}>
              <span className="small">{formatDay(x.day, locale, { weekday: "short" })}</span>
              <span className="num text-xl">{formatDay(x.day, locale, { day: "numeric" })}</span>
              <span className="small">{x.open ? formatDay(x.day, locale, { month: "short" }) : dayReason(x.reason, m)}</span>
            </button>
          ))}
        </div>
      )}
      <p className="small muted mt-2">{d ? fmt(b.dateOk, { date: formatDay(d, locale, { weekday: "long", day: "numeric", month: "long" }) }) : b.dayNote}</p>
    </div>
  );
}

function SaveDesign({ config: c, disabled, onSaved }: { config: CakeConfig; disabled: boolean; onSaved: () => void }) {
  const { b, m, name } = useParts();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(name(c.occasion));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api("/builder/designs", { method: "POST", body: { name: title.trim(), config: c } }),
    onSuccess: () => {
      setOpen(false);
      onSaved();
    },
    onError: (e) => setError(errorText(m, e instanceof ApiError ? e.code : undefined)),
  });
  if (!open) {
    return (
      <button type="button" className="btn btn-quiet mt-8" disabled={disabled} onClick={() => setOpen(true)}>
        {b.save}
      </button>
    );
  }
  return (
    <form
      className="mt-8 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (title.trim()) save.mutate();
      }}
    >
      <div className="field min-w-[14rem] flex-1">
        <label htmlFor="cb-design-name">{b.designName}</label>
        <input id="cb-design-name" className="input" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </div>
      <button type="submit" className="btn btn-primary" disabled={save.isPending || !title.trim()}>
        {m.common.save}
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
        {m.common.cancel}
      </button>
      {error ? (
        <p className="field-error w-full" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function Inscription({
  config,
  max,
  price,
  error,
  onChange,
  errLine,
}: {
  config: CakeConfig;
  max: number;
  price: number;
  error?: QuoteError;
  onChange: (v: string) => void;
  errLine: (e: QuoteError) => string;
}) {
  const { m, money } = useStore();
  const b = m.builder;
  return (
    <div className="field builder-group">
      <label htmlFor="cb-inscription" className="builder-legend">
        <span>{b.inscription}</span>
        <span className="small muted font-normal">{price > 0 ? `+${money(price)}` : ""}</span>
      </label>
      <input
        id="cb-inscription"
        className="input"
        dir="auto"
        maxLength={max + 10}
        value={config.inscription}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby="cb-inscription-count"
      />
      <p id="cb-inscription-count" className={`small ${config.inscription.length > max ? "field-error" : "muted"}`}>
        {error ? errLine(error) : fmt(b.chars, { n: config.inscription.length, max })}
      </p>
    </div>
  );
}

function Reference({ id, onChange }: { id: string | null; onChange: (id: string | null) => void }) {
  const { m } = useStore();
  const b = m.builder;
  const [error, setError] = useState<string | null>(null);
  const up = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api<{ mediaId: string }>("/builder/reference", { method: "POST", form });
    },
    onSuccess: (r) => onChange(r.mediaId),
    onError: (e) => setError(errorText(m, e instanceof ApiError ? e.code : undefined)),
  });
  return (
    <div className="builder-group">
      <p className="builder-legend">
        <span>{b.reference}</span>
        <span className="small muted font-normal">{m.common.optional}</span>
      </p>
      {id ? (
        <p className="flex items-center gap-4">
          <span>{b.referenceUploaded}</span>
          <button type="button" className="link small" onClick={() => onChange(null)}>
            {m.common.remove}
          </button>
        </p>
      ) : (
        <label className="btn btn-quiet w-fit cursor-pointer">
          {up.isPending ? <span className="spinner" /> : null}
          {up.isPending ? b.uploading : b.upload}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              setError(null);
              if (!f) return;
              if (f.size > 8 * 1024 * 1024) return setError(m.errors.upload_failed ?? m.common.error);
              up.mutate(f);
            }}
          />
        </label>
      )}
      <p className="small muted mt-2">{b.referenceHint}</p>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type { BuilderGroup };
