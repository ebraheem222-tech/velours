"use client";

/** A row of filter tabs, each with an optional count. */
export function StateTabs({ value, options, onChange, label }: { value: string; options: { value: string; label: string; count?: number }[]; onChange: (v: string) => void; label?: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined ? <span className="tab-count num">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
