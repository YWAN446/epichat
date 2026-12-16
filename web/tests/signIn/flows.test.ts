import { describe, expect, it, vi } from "vitest";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { isAcceptablePassword } from "@/lib/password";
import {
  CALLBACK_PATH, checkedEmail, confirmAccount, createAccount, finishReset, googleSignIn, isFirstConfirmation, messageFor, passwordSignIn, problemMessage,
  requestCode, requestReset, resendConfirmation, unknownPassword, verifyCode, type AuthLike, type Entry,
} from "@/lib/signIn/flows";

const EMAIL = "student@emory.edu";
const GOOD = "measles-12";
const fine = { data: {}, error: null };
const refusal = (code: string, status = 400) => ({ data: {}, error: { code, status, message: "Supabase's own English text" } });
/** What Supabase answers to an accepted code: when the address was confirmed, and when this session was issued. */
const entry = (confirmedAt: string, signedInAt: string): { data: Entry; error: null } => ({
  data: { user: { email_confirmed_at: confirmedAt, last_sign_in_at: signedInAt }, session: { expires_at: Date.parse(signedInAt) / 1000 + 3600, expires_in: 3600 } },
  error: null,
});
const JUST_CONFIRMED = entry("2026-12-14T15:00:00.100Z", "2026-12-14T15:00:00.400Z");
const RETURNING = entry("2026-10-20T09:00:00Z", "2026-12-14T15:00:00Z");

/** An auth client where every call succeeds unless a test says otherwise. */
function auth(over: Partial<Record<keyof AuthLike, unknown>> = {}) {
  const calls = {
    signInWithPassword: vi.fn().mockResolvedValue(fine),
    signUp: vi.fn().mockResolvedValue({ data: { user: { identities: [{}] }, session: null }, error: null }),
    signInWithOtp: vi.fn().mockResolvedValue(fine),
    verifyOtp: vi.fn().mockResolvedValue(fine),
    resetPasswordForEmail: vi.fn().mockResolvedValue(fine),
    updateUser: vi.fn().mockResolvedValue(fine),
    resend: vi.fn().mockResolvedValue(fine),
    signInWithOAuth: vi.fn().mockResolvedValue(fine),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    ...over,
  };
  return calls as unknown as Record<keyof AuthLike, ReturnType<typeof vi.fn>> & AuthLike;
}

describe("the address", () => {
  it("is trimmed and lowercased, and must be at an allowed domain", () => {
    expect(checkedEmail("  Student@Emory.EDU ", ["emory.edu"], en)).toEqual({ email: EMAIL });
    expect(checkedEmail("someone@gmail.com", ["emory.edu", "cdc.gov"], en)).toEqual({ message: "Use your @emory.edu address." });
    expect(checkedEmail("   ", ["emory.edu"], en)).toEqual({ message: "Enter your email address first." });
    // Any address allowed: every real address passes, and what is not one is not told to use "@*".
    expect(checkedEmail(" Someone@Gmail.com ", ["*"], en)).toEqual({ email: "someone@gmail.com" });
    for (const domains of [["*"], ["emory.edu", "*"]]) expect(checkedEmail("abc", domains, en)).toEqual({ message: "Enter a full email address, like name@example.org." });
  });
});

describe("signing in with a password", () => {
  it("signs in", async () => {
    const a = auth();
    expect(await passwordSignIn(a, EMAIL, GOOD, en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: GOOD });
  });

  it("tells a person with no password yet, who signed in with codes until now, how to get in", async () => {
    const outcome = await passwordSignIn(auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("invalid_credentials")) }), EMAIL, GOOD, en);
    expect(outcome.ok).toBe(false);
    const message = (outcome as { message: string }).message;
    for (const piece of ["do not match", "Email me a sign-in code", "Forgot password?"]) expect(message).toContain(piece);
  });

  it("sends a new code to an address that was never confirmed and asks for it", async () => {
    const a = auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("email_not_confirmed")) });
    const outcome = await passwordSignIn(a, EMAIL, GOOD, en);
    expect(outcome).toMatchObject({ ok: true, step: "code_sent" });
    expect((outcome as { note: string }).note).toContain("We emailed a new code");
    expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL });
  });

  it("still asks for the earlier code when the new one could not be sent", async () => {
    const a = auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("email_not_confirmed")), resend: vi.fn().mockResolvedValue(refusal("over_email_send_rate_limit", 429)) });
    const outcome = await passwordSignIn(a, EMAIL, GOOD, en);
    expect(outcome).toMatchObject({ ok: true, step: "code_sent" });
    expect((outcome as { note: string }).note).toContain("ask for a new one in a minute");
  });
});

describe("creating an account", () => {
  it("asks Supabase for the account and then waits for the emailed code", async () => {
    const a = auth();
    expect(await createAccount(a, EMAIL, GOOD, en)).toEqual({ ok: true, step: "code_sent" });
    expect(a.signUp).toHaveBeenCalledWith({ email: EMAIL, password: GOOD });
  });

  it("sends no link address: the email carries a code only", async () => {
    const a = auth();
    await createAccount(a, EMAIL, GOOD, en);
    await requestReset(a, EMAIL, en);
    await requestCode(a, EMAIL, en);
    expect(JSON.stringify([a.signUp.mock.calls, a.resetPasswordForEmail.mock.calls, a.signInWithOtp.mock.calls])).not.toMatch(/redirect/i);
    expect(a.resetPasswordForEmail).toHaveBeenCalledWith(EMAIL);
  });

  it("says so when the address already has an account (Supabase answers with a user that has no identities, and sends nothing)", async () => {
    const a = auth({ signUp: vi.fn().mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null }) });
    const outcome = await createAccount(a, EMAIL, GOOD, en);
    expect(outcome.ok).toBe(false);
    for (const piece of ["already an account", "Sign in instead", "Forgot password?"]) expect((outcome as { message: string }).message).toContain(piece);
  });

  it("never sends a password that breaks the rules", async () => {
    const a = auth();
    expect((await createAccount(a, EMAIL, "short", en)).ok).toBe(false);
    expect(a.signUp).not.toHaveBeenCalled();
  });

  it("says the same when Supabase answers an existing address with an error instead (its other setting)", async () => {
    for (const code of ["user_already_exists", "email_exists"]) {
      const outcome = await createAccount(auth({ signUp: vi.fn().mockResolvedValue(refusal(code, 422)) }), EMAIL, GOOD, en);
      expect((outcome as { message: string }).message).toContain("already an account");
    }
  });

  it("does not let anyone in when the project hands out a session with no proof of the address (\"Confirm email\" turned off)", async () => {
    const a = auth({ signUp: vi.fn().mockResolvedValue({ data: { user: { identities: [{}] }, session: { access_token: "t" } }, error: null }) });
    const outcome = await createAccount(a, EMAIL, GOOD, en);
    expect(outcome).toEqual({ ok: false, message: "New accounts cannot be confirmed at the moment. Write to the team." });
    expect(a.signOut).toHaveBeenCalledTimes(1);
  });

  it("confirms the address with the emailed code, which signs the person in, and can send the code again", async () => {
    const a = auth();
    expect(await confirmAccount(a, EMAIL, "12345678", GOOD, en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: "12345678", type: "signup" });
    expect(await resendConfirmation(a, EMAIL, en)).toEqual({ ok: true, step: "code_sent" });
    expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL });
  });

  it("stops at a wrong code without touching the password", async () => {
    const a = auth({ verifyOtp: vi.fn().mockResolvedValue(refusal("otp_expired", 403)) });
    expect((await confirmAccount(a, EMAIL, "12345678", GOOD, en)).ok).toBe(false);
    expect(a.updateUser).not.toHaveBeenCalled();
  });
});

describe("a password set before the address was confirmed (someone else may have started the account)", () => {
  it("is replaced, on confirming a new account, with the one typed in this form", async () => {
    const a = auth();
    await confirmAccount(a, EMAIL, "12345678", GOOD, en);
    expect(a.updateUser).toHaveBeenCalledWith({ password: GOOD });
    expect(a.verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(a.updateUser.mock.invocationCallOrder[0]);
  });

  it("is left alone when it is already the one typed: the person signed in with it and was asked to confirm", async () => {
    const a = auth({ updateUser: vi.fn().mockResolvedValue(refusal("same_password", 422)) });
    expect(await confirmAccount(a, EMAIL, "12345678", GOOD, en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.updateUser).toHaveBeenCalledTimes(1);
  });

  it("is replaced with one nobody knows when the typed one cannot be saved, or none is at hand", async () => {
    const refused = auth({ updateUser: vi.fn().mockResolvedValueOnce(refusal("weak_password", 422)).mockResolvedValue(fine) });
    expect(await confirmAccount(refused, EMAIL, "12345678", GOOD, en)).toEqual({ ok: true, step: "signed_in" });
    expect(refused.updateUser).toHaveBeenCalledTimes(2);
    const second = refused.updateUser.mock.calls[1][0].password as string;
    expect(second).not.toBe(GOOD);
    expect(second.length).toBeGreaterThanOrEqual(48);

    const none = auth();
    await confirmAccount(none, EMAIL, "12345678", "", en);
    expect(none.updateUser).toHaveBeenCalledTimes(1);
    expect(none.updateUser.mock.calls[0][0].password).toHaveLength(53);
  });

  it("is replaced with one nobody knows when an emailed sign-in code is what confirms the address", async () => {
    const a = auth({ verifyOtp: vi.fn().mockResolvedValue(JUST_CONFIRMED) });
    expect(await verifyCode(a, EMAIL, "12345678", en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.updateUser).toHaveBeenCalledTimes(1);
    const password = a.updateUser.mock.calls[0][0].password as string;
    expect(isAcceptablePassword(password)).toBe(true);
    expect(password).toHaveLength(53);
  });

  it("is never touched for a returning person, whose password is their own", async () => {
    const a = auth({ verifyOtp: vi.fn().mockResolvedValue(RETURNING) });
    expect(await verifyCode(a, EMAIL, "12345678", en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.updateUser).not.toHaveBeenCalled();
  });

  it("tells a first confirmation by Supabase's own two times, the confirmation and the sign-in, falling in the same minute", () => {
    expect(isFirstConfirmation(JUST_CONFIRMED.data)).toBe(true);
    expect(isFirstConfirmation(RETURNING.data)).toBe(false);
    expect(isFirstConfirmation(entry("2026-12-14T14:58:30Z", "2026-12-14T15:00:00Z").data)).toBe(false);
    // Without a session's times, the user's last sign-in stands in.
    expect(isFirstConfirmation({ user: { email_confirmed_at: "2026-12-14T15:00:00Z", last_sign_in_at: "2026-12-14T15:00:01Z" }, session: null })).toBe(true);
    // Nothing to tell by: a returning person's password is not thrown away on a guess.
    expect(isFirstConfirmation({ user: {}, session: null })).toBe(false);
    expect(isFirstConfirmation(null)).toBe(false);
  });

  it("makes a different unknown password each time", () => {
    const made = new Set(Array.from({ length: 20 }, unknownPassword));
    expect(made.size).toBe(20);
    for (const password of made) expect(password).toMatch(/^[0-9a-f]{48}-Aa1!$/);
  });
});

describe("signing in with an emailed code, as before", () => {
  it("sends the code, creating the account of a first-time address, and verifies it", async () => {
    const a = auth();
    expect(await requestCode(a, EMAIL, en)).toEqual({ ok: true, step: "code_sent" });
    expect(a.signInWithOtp).toHaveBeenCalledWith({ email: EMAIL, options: { shouldCreateUser: true } });
    expect(await verifyCode(a, EMAIL, "12345678", en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: "12345678", type: "email" });
    expect(a.updateUser).not.toHaveBeenCalled();
  });

  it("says a wrong or old code did not work", async () => {
    const outcome = await verifyCode(auth({ verifyOtp: vi.fn().mockResolvedValue(refusal("otp_expired", 403)) }), EMAIL, "12345678", en);
    expect(outcome).toEqual({ ok: false, message: "That code did not work or has expired. Check it, or ask for a new one." });
  });
});

describe("setting a new password", () => {
  it("emails a code, then signs in with it and saves the password", async () => {
    const a = auth();
    expect(await requestReset(a, EMAIL, en)).toEqual({ ok: true, step: "code_sent" });
    expect(await finishReset(a, EMAIL, "12345678", GOOD, false, en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: "12345678", type: "recovery" });
    expect(a.updateUser).toHaveBeenCalledWith({ password: GOOD });
    expect(a.verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(a.updateUser.mock.invocationCallOrder[0]);
  });

  it("stops at a wrong code without touching the password", async () => {
    const a = auth({ verifyOtp: vi.fn().mockResolvedValue(refusal("otp_expired", 403)) });
    const outcome = await finishReset(a, EMAIL, "12345678", GOOD, false, en);
    expect(outcome).toEqual({ ok: false, message: "That code did not work or has expired. Check it, or ask for a new one." });
    expect(a.updateUser).not.toHaveBeenCalled();
  });

  it("remembers that the code is spent when the password is refused, and does not send the code a second time", async () => {
    const a = auth({ updateUser: vi.fn().mockResolvedValueOnce(refusal("same_password", 422)).mockResolvedValue(fine) });
    const first = await finishReset(a, EMAIL, "12345678", GOOD, false, en);
    expect(first).toEqual({ ok: false, message: "That is the password you already have. Choose a different one.", verified: true });
    expect(await finishReset(a, EMAIL, "12345678", "cholera#77", true, en)).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it("does not spend the code on a password that breaks the rules", async () => {
    const a = auth();
    expect(await finishReset(a, EMAIL, "12345678", "short", false, en)).toMatchObject({ ok: false, verified: false });
    expect(a.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("Google", () => {
  it("asks to come back to this same address's callback route, and always asks which Google account", async () => {
    const a = auth();
    expect(await googleSignIn(a, "https://epichat-ai.vercel.app", en)).toEqual({ ok: true, step: "leaving" });
    expect(CALLBACK_PATH).toBe("/auth/callback");
    expect(a.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: "https://epichat-ai.vercel.app/auth/callback", queryParams: { prompt: "select_account" } },
    });
  });
});

describe("what a refusal is called", () => {
  it("is EpiChat's wording for the codes it knows, and never Supabase's text", () => {
    expect(problemMessage({ code: "over_email_send_rate_limit", status: 429 }, "x", en)).toBe("Too many tries just now. Wait a minute and try again.");
    expect(problemMessage({ status: 429 }, "x", en)).toBe("Too many tries just now. Wait a minute and try again.");
    expect(problemMessage({ code: "weak_password", status: 422 }, "x", en)).toContain("not accepted");
    expect(problemMessage({ code: "something_new", status: 500, message: "internal detail" }, "We could not sign you in. Try again.", en)).toBe("We could not sign you in. Try again.");
  });

  it("is never something of Object's that only looks like a code EpiChat knows", () => {
    expect(problemMessage({ code: "toString", status: 400 }, "We could not sign you in. Try again.", en)).toBe("We could not sign you in. Try again.");
  });

  it("says the service could not be reached when a call fails outright", async () => {
    const down = auth({ signInWithPassword: vi.fn().mockRejectedValue(new TypeError("fetch failed")), signInWithOtp: vi.fn().mockResolvedValue({ data: {}, error: { status: 0, message: "Failed to fetch" } }) });
    const unreachable = "We could not reach the sign-in service. Check your connection and try again.";
    expect(await passwordSignIn(down, EMAIL, GOOD, en)).toEqual({ ok: false, message: unreachable });
    expect(await requestCode(down, EMAIL, en)).toEqual({ ok: false, message: unreachable });
  });
});

describe("the words of a refusal, a note or a refused address", () => {
  it("are in English today's sentences, by EpiChat's name for each", () => {
    expect(messageFor("tooMany", en)).toBe("Too many tries just now. Wait a minute and try again.");
    expect(messageFor("unreachable", en)).toBe("We could not reach the sign-in service. Check your connection and try again.");
    expect(messageFor("codeExpired", en)).toBe("That code did not work or has expired. Check it, or ask for a new one.");
    expect(messageFor("humanCheckFailed", en)).toBe("We could not confirm that a person is at this form. Reload the page and try again. A content blocker can stop the check: allow it for this page.");
  });

  it("come from the texts the form gives, so a flow answers in the page's language", async () => {
    const fr = catalogueFor("fr");
    const expired = auth({ verifyOtp: vi.fn().mockResolvedValue(refusal("otp_expired", 403)) });
    expect(await verifyCode(expired, EMAIL, "12345678", fr)).toEqual({ ok: false, message: fr.signIn.problems.codeExpired });
    expect(problemMessage({ status: 429 }, "x", fr)).toBe(fr.signIn.problems.tooMany);
    expect(checkedEmail("someone@gmail.com", ["emory.edu"], fr)).toEqual({ message: fr.signIn.useDomain("emory.edu") });
    const unconfirmed = auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("email_not_confirmed")) });
    expect(await passwordSignIn(unconfirmed, EMAIL, GOOD, fr)).toEqual({ ok: true, step: "code_sent", note: fr.signIn.notConfirmedNewCode });
  });
});
