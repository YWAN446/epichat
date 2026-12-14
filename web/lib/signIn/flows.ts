import { isAllowedEmail, normalizeEmail } from "../auth";
import { isAcceptablePassword } from "../password";

/**
 * The ways into EpiChat, as calls on Supabase Auth: a password, an emailed
 * code, or Google. Every email EpiChat sends carries a code and no link: mail
 * scanners (Microsoft 365, which hosts Emory's mail) open each link on
 * delivery, which spends a one-time link before its reader sees it.
 *
 * The form calls these and shows what they answer. Who may use EpiChat is
 * decided on the server (lib/participant.ts), not here.
 */

type Problem = { code?: string; status?: number; message?: string } | null;
type Answer<T = unknown> = Promise<{ data: T; error: Problem }>;

/** The part of Supabase's auth client the flows use. */
export type AuthLike = {
  signInWithPassword(credentials: { email: string; password: string }): Answer;
  signUp(credentials: { email: string; password: string }): Answer<{ user: { identities?: unknown[] | null } | null; session: unknown | null }>;
  signInWithOtp(credentials: { email: string; options: { shouldCreateUser: boolean } }): Answer;
  verifyOtp(params: { email: string; token: string; type: "email" | "signup" | "recovery" }): Answer;
  resetPasswordForEmail(email: string): Answer;
  updateUser(attributes: { password: string }): Answer;
  resend(params: { type: "signup"; email: string }): Answer;
  signInWithOAuth(params: { provider: "google"; options: { redirectTo: string } }): Answer;
};

export type Outcome =
  /** A session exists: go to the chat. */
  | { ok: true; step: "signed_in" }
  /** A code is on its way; `note` says so when the form did not ask for one itself. */
  | { ok: true; step: "code_sent"; note?: string }
  /** The browser is leaving for Google. */
  | { ok: true; step: "leaving" }
  /** `verified` on a failed password change: the code is spent and the person is signed in, so only the password is asked again. */
  | { ok: false; message: string; verified?: boolean };

/** Where Google sends the browser back to; the route there trades the code for a session. */
export const CALLBACK_PATH = "/auth/callback";

const UNREACHABLE = "We could not reach the sign-in service. Check your connection and try again.";
const TOO_MANY = "Too many tries just now. Wait a minute and try again.";
const NO_PASSWORD_YET =
  "That email and password do not match an account. If you have only signed in with emailed codes, you have no password yet: use “Email me a sign-in code”, or “Forgot password?” to set one.";

const MESSAGES: Record<string, string> = {
  over_email_send_rate_limit: TOO_MANY,
  over_request_rate_limit: TOO_MANY,
  otp_expired: "That code did not work or has expired. Check it, or ask for a new one.",
  weak_password: "That password was not accepted. Choose a longer or less common one that meets the rules.",
  same_password: "That is the password you already have. Choose a different one.",
  signup_disabled: "New accounts are closed at the moment.",
  email_address_invalid: "That email address was not accepted. Check it for typing mistakes.",
  email_address_not_authorized: "We cannot send email to that address at the moment.",
  user_banned: "This account has been turned off. Write to the team if you think this is a mistake.",
  provider_disabled: "Google sign-in is not set up yet. Use your email address.",
};

/** What to tell the person about a refusal, by Supabase's code for it and never by its own English text. */
export function problemMessage(problem: Problem, fallback: string): string {
  if (!problem) return fallback;
  if (problem.code && MESSAGES[problem.code]) return MESSAGES[problem.code];
  if (problem.status === 429) return TOO_MANY;
  if (problem.status === 0 || problem.status === undefined) return UNREACHABLE;
  return fallback;
}

/** One call on the auth client; a thrown error (the network) is answered like a refusal. */
async function ask<T>(call: () => Answer<T>): Promise<{ data: T | null; error: Problem }> {
  try {
    return await call();
  } catch {
    return { data: null, error: { status: 0 } };
  }
}

/** The address as Supabase stores it, or what to tell the person when it is not one EpiChat accepts. */
export function checkedEmail(typed: string, domains: string[]): { email: string } | { message: string } {
  const email = normalizeEmail(typed);
  if (!email) return { message: "Enter your email address first." };
  if (!isAllowedEmail(email, domains)) return { message: `Use your @${domains[0]} address.` };
  return { email };
}

/** Sign in with a password. An account whose address was never confirmed is sent a fresh code and asked for it. */
export async function passwordSignIn(auth: AuthLike, email: string, password: string): Promise<Outcome> {
  const { error } = await ask(() => auth.signInWithPassword({ email, password }));
  if (!error) return { ok: true, step: "signed_in" };
  if (error.code === "email_not_confirmed") {
    const again = await ask(() => auth.resend({ type: "signup", email }));
    return {
      ok: true,
      step: "code_sent",
      note: again.error
        ? "This address is not confirmed yet. Enter the code we emailed when you created the account, or ask for a new one in a minute."
        : "This address is not confirmed yet. We emailed a new code to confirm it.",
    };
  }
  if (error.code === "invalid_credentials") return { ok: false, message: NO_PASSWORD_YET };
  return { ok: false, message: problemMessage(error, "We could not sign you in. Try again.") };
}

/** Create an account with a password. Supabase emails a code to confirm the address. */
export async function createAccount(auth: AuthLike, email: string, password: string): Promise<Outcome> {
  if (!isAcceptablePassword(password)) return { ok: false, message: MESSAGES.weak_password };
  const { data, error } = await ask(() => auth.signUp({ email, password }));
  if (error) return { ok: false, message: problemMessage(error, "We could not create the account. Try again.") };
  // An address that is already registered comes back as a placeholder user with no identities, and no email
  // is sent (so the form cannot be used to list accounts). "Check your inbox" would leave the person waiting.
  if (data?.user && (data.user.identities?.length ?? 0) === 0) {
    return {
      ok: false,
      message:
        "There is already an account for this address. Sign in instead. If you have only signed in with emailed codes, “Forgot password?” sets a password.",
    };
  }
  if (data?.session) return { ok: true, step: "signed_in" };
  return { ok: true, step: "code_sent" };
}

/** Confirm a new account's address with the emailed code, which also signs the person in. */
export async function confirmAccount(auth: AuthLike, email: string, code: string): Promise<Outcome> {
  const { error } = await ask(() => auth.verifyOtp({ email, token: code, type: "signup" }));
  if (error) return { ok: false, message: problemMessage(error, MESSAGES.otp_expired) };
  return { ok: true, step: "signed_in" };
}

/** Email the confirmation code of a new account again. */
export async function resendConfirmation(auth: AuthLike, email: string): Promise<Outcome> {
  const { error } = await ask(() => auth.resend({ type: "signup", email }));
  if (error) return { ok: false, message: problemMessage(error, "We could not send the code. Wait a minute and try again.") };
  return { ok: true, step: "code_sent" };
}

/** Email a sign-in code. A first-time address gets an account with no password. */
export async function requestCode(auth: AuthLike, email: string): Promise<Outcome> {
  const { error } = await ask(() => auth.signInWithOtp({ email, options: { shouldCreateUser: true } }));
  if (error) return { ok: false, message: problemMessage(error, "We could not send the code. Wait a minute and try again.") };
  return { ok: true, step: "code_sent" };
}

/** Sign in with the emailed code. */
export async function verifyCode(auth: AuthLike, email: string, code: string): Promise<Outcome> {
  const { error } = await ask(() => auth.verifyOtp({ email, token: code, type: "email" }));
  if (error) return { ok: false, message: problemMessage(error, MESSAGES.otp_expired) };
  return { ok: true, step: "signed_in" };
}

/** Email a code for setting a new password. Supabase answers the same whether or not the address has an account. */
export async function requestReset(auth: AuthLike, email: string): Promise<Outcome> {
  const { error } = await ask(() => auth.resetPasswordForEmail(email));
  if (error) return { ok: false, message: problemMessage(error, "We could not send the code. Wait a minute and try again.") };
  return { ok: true, step: "code_sent" };
}

/**
 * Set a new password with the emailed code. The code signs the person in and
 * works once, so when the password is then refused the form passes
 * `verified` and only the password is sent again.
 */
export async function finishReset(auth: AuthLike, email: string, code: string, password: string, verified: boolean): Promise<Outcome> {
  if (!isAcceptablePassword(password)) return { ok: false, message: MESSAGES.weak_password, verified };
  if (!verified) {
    const { error } = await ask(() => auth.verifyOtp({ email, token: code, type: "recovery" }));
    if (error) return { ok: false, message: problemMessage(error, MESSAGES.otp_expired) };
  }
  const { error } = await ask(() => auth.updateUser({ password }));
  if (error) return { ok: false, message: problemMessage(error, "We could not save the password. Try again."), verified: true };
  return { ok: true, step: "signed_in" };
}

/** Leave for Google, which sends the browser back to the callback route of this same address. */
export async function googleSignIn(auth: AuthLike, origin: string): Promise<Outcome> {
  const { error } = await ask(() => auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}${CALLBACK_PATH}` } }));
  if (error) return { ok: false, message: problemMessage(error, "Google sign-in did not start. Try again, or use your email address.") };
  return { ok: true, step: "leaving" };
}
