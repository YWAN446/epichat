"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * The rest of a list, behind a control that stays under the list (manual testing, 2026-12-09): closed it reads `label`
 * ("Show all (N)") under the rows always shown; open, the rest follow those rows as one list and the control, now below
 * them all, reads "Show fewer". The rest stay in the page while closed (hidden), so a search or a print finds them.
 */
export function ShowAll({ label, about, children }: { label: string; /** For screen readers: what the list is of. */ about: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div id={id} hidden={!open} className="mt-1">
        {children}
      </div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="mt-1 cursor-pointer text-xs text-ink-faint underline-offset-2 hover:underline">
        {open ? "Show fewer" : label}
        <span className="sr-only"> {about}</span>
      </button>
    </>
  );
}
