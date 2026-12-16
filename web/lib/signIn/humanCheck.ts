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

/** Turnstile's script, loaded from Cloudflare as it asks (never copied or proxied), for widgets the page draws itself. */
export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long a request waits for a proof that is not ready yet: the widget usually answers within a second or two. */
export const PROOF_WAIT_MS = 15_000;
/** And while the widget is asking the person to do something, which takes them a moment. */
export const PROOF_WAIT_ASKING_MS = 120_000;

/**
 * One proof for one request, or null when there is none to give: the check is not set up, the widget could not load, or it
 * did not answer in time. The request is then sent without one, and Supabase decides: it goes through while the check is off
 * in the project, and is refused with `captcha_failed` while it is on.
 */
export type Proof = () => Promise<string | null>;
export const noProof: Proof = async () => null;

type Timers = { set(run: () => void, ms: number): unknown; clear(handle: unknown): void };
const CLOCK: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) };

export type ProofSource = {
  /** The widget solved a challenge: its proof is kept for the next request, or given to one that is waiting. */
  solved(token: string): void;
  /** The proof in hand is too old to use (five minutes); the widget makes a new one by itself. */
  expired(): void;
  /** A challenge failed; the widget tries again by itself. */
  failed(): void;
  /** The widget started or stopped asking the person to do something. */
  asking(on: boolean): void;
  /** The widget cannot work here (it did not load, or the browser is not supported), or the form is gone: nobody waits any more. */
  gone(): void;
  take: Proof;
};

/**
 * Keeps the widget's proof and hands each one out once. `renew` asks the widget for the next proof; it is called whenever one
 * is handed out, so a second request of the same form (a password sign-in that turns into "send the confirmation again", or
 * "Send a new code") has its own.
 */
export function proofSource(renew: () => void, timers: Timers = CLOCK): ProofSource {
  let token: string | null = null;
  let asking = false;
  let gone = false;
  type Waiter = { resolve(token: string | null): void; timer: unknown };
  const waiting: Waiter[] = [];

  const arm = (waiter: Waiter) => {
    timers.clear(waiter.timer);
    waiter.timer = timers.set(
      () => {
        waiting.splice(waiting.indexOf(waiter), 1);
        waiter.resolve(null);
      },
      asking ? PROOF_WAIT_ASKING_MS : PROOF_WAIT_MS,
    );
  };

  return {
    solved(next) {
      if (gone) return;
      asking = false;
      const first = waiting.shift();
      if (!first) {
        token = next;
        return;
      }
      timers.clear(first.timer);
      first.resolve(next);
      renew();
    },
    expired() {
      token = null;
    },
    failed() {
      token = null;
    },
    asking(on) {
      asking = on;
      // whoever is waiting gets the time a person needs, or goes back to the short wait
      for (const waiter of waiting) arm(waiter);
    },
    gone() {
      gone = true;
      token = null;
      for (const waiter of waiting.splice(0)) {
        timers.clear(waiter.timer);
        waiter.resolve(null);
      }
    },
    take() {
      if (gone) return Promise.resolve(null);
      if (token !== null) {
        const mine = token;
        token = null;
        renew();
        return Promise.resolve(mine);
      }
      return new Promise((resolve) => {
        const waiter: Waiter = { resolve, timer: null };
        waiting.push(waiter);
        arm(waiter);
      });
    },
  };
}
