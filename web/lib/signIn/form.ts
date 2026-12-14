import { isAcceptablePassword } from "../password";
import { isCompleteCode } from "../signInCode";
import type { Outcome } from "./flows";

/**
 * The sign-in form's state and how each event changes it, apart from the
 * component so it can be tested without a browser.
 */

/** What the person came to do. */
export type Mode = "signin" | "signup" | "reset";
/** Which emailed code the form is waiting for: a sign-in code, a new account's confirmation, or a password change. */
export type Sent = "code" | "confirm" | "reset";

/** Seconds before "Send a new code" is offered again. Supabase sends one email a minute to an address. */
export const RESEND_COOLDOWN_S = 60;

export type FormState = {
  mode: Mode;
  sent: Sent | null;
  email: string;
  password: string;
  confirm: string;
  code: string;
  /** A password change whose code was accepted: the person is signed in and only the password is asked again. */
  verified: boolean;
  /** "submit": the form's own button is working, and says so. "other": another button is, and every button waits. */
  busy: "submit" | "other" | null;
  error: string | null;
  note: string | null;
  cooldown: number;
};

export type FormEvent =
  | { type: "typed"; field: "email" | "password" | "confirm" | "code"; value: string }
  | { type: "opened"; mode: Mode }
  /** The form itself turned the request down, before any call. */
  | { type: "refused"; message: string }
  | { type: "started"; by: "submit" | "other" }
  | { type: "settled"; outcome: Outcome; waitingFor: Sent }
  /** A second of the resend wait has passed. */
  | { type: "tick" }
  /** The browser did not leave after all (Back from Google, or a navigation that was stopped). */
  | { type: "released" };

export type Start = { mode?: Mode; sent?: Sent; email?: string; error?: string };

export function initialForm(start: Start = {}): FormState {
  return {
    mode: start.mode ?? "signin",
    sent: start.sent ?? null,
    email: start.email ?? "",
    password: "",
    confirm: "",
    code: "",
    verified: false,
    busy: null,
    error: start.error ?? null,
    note: null,
    cooldown: 0,
  };
}

export function formStep(state: FormState, event: FormEvent): FormState {
  switch (event.type) {
    case "typed":
      return { ...state, [event.field]: event.value };
    case "opened":
      // Nothing typed for one form is carried into another, except the address.
      return { ...initialForm({ mode: event.mode, email: state.email }), cooldown: state.cooldown };
    case "refused":
      return { ...state, error: event.message };
    case "started":
      return { ...state, busy: event.by, error: null };
    case "settled": {
      const { outcome } = event;
      if (!outcome.ok) return { ...state, busy: null, error: outcome.message, verified: state.verified || outcome.verified === true };
      // The browser is on its way to Google: every button waits until it has left, or until "released".
      if (outcome.step === "leaving") return state;
      // The component goes to the chat. Should the chat send the person back here, the form is usable.
      if (outcome.step === "signed_in") return { ...state, busy: null };
      return { ...state, busy: null, sent: event.waitingFor, code: "", note: outcome.note ?? null, cooldown: RESEND_COOLDOWN_S };
    }
    case "tick":
      return state.cooldown > 0 ? { ...state, cooldown: state.cooldown - 1 } : state;
    case "released":
      return state.busy ? { ...state, busy: null } : state;
  }
}

/** The two password fields agree and the password meets the rules. */
export function passwordReady(state: FormState): boolean {
  return isAcceptablePassword(state.password) && state.confirm === state.password;
}

/** A second password was typed and differs from the first. */
export function passwordsDiffer(state: FormState): boolean {
  return state.confirm.length > 0 && state.confirm !== state.password;
}

/** Whether the form's own button can be pressed. */
export function canSubmit(state: FormState): boolean {
  if (state.busy) return false;
  if (state.sent === "reset") return (state.verified || isCompleteCode(state.code)) && passwordReady(state);
  if (state.sent) return isCompleteCode(state.code);
  if (state.mode === "signup") return passwordReady(state);
  return true;
}

/** Whether "Send a new code" can be pressed. */
export function canResend(state: FormState): boolean {
  return state.sent !== null && !state.verified && !state.busy && state.cooldown <= 0;
}
