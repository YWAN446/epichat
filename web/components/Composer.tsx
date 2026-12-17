"use client";

import { useEffect, useLayoutEffect, useRef, type ClipboardEvent, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { ACCEPT, kindOf } from "@/lib/client/attachCounts";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  disabled: boolean;
  maxLength: number;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** The welcome's composer: taller, centered, no footer padding. */
  large?: boolean;
  /** What the empty box says; by default chat.composer's placeholder, or its "Working…" while disabled. */
  placeholder?: string;
  /** A file or a picture of counts was chosen or pasted (lib/client/attachCounts.ts); without it there is no attach button. */
  onAttach?: (file: File) => void;
  /** The file dialog was opened (true), or answered with a file or closed (false). */
  onPicking?: (open: boolean) => void;
  /** An attachment is being read: the button and Send wait. */
  attaching?: boolean;
  /** Said under the box: that a picture is being read, or what the last attachment added. */
  note?: string | null;
  /** A reply is in progress and can be stopped: Stop takes Send's place. */
  onStop?: () => void;
  /** Stop was pressed and the reply is being stored. */
  stopping?: boolean;
};

/** The tallest the box grows with its text before it scrolls. */
const MAX_BOX_PX = 220;

/** The message box and Send, shared by the welcome and the footer. */
export function Composer({ value, onChange, onSubmit, onKeyDown, disabled, maxLength, inputRef, large = false, placeholder, onAttach, onPicking, attaching = false, note, onStop, stopping = false }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const texts = useTexts();
  const chat = texts.chat;
  const t = chat.composer;

  // The box grows with what is in it, so attached counts can be read and checked before sending.
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    if (value.includes("\n") || box.scrollHeight > box.clientHeight + 2) box.style.height = `${Math.min(box.scrollHeight + 2, MAX_BOX_PX)}px`;
  }, [value, inputRef]);

  // React hears `cancel` only on a dialog element: a file dialog closed without a file says so here.
  useEffect(() => {
    const input = picker.current;
    if (!input || !onPicking) return;
    const cancelled = () => onPicking(false);
    input.addEventListener("cancel", cancelled);
    return () => input.removeEventListener("cancel", cancelled);
  }, [onPicking]);

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    // Cells copied from a spreadsheet come as text and as a picture of themselves: the text is the counts, so it is pasted as it is.
    if (event.clipboardData.getData("text/plain") !== "") return;
    const file = Array.from(event.clipboardData.files).find((candidate) => kindOf(candidate) !== null);
    if (!file || !onAttach || disabled || attaching) return;
    event.preventDefault();
    onAttach(file);
  }

  return (
    <div className={`mx-auto w-full max-w-[46rem] ${large ? "" : "px-4 pb-3"}`}>
      <form className="flex w-full items-end gap-2" onSubmit={onSubmit}>
        {onAttach && (
          <>
            <input
              ref={picker}
              type="file"
              accept={ACCEPT}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                onPicking?.(false);
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onAttach(file);
              }}
            />
            <button
              type="button"
              disabled={disabled || attaching}
              onClick={() => {
                onPicking?.(true);
                picker.current?.click();
              }}
              aria-label={attaching ? chat.attach.reading : chat.attach.label}
              title={chat.attach.label}
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-soft hover:border-accent hover:text-accent disabled:text-ink-faint disabled:hover:border-line"
            >
              {attaching ? (
                <span aria-hidden="true" className="text-sm">…</span>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5 12.4 20a5.5 5.5 0 0 1-7.8-7.8l8.9-8.8a3.7 3.7 0 0 1 5.2 5.2l-8.8 8.8a1.8 1.8 0 0 1-2.6-2.6l8-8" />
                </svg>
              )}
            </button>
          </>
        )}
        <textarea
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          disabled={disabled}
          rows={large ? 2 : 1}
          maxLength={maxLength}
          placeholder={placeholder ?? (disabled ? texts.common.working : t.placeholder)}
          aria-label={t.label}
          className={`flex-1 resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 disabled:text-ink-faint ${large ? "min-h-16 text-base shadow-sm" : "min-h-11"}`}
        />
        {onStop ? (
          <button type="button" onClick={onStop} disabled={stopping} aria-label={stopping ? t.stoppingReply : t.stopReply} className="flex items-center gap-2 rounded-full border border-ink bg-surface px-5 py-2.5 font-semibold text-ink hover:bg-paper-2 disabled:border-line disabled:text-ink-faint">
            <span aria-hidden="true" className="inline-block size-2.5 rounded-[2px] bg-current" />
            {stopping ? t.stopping : t.stop}
          </button>
        ) : (
          <button type="submit" disabled={disabled || attaching || !value.trim()} className="rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-deep disabled:bg-line disabled:text-ink-faint">
            {t.send}
          </button>
        )}
      </form>
      {/* always there, so a screen reader hears the text when it comes */}
      {onAttach && (
        <p role="status" className={note ? "mt-1.5 px-1 text-xs text-ink-soft" : "sr-only"}>
          {note ?? ""}
        </p>
      )}
    </div>
  );
}
