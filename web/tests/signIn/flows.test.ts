import { describe, expect, it, vi } from "vitest";
import {
  CALLBACK_PATH, checkedEmail, confirmAccount, createAccount, finishReset, googleSignIn, passwordSignIn, problemMessage,
  requestCode, requestReset, resendConfirmation, verifyCode, type AuthLike,
} from "@/lib/signIn/flows";

const EMAIL = "student@emory.edu";
const GOOD = "measles-12";
const fine = { data: {}, error: null };
const refusal = (code: string, status = 400) => ({ data: {}, error: { code, status, message: "Supabase's own English text" } });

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
    ...over,
  };
  return calls as unknown as Record<keyof AuthLike, ReturnType<typeof vi.fn>> & AuthLike;
}

describe("the address", () => {
  it("is trimmed and lowercased, and must be at an allowed domain", () => {
    expect(checkedEmail("  Student@Emory.EDU ", ["emory.edu"])).toEqual({ email: EMAIL });
    expect(checkedEmail("someone@gmail.com", ["emory.edu", "cdc.gov"])).toEqual({ message: "Use your @emory.edu address." });
    expect(checkedEmail("   ", ["emory.edu"])).toEqual({ message: "Enter your email address first." });
  });
});

describe("signing in with a password", () => {
  it("signs in", async () => {
    const a = auth();
    expect(await passwordSignIn(a, EMAIL, GOOD)).toEqual({ ok: true, step: "signed_in" });
    expect(a.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: GOOD });
  });

  it("tells a person with no password yet, who signed in with codes until now, how to get in", async () => {
    const outcome = await passwordSignIn(auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("invalid_credentials")) }), EMAIL, GOOD);
    expect(outcome.ok).toBe(false);
    const message = (outcome as { message: string }).message;
    for (const piece of ["do not match", "Email me a sign-in code", "Forgot password?"]) expect(message).toContain(piece);
  });

  it("sends a new code to an address that was never confirmed and asks for it", async () => {
    const a = auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("email_not_confirmed")) });
    const outcome = await passwordSignIn(a, EMAIL, GOOD);
    expect(outcome).toMatchObject({ ok: true, step: "code_sent" });
    expect((outcome as { note: string }).note).toContain("We emailed a new code");
    expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL });
  });

  it("still asks for the earlier code when the new one could not be sent", async () => {
    const a = auth({ signInWithPassword: vi.fn().mockResolvedValue(refusal("email_not_confirmed")), resend: vi.fn().mockResolvedValue(refusal("over_email_send_rate_limit", 429)) });
    const outcome = await passwordSignIn(a, EMAIL, GOOD);
    expect(outcome).toMatchObject({ ok: true, step: "code_sent" });
    expect((outcome as { note: string }).note).toContain("ask for a new one in a minute");
  });
});

describe("creating an account", () => {
  it("asks Supabase for the account and then waits for the emailed code", async () => {
    const a = auth();
    expect(await createAccount(a, EMAIL, GOOD)).toEqual({ ok: true, step: "code_sent" });
    expect(a.signUp).toHaveBeenCalledWith({ email: EMAIL, password: GOOD });
  });

  it("sends no link address: the email carries a code only", async () => {
    const a = auth();
    await createAccount(a, EMAIL, GOOD);
    await requestReset(a, EMAIL);
    await requestCode(a, EMAIL);
    expect(JSON.stringify([a.signUp.mock.calls, a.resetPasswordForEmail.mock.calls, a.signInWithOtp.mock.calls])).not.toMatch(/redirect/i);
    expect(a.resetPasswordForEmail).toHaveBeenCalledWith(EMAIL);
  });

  it("says so when the address already has an account (Supabase answers with a user that has no identities, and sends nothing)", async () => {
    const a = auth({ signUp: vi.fn().mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null }) });
    const outcome = await createAccount(a, EMAIL, GOOD);
    expect(outcome.ok).toBe(false);
    for (const piece of ["already an account", "Sign in instead", "Forgot password?"]) expect((outcome as { message: string }).message).toContain(piece);
  });

  it("never sends a password that breaks the rules", async () => {
    const a = auth();
    expect((await createAccount(a, EMAIL, "short")).ok).toBe(false);
    expect(a.signUp).not.toHaveBeenCalled();
  });

  it("goes straight in when the project does not ask for confirmation", async () => {
    const a = auth({ signUp: vi.fn().mockResolvedValue({ data: { user: { identities: [{}] }, session: { access_token: "t" } }, error: null }) });
    expect(await createAccount(a, EMAIL, GOOD)).toEqual({ ok: true, step: "signed_in" });
  });

  it("confirms the address with the emailed code, which signs the person in, and can send the code again", async () => {
    const a = auth();
    expect(await confirmAccount(a, EMAIL, "12345678")).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: "12345678", type: "signup" });
    expect(await resendConfirmation(a, EMAIL)).toEqual({ ok: true, step: "code_sent" });
    expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL });
  });
});

describe("signing in with an emailed code, as before", () => {
  it("sends the code, creating the account of a first-time address, and verifies it", async () => {
    const a = auth();
    expect(await requestCode(a, EMAIL)).toEqual({ ok: true, step: "code_sent" });
    expect(a.signInWithOtp).toHaveBeenCalledWith({ email: EMAIL, options: { shouldCreateUser: true } });
    expect(await verifyCode(a, EMAIL, "12345678")).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: "12345678", type: "email" });
  });

  it("says a wrong or old code did not work", async () => {
    const outcome = await verifyCode(auth({ verifyOtp: vi.fn().mockResolvedValue(refusal("otp_expired", 403)) }), EMAIL, "12345678");
    expect(outcome).toEqual({ ok: false, message: "That code did not work or has expired. Check it, or ask for a new one." });
  });
});

describe("setting a new password", () => {
  it("emails a code, then signs in with it and saves the password", async () => {
    const a = auth();
    expect(await requestReset(a, EMAIL)).toEqual({ ok: true, step: "code_sent" });
    expect(await finishReset(a, EMAIL, "12345678", GOOD, false)).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: "12345678", type: "recovery" });
    expect(a.updateUser).toHaveBeenCalledWith({ password: GOOD });
    expect(a.verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(a.updateUser.mock.invocationCallOrder[0]);
  });

  it("stops at a wrong code without touching the password", async () => {
    const a = auth({ verifyOtp: vi.fn().mockResolvedValue(refusal("otp_expired", 403)) });
    const outcome = await finishReset(a, EMAIL, "12345678", GOOD, false);
    expect(outcome).toEqual({ ok: false, message: "That code did not work or has expired. Check it, or ask for a new one." });
    expect(a.updateUser).not.toHaveBeenCalled();
  });

  it("remembers that the code is spent when the password is refused, and does not send the code a second time", async () => {
    const a = auth({ updateUser: vi.fn().mockResolvedValueOnce(refusal("same_password", 422)).mockResolvedValue(fine) });
    const first = await finishReset(a, EMAIL, "12345678", GOOD, false);
    expect(first).toEqual({ ok: false, message: "That is the password you already have. Choose a different one.", verified: true });
    expect(await finishReset(a, EMAIL, "12345678", "cholera#77", true)).toEqual({ ok: true, step: "signed_in" });
    expect(a.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it("does not spend the code on a password that breaks the rules", async () => {
    const a = auth();
    expect(await finishReset(a, EMAIL, "12345678", "short", false)).toMatchObject({ ok: false, verified: false });
    expect(a.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("Google", () => {
  it("asks to come back to this same address's callback route", async () => {
    const a = auth();
    expect(await googleSignIn(a, "https://epichat-ai.vercel.app")).toEqual({ ok: true, step: "leaving" });
    expect(CALLBACK_PATH).toBe("/auth/callback");
    expect(a.signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: "https://epichat-ai.vercel.app/auth/callback" } });
  });
});

describe("what a refusal is called", () => {
  it("is EpiChat's wording for the codes it knows, and never Supabase's text", () => {
    expect(problemMessage({ code: "over_email_send_rate_limit", status: 429 }, "x")).toBe("Too many tries just now. Wait a minute and try again.");
    expect(problemMessage({ status: 429 }, "x")).toBe("Too many tries just now. Wait a minute and try again.");
    expect(problemMessage({ code: "weak_password", status: 422 }, "x")).toContain("not accepted");
    expect(problemMessage({ code: "something_new", status: 500, message: "internal detail" }, "We could not sign you in. Try again.")).toBe("We could not sign you in. Try again.");
  });

  it("says the service could not be reached when a call fails outright", async () => {
    const down = auth({ signInWithPassword: vi.fn().mockRejectedValue(new TypeError("fetch failed")), signInWithOtp: vi.fn().mockResolvedValue({ data: {}, error: { status: 0, message: "Failed to fetch" } }) });
    const unreachable = "We could not reach the sign-in service. Check your connection and try again.";
    expect(await passwordSignIn(down, EMAIL, GOOD)).toEqual({ ok: false, message: unreachable });
    expect(await requestCode(down, EMAIL)).toEqual({ ok: false, message: unreachable });
  });
});
