"use client";

import { useEffect, useRef, useState } from "react";
import { TURNSTILE_SCRIPT, noProof, proofSource, type Proof } from "@/lib/signIn/humanCheck";

/** The part of Cloudflare's Turnstile script this page uses. */
type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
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

export const ASKING = "Please confirm in the box below that you are a person. Then press the button again if nothing happens.";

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
        widget = turnstile.render(container, {
          sitekey: siteKey,
          action: "sign-in",
          appearance: "interaction-only",
          "response-field": false,
          callback: (token: string) => source.solved(token),
          "expired-callback": () => source.expired(),
          "error-callback": () => source.failed(),
          "unsupported-callback": () => source.gone(),
          "before-interactive-callback": () => {
            source.asking(true);
            setAsking(true);
          },
          "after-interactive-callback": () => {
            source.asking(false);
            setAsking(false);
          },
        });
      })
      .catch(() => source.gone());
    return () => {
      left = true;
      onProof(noProof);
      source.gone();
      if (widget !== null) window.turnstile?.remove(widget);
    };
  }, [siteKey, onProof]);

  if (!siteKey) return null;
  return (
    <div className="mt-4">
      <p role="status" className="mb-2 text-sm text-ink-soft empty:hidden">
        {asking ? ASKING : ""}
      </p>
      <div ref={box} />
    </div>
  );
}
