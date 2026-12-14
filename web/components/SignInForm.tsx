"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isAcceptablePassword } from "@/lib/password";
import {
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
import { isCompleteCode } from "@/lib/signInCode";
import { createClient } from "@/lib/supabase/client";
import { BUTTON, CodeField, Divider, ERROR, GoogleMark, INPUT, LABEL, LINK, PasswordField, PasswordRules, SECOND_BUTTON } from "./signIn/fields";

/** What the person came to do. */
export type Mode = "signin" | "signup" | "reset";
/** Which emailed code the form is waiting for: a sign-in code, a new account's confirmation, or a password change. */
export type Sent = "code" | "confirm" | "reset";

/** Seconds before "Send a new code" is offered again. Supabase sends one email a minute to an address. */
export const RESEND_COOLDOWN_S = 60;

const HEADING: Record<Mode, string> = {
  signin: "Sign in",
  signup: "Create your account",
  reset: "Set or reset your password",
};

type Props = {
  domains: string[];
  /** Whether Google sign-in is switched on in the Supabase project. */
  google: boolean;
  /** Where the form starts: `?mode=signup` on the page, and each waiting step in the tests. */
  initial?: { mode?: Mode; sent?: Sent; email?: string; error?: string };
};

export function SignInForm({ domains, google, initial }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initial?.mode ?? "signin");
  const [sent, setSent] = useState<Sent | null>(initial?.sent ?? null);
  const [email, setEmail] = useState(initial?.email ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  /** A password change whose code was accepted: only the password is asked again. */
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initial?.error ?? null);
  const [note, setNote] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Back from Google's page, the browser can restore this page as it was left, with every button disabled.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const auth = (): AuthLike => createClient().auth;

  function enter() {
    router.replace("/chat");
    router.refresh();
  }

  /** Run one step and show what it answered. The form stays busy while the browser leaves for the chat or for Google. */
  async function run(work: () => Promise<Outcome>, waitingFor: Sent) {
    setBusy(true);
    setError(null);
    const outcome = await work();
    if (!outcome.ok) {
      setBusy(false);
      setError(outcome.message);
      if (outcome.verified) setVerified(true);
      return;
    }
    if (outcome.step === "signed_in") return enter();
    if (outcome.step === "leaving") return;
    setBusy(false);
    setSent(waitingFor);
    setCode("");
    setNote(outcome.note ?? null);
    setCooldown(RESEND_COOLDOWN_S);
  }

  /** The typed address if EpiChat accepts it; otherwise the form says why. */
  function address(): string | null {
    const checked = checkedEmail(email, domains);
    if ("message" in checked) {
      setError(checked.message);
      return null;
    }
    setEmail(checked.email);
    return checked.email;
  }

  function open(next: Mode) {
    setMode(next);
    setSent(null);
    setPassword("");
    setConfirm("");
    setCode("");
    setVerified(false);
    setError(null);
    setNote(null);
  }

  function submitSignIn(event: FormEvent) {
    event.preventDefault();
    const to = address();
    if (to) void run(() => passwordSignIn(auth(), to, password), "confirm");
  }

  function emailCode() {
    const to = address();
    if (to) void run(() => requestCode(auth(), to), "code");
  }

  function submitSignUp(event: FormEvent) {
    event.preventDefault();
    const to = address();
    if (to && isAcceptablePassword(password) && confirm === password) void run(() => createAccount(auth(), to, password), "confirm");
  }

  function submitResetRequest(event: FormEvent) {
    event.preventDefault();
    const to = address();
    if (to) void run(() => requestReset(auth(), to), "reset");
  }

  function submitCode(event: FormEvent) {
    event.preventDefault();
    if (sent === "code") void run(() => verifyCode(auth(), email, code), "code");
    if (sent === "confirm") void run(() => confirmAccount(auth(), email, code), "confirm");
    if (sent === "reset" && confirm === password) void run(() => finishReset(auth(), email, code, password, verified), "reset");
  }

  function resend() {
    if (!sent || cooldown > 0 || busy) return;
    const again = sent === "code" ? requestCode : sent === "confirm" ? resendConfirmation : requestReset;
    void run(() => again(auth(), email), sent);
  }

  function continueWithGoogle() {
    void run(() => googleSignIn(auth(), window.location.origin), "code");
  }

  const mismatch = confirm.length > 0 && confirm !== password;
  const passwordReady = isAcceptablePassword(password) && confirm === password;
  const problem = error && (
    <p role="alert" className={ERROR}>
      {error}
    </p>
  );
  const googleButton = google && (
    <button type="button" onClick={continueWithGoogle} disabled={busy} className={`${SECOND_BUTTON} flex items-center justify-center gap-2.5`}>
      <GoogleMark />
      Continue with Google
    </button>
  );
  const emailField = (
    <>
      <label htmlFor="email" className={LABEL}>
        Email address
      </label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={INPUT} />
    </>
  );
  const newPassword = (label: string) => (
    <>
      <PasswordField id="password" label={label} required autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <PasswordRules password={password} />
      <PasswordField id="confirm" label="The same password again" required autoComplete="new-password" aria-invalid={mismatch} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      {mismatch && <p className="text-sm text-warn-ink">The two passwords are not the same.</p>}
    </>
  );

  if (sent) {
    const ready = sent === "reset" ? (verified || isCompleteCode(code)) && passwordReady : isCompleteCode(code);
    return (
      <form onSubmit={submitCode} className="flex flex-col gap-2.5">
        <h2 className="text-xl font-semibold">{sent === "code" ? "Enter your sign-in code" : sent === "confirm" ? "Confirm your email address" : HEADING.reset}</h2>
        {note && <p>{note}</p>}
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
        {verified ? <p className="text-sm text-ink-soft">The code was accepted. Choose the password.</p> : <CodeField value={code} onChange={setCode} label={sent === "code" ? "Sign-in code" : "Code from the email"} />}
        {sent === "reset" && newPassword("New password")}
        <button type="submit" disabled={busy || !ready} className={BUTTON}>
          {busy ? "Checking…" : sent === "code" ? "Sign in" : sent === "confirm" ? "Confirm and sign in" : "Save the password and sign in"}
        </button>
        {problem}
        {!verified && (
          <button type="button" onClick={resend} disabled={busy || cooldown > 0} className={`${LINK} mt-1`}>
            {cooldown > 0 ? `Send a new code (in ${cooldown} s)` : "Send a new code"}
          </button>
        )}
        {verified ? (
          // The accepted code signed the person in, so they can go on without a new password.
          <button type="button" onClick={enter} className={LINK}>
            Continue without a new password
          </button>
        ) : (
          <button type="button" onClick={() => open(mode)} className={LINK}>
            Use a different address
          </button>
        )}
      </form>
    );
  }

  if (mode === "signup") {
    return (
      <form onSubmit={submitSignUp} className="flex flex-col gap-2.5">
        <h2 className="text-xl font-semibold">{HEADING.signup}</h2>
        {emailField}
        {newPassword("Password")}
        <button type="submit" disabled={busy || !passwordReady} className={BUTTON}>
          {busy ? "Creating…" : "Create account"}
        </button>
        {problem}
        {googleButton && <Divider />}
        {googleButton}
        <button type="button" onClick={() => open("signin")} className={`${LINK} mt-2`}>
          Have an account? Sign in
        </button>
      </form>
    );
  }

  if (mode === "reset") {
    return (
      <form onSubmit={submitResetRequest} className="flex flex-col gap-2.5">
        <h2 className="text-xl font-semibold">{HEADING.reset}</h2>
        <p className="mb-2 text-ink-soft">
          We email you a code, and with it you choose a new password. This is also how to set a first password if you have only signed in with emailed codes.
        </p>
        {emailField}
        <button type="submit" disabled={busy} className={BUTTON}>
          {busy ? "Sending…" : "Email me a code"}
        </button>
        {problem}
        <button type="button" onClick={() => open("signin")} className={`${LINK} mt-2`}>
          Back to sign in
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submitSignIn} className="flex flex-col gap-2.5">
      <h2 className="text-xl font-semibold">{HEADING.signin}</h2>
      {googleButton}
      {googleButton && <Divider />}
      {emailField}
      <PasswordField id="password" label="Password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <button type="submit" disabled={busy} className={BUTTON}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" onClick={emailCode} disabled={busy} className={SECOND_BUTTON}>
        Email me a sign-in code instead
      </button>
      {problem}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
        <button type="button" onClick={() => open("reset")} className={LINK}>
          Forgot password?
        </button>
        <button type="button" onClick={() => open("signup")} className={LINK}>
          New here? Create an account
        </button>
      </div>
    </form>
  );
}
