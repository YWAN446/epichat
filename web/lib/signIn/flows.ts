import { anyEmailAllowed, isAllowedEmail, normalizeEmail } from "../auth";
import type { Catalogue } from "../i18n/catalogue/en";
import { isAcceptablePassword } from "../password";
import { noProof, type Proof } from "./humanCheck";

/**
 * The ways into EpiChat, as calls on Supabase Auth: a password, an emailed
 * code, or Google. Every email EpiChat sends carries a code and no link: mail
 * scanners (Microsoft 365, which hosts Emory's mail) open each link on
 * delivery, which spends a one-time link before its reader sees it.
 *
 * The form calls these and shows what they answer. Who may use EpiChat is
 * decided on the server (lib/participant.ts), not here.
 *
 * A password counts only once its address is confirmed by the person who set
 * it. Anyone can ask Supabase for an account under someone else's address
 * with a password of their own; they cannot confirm it, but Supabase keeps
 * that password when the address's owner later confirms it by another way in.
 * So the step that confirms an address always replaces the password: with the
 * one just typed in this form (confirmAccount), or with a random one that
 * nobody knows when the person came in by an emailed code (verifyCode).
 *
 * Where the check that a person is at the form is set up (humanCheck.ts),
 * every call that makes an account, signs in with a password or sends an
 * email carries a proof of its own; the calls that spend an emailed code or
 * change a signed-in person's password need none, and neither does Google.
 *
 * What they tell the person is worded in the texts the form passes them: the
 * page's language. They run in the browser only, so nothing here reaches a
 * server's answer.
 */

type Problem = { code?: string; status?: number; message?: string } | null;
type Answer<T = unknown> = Promise<{ data: T; error: Problem }>;
/** How a request carries its proof that a person is at the form. */
type Proven = { captchaToken: string };

/** What Supabase answers when a code is accepted. The times are its own clock's. */
export type Entry = {
  user: { email_confirmed_at?: string; last_sign_in_at?: string } | null;
  session: { expires_at?: number; expires_in?: number } | null;
};

/** The part of Supabase's auth client the flows use. */
export type AuthLike = {
  signInWithPassword(credentials: { email: string; password: string; options?: Proven }): Answer;
  signUp(credentials: { email: string; password: string; options?: Proven }): Answer<{ user: { identities?: unknown[] | null } | null; session: unknown | null }>;
  signInWithOtp(credentials: { email: string; options: { shouldCreateUser: boolean; captchaToken?: string } }): Answer;
  verifyOtp(params: { email: string; token: string; type: "email" | "signup" | "recovery" }): Answer<Entry>;
  resetPasswordForEmail(email: string, options?: Proven): Answer;
  updateUser(attributes: { password: string }): Answer;
  resend(params: { type: "signup"; email: string; options?: Proven }): Answer;
  signInWithOAuth(params: { provider: "google"; options: { redirectTo: string; queryParams: Record<string, string> } }): Answer;
  signOut(): Promise<{ error: Problem }>;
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
/** Where the callback route sends a Google sign-in that did not end in a session. */
export const GOOGLE_FAILED_PATH = "/sign-in?google=failed";

/** EpiChat's name for each thing a refused step can be told; the words are the catalogue's (signIn.problems). */
export type ProblemName = keyof Catalogue["signIn"]["problems"];

// Supabase's codes that EpiChat words itself, and the name of the sentence each one gets.
const KNOWN = new Map<string, ProblemName>([
  ["over_email_send_rate_limit", "tooMany"],
  ["over_request_rate_limit", "tooMany"],
  ["otp_expired", "codeExpired"],
  ["weak_password", "weakPassword"],
  ["same_password", "samePassword"],
  ["user_already_exists", "alreadyAnAccount"],
  ["email_exists", "alreadyAnAccount"],
  ["signup_disabled", "signupClosed"],
  ["email_address_invalid", "addressRefused"],
  ["email_address_not_authorized", "cannotEmailAddress"],
  ["user_banned", "accountOff"],
  ["provider_disabled", "googleNotSetUp"],
  ["captcha_failed", "humanCheckFailed"],
]);

/** The sentence for a problem in the texts the caller gives. */
export function messageFor(code: ProblemName, texts: Catalogue): string {
  return texts.signIn.problems[code];
}

/** One proof for one request, as the options that carry it; nothing without one, so a project with no check is called exactly as before. */
async function proven(proof: Proof): Promise<{ options?: Proven }> {
  const token = await proof().catch(() => null);
  return token ? { options: { captchaToken: token } } : {};
}

/** What to tell the person about a refusal, by Supabase's code for it and never by its own English text. */
export function problemMessage(problem: Problem, fallback: string, texts: Catalogue): string {
  if (!problem) return fallback;
  const known = problem.code ? KNOWN.get(problem.code) : undefined;
  if (known) return messageFor(known, texts);
  if (problem.status === 429) return messageFor("tooMany", texts);
  if (problem.status === 0 || problem.status === undefined) return messageFor("unreachable", texts);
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
export function checkedEmail(typed: string, domains: string[], texts: Catalogue): { email: string } | { message: string } {
  const email = normalizeEmail(typed);
  if (!email) return { message: texts.signIn.enterAddress };
  if (!isAllowedEmail(email, domains)) {
    // With any address allowed, only something that is not an address gets here; there is no domain to name.
    return { message: anyEmailAllowed(domains) ? texts.signIn.fullAddress : texts.signIn.useDomain(domains[0]) };
  }
  return { email };
}

/** A password nobody knows, which meets any rule the project can set. Stands for "no password". */
export function unknownPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}-Aa1!`;
}

/**
 * True when the accepted code is what confirmed the address: Supabase stamps
 * the confirmation and the sign-in in the same request. A returning person's
 * confirmation is days or months older than their sign-in.
 */
export function isFirstConfirmation(entry: Entry | null): boolean {
  const confirmed = Date.parse(entry?.user?.email_confirmed_at ?? "");
  const issued = entry?.session?.expires_at && entry.session.expires_in ? (entry.session.expires_at - entry.session.expires_in) * 1000 : NaN;
  const signedIn = Number.isFinite(issued) ? issued : Date.parse(entry?.user?.last_sign_in_at ?? "");
  return Number.isFinite(confirmed) && Number.isFinite(signedIn) && Math.abs(signedIn - confirmed) < 60_000;
}

/** Sign in with a password. An account whose address was never confirmed is sent a fresh code and asked for it. */
export async function passwordSignIn(auth: AuthLike, email: string, password: string, texts: Catalogue, proof: Proof = noProof): Promise<Outcome> {
  const { error } = await ask(async () => auth.signInWithPassword({ email, password, ...(await proven(proof)) }));
  if (!error) return { ok: true, step: "signed_in" };
  if (error.code === "email_not_confirmed") {
    // a second request, so a second proof: the first was spent on the sign-in
    const again = await ask(async () => auth.resend({ type: "signup", email, ...(await proven(proof)) }));
    return { ok: true, step: "code_sent", note: again.error ? texts.signIn.notConfirmedOldCode : texts.signIn.notConfirmedNewCode };
  }
  if (error.code === "invalid_credentials") return { ok: false, message: messageFor("noPasswordYet", texts) };
  return { ok: false, message: problemMessage(error, messageFor("signInFailed", texts), texts) };
}

/** Create an account with a password. Supabase emails a code to confirm the address. */
export async function createAccount(auth: AuthLike, email: string, password: string, texts: Catalogue, proof: Proof = noProof): Promise<Outcome> {
  if (!isAcceptablePassword(password)) return { ok: false, message: messageFor("weakPassword", texts) };
  const { data, error } = await ask(async () => auth.signUp({ email, password, ...(await proven(proof)) }));
  if (error) return { ok: false, message: problemMessage(error, messageFor("createFailed", texts), texts) };
  // An address that is already registered comes back as a placeholder user with no identities, and no email
  // is sent. "Check your inbox" would leave an existing participant waiting, so the form says what happened;
  // this tells whoever asks that the address has an account, which Supabase's own answer already does.
  if (data?.user && (data.user.identities?.length ?? 0) === 0) return { ok: false, message: messageFor("alreadyAnAccount", texts) };
  if (data?.session) {
    // "Confirm email" is off in the Supabase project: the account works with no proof of the address.
    // That is a wrong setting (docs/DEPLOY.md 1.3), not a way in.
    await auth.signOut().catch(() => {});
    return { ok: false, message: messageFor("cannotConfirm", texts) };
  }
  return { ok: true, step: "code_sent" };
}

/**
 * Confirm a new account's address with the emailed code, which also signs the
 * person in, and then save the password typed in this form: the account may
 * have been started by someone else with another password. When the password
 * cannot be saved, a random one takes its place, so no earlier one stays;
 * "Forgot password?" sets one later.
 */
export async function confirmAccount(auth: AuthLike, email: string, code: string, password: string, texts: Catalogue): Promise<Outcome> {
  const { error } = await ask(() => auth.verifyOtp({ email, token: code, type: "signup" }));
  if (error) return { ok: false, message: problemMessage(error, messageFor("codeExpired", texts), texts) };
  const saved = password ? await ask(() => auth.updateUser({ password })) : { error: { code: "weak_password" } };
  if (saved.error && saved.error.code !== "same_password") await ask(() => auth.updateUser({ password: unknownPassword() }));
  return { ok: true, step: "signed_in" };
}

/** Email the confirmation code of a new account again. */
export async function resendConfirmation(auth: AuthLike, email: string, texts: Catalogue, proof: Proof = noProof): Promise<Outcome> {
  const { error } = await ask(async () => auth.resend({ type: "signup", email, ...(await proven(proof)) }));
  if (error) return { ok: false, message: problemMessage(error, messageFor("sendFailed", texts), texts) };
  return { ok: true, step: "code_sent" };
}

/** Email a sign-in code. A first-time address gets an account with no password. */
export async function requestCode(auth: AuthLike, email: string, texts: Catalogue, proof: Proof = noProof): Promise<Outcome> {
  const { error } = await ask(async () => auth.signInWithOtp({ email, options: { shouldCreateUser: true, ...(await proven(proof)).options } }));
  if (error) return { ok: false, message: problemMessage(error, messageFor("sendFailed", texts), texts) };
  return { ok: true, step: "code_sent" };
}

/**
 * Sign in with the emailed code. When the code is what confirmed the address,
 * any password the account already had was set before anyone had proved the
 * address was theirs, so it is replaced with one nobody knows.
 */
export async function verifyCode(auth: AuthLike, email: string, code: string, texts: Catalogue): Promise<Outcome> {
  const { data, error } = await ask(() => auth.verifyOtp({ email, token: code, type: "email" }));
  if (error) return { ok: false, message: problemMessage(error, messageFor("codeExpired", texts), texts) };
  if (isFirstConfirmation(data)) await ask(() => auth.updateUser({ password: unknownPassword() }));
  return { ok: true, step: "signed_in" };
}

/** Email a code for setting a new password. Supabase answers the same whether or not the address has an account. */
export async function requestReset(auth: AuthLike, email: string, texts: Catalogue, proof: Proof = noProof): Promise<Outcome> {
  const { error } = await ask(async () => {
    const { options } = await proven(proof);
    return options ? auth.resetPasswordForEmail(email, options) : auth.resetPasswordForEmail(email);
  });
  if (error) return { ok: false, message: problemMessage(error, messageFor("sendFailed", texts), texts) };
  return { ok: true, step: "code_sent" };
}

/**
 * Set a new password with the emailed code. The code signs the person in and
 * works once, so when the password is then refused the form passes
 * `verified` and only the password is sent again.
 */
export async function finishReset(auth: AuthLike, email: string, code: string, password: string, verified: boolean, texts: Catalogue): Promise<Outcome> {
  if (!isAcceptablePassword(password)) return { ok: false, message: messageFor("weakPassword", texts), verified };
  if (!verified) {
    const { error } = await ask(() => auth.verifyOtp({ email, token: code, type: "recovery" }));
    if (error) return { ok: false, message: problemMessage(error, messageFor("codeExpired", texts), texts) };
  }
  const { error } = await ask(() => auth.updateUser({ password }));
  if (error) return { ok: false, message: problemMessage(error, messageFor("saveFailed", texts), texts), verified: true };
  return { ok: true, step: "signed_in" };
}

/**
 * Leave for Google, which sends the browser back to the callback route of this
 * same address. Google always asks which account: without that, a browser
 * signed in to one Google account would go straight through with it, and a
 * person whose account is not eligible could never pick another.
 */
export async function googleSignIn(auth: AuthLike, origin: string, texts: Catalogue): Promise<Outcome> {
  const { error } = await ask(() =>
    auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}${CALLBACK_PATH}`, queryParams: { prompt: "select_account" } } }),
  );
  if (error) return { ok: false, message: problemMessage(error, messageFor("googleDidNotStart", texts), texts) };
  return { ok: true, step: "leaving" };
}
