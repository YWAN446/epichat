/**
 * The check that a person, not a program, is at the sign-in form (the owner, 2026-12-16: sign-up is open to any address, and
 * every account can spend the shared budget). The check is Cloudflare Turnstile; Supabase Auth verifies its answer. Once the
 * check is switched on in the Supabase project, every request that makes an account, signs in with a password, or sends an
 * email (a code, a confirmation, a password reset) must carry a proof, and each proof works for one request only.
 *
 * This file holds the part with no browser in it: keeping the widget's latest proof and handing each one out once.
 * components/signIn/HumanCheck.tsx draws the widget and feeds it. Without a site key (TURNSTILE_SITE_KEY unset) there is no
 * widget and no proof, and the form works as it did before.
 */

import type { Locale } from "../i18n/locales";

/** Turnstile's script, loaded from Cloudflare as it asks (never copied or proxied), for widgets the page draws itself. */
export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long a request waits for a proof that is not ready yet: the widget usually answers within a second or two. */
export const PROOF_WAIT_MS = 15_000;
/** And while the widget is asking the person to do something, which takes them a moment. Both are counted from when the request asked. */
export const PROOF_WAIT_ASKING_MS = 120_000;

/**
 * One proof for one request, or null when there is none to give: the check is not set up, the widget could not load, or it
 * did not answer in time. The request is then sent without one, and Supabase decides: it goes through while the check is off
 * in the project, and is refused with `captcha_failed` while it is on.
 */
export type Proof = () => Promise<string | null>;
export const noProof: Proof = async () => null;

/** A proof is good for five minutes. The widget replaces it before then, but a tab that slept may hand over an old one. */
export const PROOF_LIFE_MS = 280_000;

type Timers = { set(run: () => void, ms: number): unknown; clear(handle: unknown): void; now(): number };
const CLOCK: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>), now: () => Date.now() };

/**
 * Whether a failure the widget reports can pass by itself. Turnstile's codes starting 300 and 600 are a challenge that
 * failed, which it tries again; every other code is the set-up (a wrong key, a hostname outside the widget's list, the
 * challenge frame blocked, a wrong clock), which no waiting mends.
 */
export function passingFailure(code: unknown): boolean {
  const text = String(code ?? "");
  return text === "" || text.startsWith("300") || text.startsWith("600");
}

export type ProofSource = {
  /** The widget solved a challenge: its proof is kept for the next request, or given to one that is waiting. */
  solved(token: string): void;
  /** The proof in hand is too old to use; the widget makes a new one by itself. */
  expired(): void;
  /** A challenge failed. With a code that says the set-up is wrong, the widget is given up on: see `gone`. */
  failed(code?: unknown): void;
  /** The widget started or stopped asking the person to do something. */
  asking(on: boolean): void;
  /** The widget cannot work here (it did not load, the set-up is wrong, or the browser is not supported), or the form is gone: nobody waits any more. */
  gone(): void;
  take: Proof;
};

/**
 * Keeps the widget's proof and hands each one out once. `renew` asks the widget for the next proof; it is called whenever one
 * is handed out, so a second request of the same form (a password sign-in that turns into "send the confirmation again", or
 * "Send a new code") has its own.
 *
 * A request waits for a proof that is not there yet, up to a limit counted from when it asked: PROOF_WAIT_MS, or
 * PROOF_WAIT_ASKING_MS while the widget is asking the person to do something. After a wait that ended with nothing, later
 * requests do not wait again until the widget shows it is alive, so a widget that never answers costs one wait and not one
 * for every press.
 */
export function proofSource(renew: () => void, timers: Timers = CLOCK): ProofSource {
  let token: { value: string; at: number } | null = null;
  let asking = false;
  let gone = false;
  /** The last wait ended with nothing, and the widget has not answered since. */
  let silent = false;
  type Waiter = { resolve(token: string | null): void; timer: unknown; since: number };
  const waiting: Waiter[] = [];

  const giveUp = (waiter: Waiter) => {
    timers.clear(waiter.timer);
    const at = waiting.indexOf(waiter);
    if (at >= 0) waiting.splice(at, 1);
    waiter.resolve(null);
  };
  /** Sets the waiter's timer to what is left of its limit, which depends on whether the widget is asking. */
  const arm = (waiter: Waiter) => {
    timers.clear(waiter.timer);
    const left = (asking ? PROOF_WAIT_ASKING_MS : PROOF_WAIT_MS) - (timers.now() - waiter.since);
    if (left <= 0) {
      silent = true;
      giveUp(waiter);
      return;
    }
    waiter.timer = timers.set(() => {
      silent = true;
      giveUp(waiter);
    }, left);
  };
  const setAsking = (on: boolean) => {
    if (asking === on) return;
    asking = on;
    for (const waiter of [...waiting]) arm(waiter);
  };
  const leave = () => {
    gone = true;
    token = null;
    asking = false;
    for (const waiter of [...waiting]) giveUp(waiter);
  };

  return {
    solved(next) {
      if (gone) return;
      silent = false;
      // whoever waited longest gets it, before the end of the asking shortens anyone's limit
      const first = waiting.shift();
      if (first) timers.clear(first.timer);
      setAsking(false);
      if (!first) {
        token = { value: next, at: timers.now() };
        return;
      }
      first.resolve(next);
      renew();
    },
    expired() {
      token = null;
      setAsking(false);
    },
    failed(code) {
      if (!passingFailure(code)) return leave();
      token = null;
      setAsking(false);
    },
    asking(on) {
      if (gone) return;
      if (on) silent = false;
      setAsking(on);
    },
    gone: leave,
    take() {
      if (gone) return Promise.resolve(null);
      if (token !== null && timers.now() - token.at < PROOF_LIFE_MS) {
        const mine = token.value;
        token = null;
        renew();
        return Promise.resolve(mine);
      }
      if (token !== null) {
        // too old to be accepted: ask for another, and wait for it
        token = null;
        renew();
      }
      if (silent && !asking) return Promise.resolve(null);
      return new Promise((resolve) => {
        const waiter: Waiter = { resolve, timer: null, since: timers.now() };
        waiting.push(waiter);
        arm(waiter);
      });
    },
  };
}

/**
 * The widget's language, by the page's (Turnstile's `language`), in Cloudflare's codes
 * (developers.cloudflare.com/turnstile/reference/supported-languages/). Without it the widget follows the browser's
 * language, which may not be the page's.
 */
const TURNSTILE_LANGUAGES: Record<Locale, string> = { en: "en", es: "es", fr: "fr", zh: "zh-cn" };

/** What the page does when the widget reports something. */
export type WidgetHandlers = { source: ProofSource; /** Show or hide the note that the widget wants the person to do something. */ note(asking: boolean): void };

/**
 * The options the widget is drawn with (Turnstile's `render`). It shows itself only when it wants the person to do
 * something, takes the width it is given, and adds no field to the form: the page hands the proof to Supabase itself.
 */
export function widgetOptions(siteKey: string, { source, note }: WidgetHandlers, locale: Locale): Record<string, unknown> {
  return {
    sitekey: siteKey,
    action: "sign-in",
    appearance: "interaction-only",
    size: "flexible",
    "response-field": false,
    language: TURNSTILE_LANGUAGES[locale],
    callback: (token: string) => {
      note(false);
      source.solved(token);
    },
    "expired-callback": () => {
      note(false);
      source.expired();
    },
    // Answering true tells Turnstile the failure is dealt with: for one that cannot pass, it then stops trying.
    "error-callback": (code: unknown) => {
      note(false);
      source.failed(code);
      return !passingFailure(code);
    },
    "unsupported-callback": () => {
      note(false);
      source.gone();
    },
    "before-interactive-callback": () => {
      source.asking(true);
      note(true);
    },
    "after-interactive-callback": () => {
      source.asking(false);
      note(false);
    },
  };
}
