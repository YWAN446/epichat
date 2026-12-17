"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { initialOf } from "@/lib/client/account";
import { dropDraft } from "@/lib/client/draftText";
import { createClient } from "@/lib/supabase/client";

type Props = {
  email: string;
  /** The team's contact address; without one there is no Contact support item. */
  contactEmail: string;
  /** The project website, opened in a new tab. */
  websiteUrl: string;
  /** Profile: the owner opens the Dashboard's Profile tab. */
  onProfile: () => void;
  /** A researcher's account: an item for the researcher view, which other accounts cannot open. */
  researcher?: boolean;
};

const ITEM = "block w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-paper-2 focus-visible:bg-paper-2 focus-visible:outline-none";

/**
 * The bottom of the left column: the participant behind an avatar, and a menu
 * of the places the chat itself does not show. Escape or a press outside
 * closes it; the arrow keys, Home, and End move between its items.
 */
export function AccountMenu({ email, contactEmail, websiteUrl, onProfile, researcher }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        // The innermost popup only: the shell's Escape listener on window would also close the drawer around the menu.
        event.stopPropagation();
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    list.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function items(): HTMLElement[] {
    return Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const all = items();
    if (all.length === 0) return;
    const index = all.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (index + 1) % all.length;
    else if (event.key === "ArrowUp") next = (index - 1 + all.length) % all.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = all.length - 1;
    if (next === null) return;
    event.preventDefault();
    all[next].focus();
  }

  async function signOut() {
    dropDraft();
    await createClient().auth.signOut();
    router.replace("/sign-in");
    router.refresh();
  }

  /** A link was followed: the page changes, so focus is left alone. */
  const close = () => setOpen(false);
  /** A button item: the menu closes, focus returns to the toggle, then the action runs. */
  const choose = (action: () => void) => () => {
    setOpen(false);
    toggle.current?.focus();
    action();
  };

  return (
    <div ref={root} className="relative border-t border-line p-2">
      {open && (
        <AccountMenuItems
          ref={list}
          onKeyDown={onKeyDown}
          contactEmail={contactEmail}
          websiteUrl={websiteUrl}
          researcher={researcher}
          onProfile={choose(onProfile)}
          onSignOut={choose(() => void signOut())}
          onFollow={close}
        />
      )}
      <button ref={toggle} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((state) => !state)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-paper-2">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{initialOf(email)}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-ink">{email}</span>
        <span aria-hidden="true" className="text-ink-faint">{open ? "▾" : "▴"}</span>
      </button>
    </div>
  );
}

type ItemsProps = Pick<Props, "contactEmail" | "websiteUrl" | "researcher"> & {
  /** The two button items, and a link followed (the page changes). */
  onProfile: () => void;
  onSignOut: () => void;
  onFollow: () => void;
  ref?: Ref<HTMLDivElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
};

/** The open menu's items. */
export function AccountMenuItems({ contactEmail, websiteUrl, researcher, onProfile, onSignOut, onFollow, ref, onKeyDown }: ItemsProps) {
  const texts = useTexts();
  const t = texts.sidebar.account;
  return (
    <div ref={ref} role="menu" aria-label={t.label} onKeyDown={onKeyDown} className="absolute right-2 bottom-full left-2 mb-1 rounded-xl border border-line bg-surface p-1 shadow-lg">
      <button type="button" role="menuitem" onClick={onProfile} className={ITEM}>{t.profile}</button>
      {/* Also how a participant from before passwords sets a first one: the form emails a code, then asks for the password. */}
      <Link role="menuitem" href="/sign-in?mode=reset" onClick={onFollow} className={ITEM}>{t.password}</Link>
      <Link role="menuitem" href="/tutorial?entry=menu" onClick={onFollow} className={ITEM}>{t.tutorial}</Link>
      {contactEmail && (
        <a role="menuitem" href={`mailto:${contactEmail}`} onClick={onFollow} className={ITEM}>{t.contactSupport}</a>
      )}
      <Link role="menuitem" href="/consent" onClick={onFollow} className={ITEM}>{t.usabilityStudy}</Link>
      <a role="menuitem" href={websiteUrl} target="_blank" rel="noreferrer" onClick={onFollow} className={ITEM}>{t.homepage}</a>
      {/* the researcher view's own pages stay in English */}
      {researcher && <Link role="menuitem" href="/admin" onClick={onFollow} className={ITEM}>{t.researcherView}</Link>}
      <button type="button" role="menuitem" onClick={onSignOut} className={ITEM}>{texts.common.signOut}</button>
    </div>
  );
}
