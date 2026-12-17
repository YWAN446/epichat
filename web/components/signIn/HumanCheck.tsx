"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { TURNSTILE_SCRIPT, noProof, proofSource, widgetOptions, type Proof } from "@/lib/signIn/humanCheck";

/** The part of Cloudflare's Turnstile script this page uses. */
type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string | null | undefined;
  reset(widget: string): void;
  remove(widget: string): void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

/** Cloudflare's script, added to the page once. A blocked or failed load can be tried again by the next form. */
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    const failed = () => {
      loading = null;
      script.remove();
      reject(new Error("the check did not load"));
    };
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : failed());
    script.onerror = failed;
    document.head.appendChild(script);
  });
  return loading;
}

type Props = {
  /** Turnstile's site key; null when the check is not set up, and then nothing is drawn. */
  siteKey: string | null;
  /** Given the way to get a proof once the widget is there, and `noProof` when it goes. Must stay the same function between renders. */
  onProof: (proof: Proof) => void;
};

/**
 * The check that a person is at the sign-in form (lib/signIn/humanCheck.ts). Most people never see it: the widget shows
 * itself only when it wants the person to do something.
 */
export function HumanCheck({ siteKey, onProof }: Props) {
  const t = useTexts().signIn;
  // The widget's own words (its prompt, its error) in the page's language rather than the browser's.
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const container = box.current;
    if (!siteKey || !container) return;
    let widget: string | null = null;
    let left = false;
    // Asked for after the widget's own callback has returned, never from inside it.
    const source = proofSource(() => setTimeout(() => widget !== null && window.turnstile?.reset(widget), 0));
    onProof(source.take);
    loadTurnstile()
      .then((turnstile) => {
        if (left) return;
        const drawn = turnstile.render(
          container,
          widgetOptions(siteKey, {
            source,
            note(on) {
              setAsking(on);
              // the box is under the form, which a phone's keyboard can hide
              if (on) container.scrollIntoView({ block: "nearest" });
            },
          }, locale),
        );
        if (typeof drawn === "string") widget = drawn;
        else source.gone();
      })
      .catch(() => source.gone());
    return () => {
      left = true;
      onProof(noProof);
      source.gone();
      const drawn = widget;
      widget = null;
      if (drawn !== null) window.turnstile?.remove(drawn);
    };
  }, [siteKey, onProof, locale]);

  if (!siteKey) return null;
  return (
    <div className="mt-4">
      <p role="status" className="mb-2 text-sm text-ink-soft empty:hidden">
        {asking ? t.humanCheckAsking : ""}
      </p>
      <div ref={box} />
    </div>
  );
}
