"use client";

import { useStore } from "@/lib/store-context";
import { switchMode, useMode } from "@/lib/theme-mode";

/** Light or dark, for themes that come in both. The sun slides behind the moon as it changes. */
export function ThemeSwitch() {
  const { m, faces } = useStore();
  const mode = useMode();
  if (!faces) return null;
  const next = mode === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="icon-btn theme-switch"
      aria-label={next === "dark" ? m.common.toDark : m.common.toLight}
      title={next === "dark" ? m.common.toDark : m.common.toLight}
      onClick={(e) => switchMode(faces[next], e.currentTarget.getBoundingClientRect())}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <mask id="ts-moon">
          <rect width="24" height="24" fill="#fff" />
          <circle className="ts-bite" cx="17" cy="7.5" r="5.6" fill="#000" />
        </mask>
        <circle className="ts-disc" cx="12" cy="12" r="4.6" fill="currentColor" stroke="none" mask="url(#ts-moon)" />
        <g className="ts-rays">
          <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4" />
        </g>
      </svg>
    </button>
  );
}
