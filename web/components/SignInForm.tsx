"use client";

import { useCallback, useEffect, useReducer, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  UNREACHABLE,
  checkedEmail,
  confirmAccount,
  createAccount,
  finishReset,
  googleSignIn,
  passwordSignIn,
  requestCode,
  requestReset,
  resendConfirmation,
  verifyCode,
  type AuthLike,
  type Outcome,
} from "@/lib/signIn/flows";
import { noProof, type Proof } from "@/lib/signIn/humanCheck";
import { canResend, canSubmit, formStep, initialForm, passwordsDiffer, type Mode, type Sent, type Start } from "@/lib/signIn/form";
import { createClient } from "@/lib/supabase/client";
import { HumanCheck } from "./signIn/HumanCheck";
import { BUTTON, CodeField, Divider, ERROR, GoogleMark, INPUT, LABEL, LINK, PasswordField, PasswordRules, RULES_ID, SECOND_BUTTON } from "./signIn/fields";

const HEADING: Record<Mode, string> = {
  signin: "Sign in",
  signup: "Create your account",
  reset: "Set or reset your password",
};
const SENT_HEADING: Record<Sent, string> = {
  code: "Enter your sign-in code",
  confirm: "Confirm your email address",
  reset: HEADING.reset,
};

/** How long the buttons wait for the browser to leave for Google before they work again. */
const LEAVING_MS = 10_000;

type Props = {
  domains: string[];
  /** Whether Google sign-in is switched on in the Supabase project. */
  google: boolean;
  /** Where the form starts: `?mode=signup` on the page, and each waiting step in the tests. */
  initial?: Start;
  /** Turnstile's site key when the check that a person is at the form is set up (lib/signIn/humanCheck.ts). */
  humanCheckKey?: string | null;
};

/** The forms, and under them the check that a person is there: one widget for every form and step, so changing form does not start it again. */
export function SignInForm({ humanCheckKey = null, ...props }: Props) {
  const source = useRef<Proof>(noProof);
  const onProof = useCallback((next: Proof) => {
    source.current = next;
  }, []);
  const proof = useCallback<Proof>(() => source.current(), []);
  return (
    <>
      <Steps {...props} proof={proof} />
      <HumanCheck siteKey={humanCheckKey} onProof={onProof} />
    </>
  );
}

function Steps({ domains, google, initial, proof }: Omit<Props, "humanCheckKey"> & { proof: Proof }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(formStep, initial, initialForm);
  const { mode, sent, email, password, confirm, code, verified, busy, error, note, cooldown } = state;
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(`${mode}/${sent}`);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => dispatch({ type: "tick" }), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Back from Google's page, the browser can restore this page as it was left, with every button waiting.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) dispatch({ type: "released" });
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  // Another form or step replaced the button that had focus: move focus to the new heading, which a screen reader then reads.
  useEffect(() => {
    const now = `${mode}/${sent}`;
    if (shown.current === now) return;
    shown.current = now;
    heading.current?.focus();
  }, [mode, sent]);

  const auth = (): AuthLike => createClient().auth;

  function enter() {
    router.replace("/chat");
    router.refresh();
  }

  /** Run one step and show what it answered. */
  async function run(by: "submit" | "other", work: () => Promise<Outcome>, waitingFor: Sent) {
    dispatch({ type: "started", by });
    let outcome: Outcome;
    try {
      outcome = await work();
    } catch {
      outcome = { ok: false, message: UNREACHABLE };
    }
    dispatch({ type: "settled", outcome, waitingFor });
    if (!outcome.ok) return;
    if (outcome.step === "signed_in") enter();
    if (outcome.step === "leaving") setTimeout(() => dispatch({ type: "released" }), LEAVING_MS);
  }

  /** The typed address if EpiChat accepts it; otherwise the form says why. */
  function address(): string | null {
    const checked = checkedEmail(email, domains);
    if ("message" in checked) {
      dispatch({ type: "refused", message: checked.message });
      return null;
    }
    dispatch({ type: "typed", field: "email", value: checked.email });
    return checked.email;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit(state)) return;
    if (sent === "code") return void run("submit", () => verifyCode(auth(), email, code), "code");
    if (sent === "confirm") return void run("submit", () => confirmAccount(auth(), email, code, password), "confirm");
    if (sent === "reset") return void run("submit", () => finishReset(auth(), email, code, password, verified), "reset");
    const to = address();
    if (!to) return;
    if (mode === "signin") void run("submit", () => passwordSignIn(auth(), to, password, proof), "confirm");
    if (mode === "signup") void run("submit", () => createAccount(auth(), to, password, proof), "confirm");
    if (mode === "reset") void run("submit", () => requestReset(auth(), to, proof), "reset");
  }

  function emailCode() {
    const to = address();
    if (to) void run("other", () => requestCode(auth(), to, proof), "code");
  }

  function resend() {
    if (!sent || !canResend(state)) return;
    const again = sent === "code" ? requestCode : sent === "confirm" ? resendConfirmation : requestReset;
    void run("other", () => again(auth(), email, proof), sent);
  }

  function continueWithGoogle() {
    void run("other", () => googleSignIn(auth(), window.location.origin), "code");
  }

  const typed = (field: "email" | "password" | "confirm") => (event: { target: { value: string } }) => dispatch({ type: "typed", field, value: event.target.value });
  const open = (next: Mode) => () => dispatch({ type: "opened", mode: next });
  const working = busy === "submit";
  const mismatch = passwordsDiffer(state);

  const title = (
    <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
      {sent ? SENT_HEADING[sent] : HEADING[mode]}
    </h2>
  );
  const problem = error && (
    <p role="alert" className={ERROR}>
      {error}
    </p>
  );
  const googleButton = google && (
    <button type="button" onClick={continueWithGoogle} disabled={busy !== null} className={`${SECOND_BUTTON} flex items-center justify-center gap-2.5`}>
      <GoogleMark />
      Continue with Google
    </button>
  );
  const emailField = (
    <>
      <label htmlFor="email" className={LABEL}>
        Email address
      </label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={typed("email")} className={INPUT} />
    </>
  );
  const newPassword = (label: string) => (
    <>
      <PasswordField id="password" label={label} required autoComplete="new-password" aria-describedby={RULES_ID} value={password} onChange={typed("password")} />
      <PasswordRules password={password} />
      <PasswordField
        id="confirm"
        label="The same password again"
        required
        autoComplete="new-password"
        aria-invalid={mismatch}
        aria-describedby={mismatch ? "mismatch" : undefined}
        value={confirm}
        onChange={typed("confirm")}
      />
      <p id="mismatch" aria-live="polite" className="text-sm text-warn-ink empty:hidden">
        {mismatch ? "The two passwords are not the same." : ""}
      </p>
    </>
  );

  if (sent) {
    return (
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        {title}
        {note && <p>{note}</p>}
        {verified ? (
          <p className="mb-2">The code was accepted and you are signed in. Choose the password.</p>
        ) : (
          <p className="mb-2">
            {sent === "reset" ? (
              <>
                If there is an account for <span className="font-medium">{email}</span>, we sent it an eight-digit code.
              </>
            ) : (
              <>
                We sent an eight-digit code to <span className="font-medium">{email}</span>.
              </>
            )}{" "}
            It can take a minute to arrive. Look in the spam folder too.
          </p>
        )}
        {/* For password managers, which file the new password under the address. */}
        {sent === "reset" && <input type="email" autoComplete="username" value={email} readOnly hidden />}
        {!verified && <CodeField value={code} onChange={(value) => dispatch({ type: "typed", field: "code", value })} label={sent === "code" ? "Sign-in code" : "Code from the email"} />}
        {sent === "reset" && newPassword("New password")}
        <button type="submit" disabled={!canSubmit(state)} className={BUTTON}>
          {working ? "Checking…" : sent === "code" ? "Sign in" : sent === "confirm" ? "Confirm and sign in" : "Save the password and sign in"}
        </button>
        {problem}
        {verified ? (
          // The accepted code signed the person in, so they can go on without a new password.
          <button type="button" onClick={enter} className={`${LINK} mt-1`}>
            Continue without a new password
          </button>
        ) : (
          <>
            <button type="button" onClick={resend} disabled={!canResend(state)} className={`${LINK} mt-1`}>
              {cooldown > 0 ? `Send a new code (in ${cooldown} s)` : "Send a new code"}
            </button>
            <button type="button" onClick={open(mode)} className={LINK}>
              Use a different address
            </button>
          </>
        )}
      </form>
    );
  }

  if (mode === "signup") {
    return (
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        {title}
        {emailField}
        {newPassword("Password")}
        <button type="submit" disabled={!canSubmit(state)} className={BUTTON}>
          {working ? "Creating…" : "Create account"}
        </button>
        {problem}
        {googleButton && <Divider />}
        {googleButton}
        <button type="button" onClick={open("signin")} className={`${LINK} mt-2`}>
          Have an account? Sign in
        </button>
      </form>
    );
  }

  if (mode === "reset") {
    return (
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        {title}
        <p className="mb-2 text-ink-soft">
          We email you a code, and with it you choose a new password. This is also how to set a first password if you have only signed in with emailed codes.
        </p>
        {emailField}
        <button type="submit" disabled={!canSubmit(state)} className={BUTTON}>
          {working ? "Sending…" : "Email me a code"}
        </button>
        {problem}
        <button type="button" onClick={open("signin")} className={`${LINK} mt-2`}>
          Back to sign in
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      {title}
      {googleButton}
      {googleButton && <Divider />}
      {emailField}
      <PasswordField id="password" label="Password" required autoComplete="current-password" value={password} onChange={typed("password")} />
      <button type="submit" disabled={!canSubmit(state)} className={BUTTON}>
        {working ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" onClick={emailCode} disabled={busy !== null} className={SECOND_BUTTON}>
        Email me a sign-in code instead
      </button>
      {problem}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
        <button type="button" onClick={open("reset")} className={LINK}>
          Forgot password?
        </button>
        <button type="button" onClick={open("signup")} className={LINK}>
          New here? Create an account
        </button>
      </div>
    </form>
  );
}
