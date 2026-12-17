"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";

/**
 * The rest of a list, behind a control that stays under the list (manual testing, 2026-12-09): closed it reads `label`
 * ("Show all (N)") under the rows always shown; open, the rest follow those rows and the control, now below them all,
 * reads "Show fewer".
 *
 * Closed, the rest are hidden "until found", so the browser's find-in-page still reaches them where it can (as it did
 * when this was a <details>), and a match opens the list. Opened by the control, focus moves to the rows it revealed:
 * they come before the control in the page, and a screen reader would otherwise have to go back for them.
 */
export function ShowAll({ label, about, children }: { label: string; /** For screen readers: what the list is of. */ about: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rest = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);

  useEffect(() => {
    const element = rest.current;
    if (!element) return;
    if (open) {
      if (pressed.current) element.focus();
      pressed.current = false;
      return;
    }
    // React writes `hidden` as a plain attribute; the value that lets a search find the rows is set here
    element.setAttribute("hidden", "until-found");
    const found = () => setOpen(true);
    element.addEventListener("beforematch", found);
    return () => element.removeEventListener("beforematch", found);
  }, [open]);

  return (
    <>
      <div ref={rest} id={id} hidden={!open} tabIndex={-1} className="mt-1 outline-none">
        {children}
      </div>
      <ShowAllButton
        open={open}
        controls={id}
        label={label}
        about={about}
        onPress={() => {
          pressed.current = !open;
          setOpen(!open);
        }}
      />
    </>
  );
}

/** The control under the list: `label` while the rest is hidden, Show fewer once it is open. */
export function ShowAllButton({ open, controls, label, about, onPress }: { open: boolean; controls: string; label: string; about: string; onPress: () => void }) {
  const texts = useTexts();
  return (
    <button type="button" aria-expanded={open} aria-controls={controls} onClick={onPress} className="mt-1 cursor-pointer text-xs text-ink-faint underline-offset-2 hover:underline">
      {open ? texts.dashboard.showFewer : label}
      <span className="sr-only"> {about}</span>
    </button>
  );
}
