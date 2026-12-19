"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { IconClose } from "../Icons";

/**
 * A modal panel built on the native <dialog>: the browser traps focus inside, Escape closes it and
 * focus returns to the button that opened it.
 */
export function Sheet({
  open,
  onClose,
  side = "end",
  label,
  closeLabel,
  children,
  className,
  hideClose,
}: {
  open: boolean;
  onClose: () => void;
  side?: "end" | "start" | "top" | "center" | "bottom";
  label: string;
  closeLabel: string;
  children: ReactNode;
  className?: string;
  hideClose?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      document.documentElement.style.overflow = "hidden";
    }
    if (!open && d.open) d.close();
    if (!open) document.documentElement.style.overflow = "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`sheet sheet-${side} ${className ?? ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-body">
        {hideClose ? null : (
          <button type="button" className="icon-btn sheet-close" onClick={onClose} aria-label={closeLabel}>
            <IconClose />
          </button>
        )}
        {open ? children : null}
      </div>
    </dialog>
  );
}
