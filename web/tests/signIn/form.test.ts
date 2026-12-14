import { describe, expect, it } from "vitest";
import { RESEND_COOLDOWN_S, canResend, canSubmit, formStep, initialForm, passwordsDiffer, type FormEvent, type FormState } from "@/lib/signIn/form";

const GOOD = "measles-12";
const after = (state: FormState, ...events: FormEvent[]) => events.reduce(formStep, state);
const typed = (field: "email" | "password" | "confirm" | "code", value: string): FormEvent => ({ type: "typed", field, value });
const sent = (waitingFor: "code" | "confirm" | "reset", note?: string): FormEvent => ({ type: "settled", outcome: { ok: true, step: "code_sent", note }, waitingFor });

describe("the sign-in form's state", () => {
  it("starts on sign in, or where the page says", () => {
    expect(initialForm()).toMatchObject({ mode: "signin", sent: null, email: "", busy: null, error: null, cooldown: 0, verified: false });
    expect(initialForm({ mode: "reset", email: "student@emory.edu", error: "Google sign-in did not finish." })).toMatchObject({ mode: "reset", email: "student@emory.edu", error: "Google sign-in did not finish." });
  });

  it("carries the address, and nothing else that was typed, from one form to another", () => {
    const filled = after(initialForm(), typed("email", "student@emory.edu"), typed("password", GOOD), typed("confirm", GOOD), typed("code", "1234"), { type: "refused", message: "x" });
    const opened = formStep(filled, { type: "opened", mode: "signup" });
    expect(opened).toMatchObject({ mode: "signup", sent: null, email: "student@emory.edu", password: "", confirm: "", code: "", error: null, note: null, verified: false });
  });

  it("waits for the code after an email went out, clears an earlier code, and holds back a new one for a minute", () => {
    const waiting = after(initialForm(), typed("code", "11112222"), { type: "started", by: "other" }, sent("code"));
    expect(waiting).toMatchObject({ sent: "code", code: "", busy: null, cooldown: RESEND_COOLDOWN_S });
    expect(canResend(waiting)).toBe(false);
    let state = waiting;
    for (let second = 0; second < RESEND_COOLDOWN_S; second++) state = formStep(state, { type: "tick" });
    expect(state.cooldown).toBe(0);
    expect(canResend(state)).toBe(true);
    expect(formStep(state, { type: "tick" }).cooldown).toBe(0);
    // Asking again starts the minute again, and every button waits meanwhile.
    expect(canResend(formStep(state, { type: "started", by: "other" }))).toBe(false);
    expect(after(state, { type: "started", by: "other" }, sent("code")).cooldown).toBe(RESEND_COOLDOWN_S);
  });

  it("keeps the wait across forms, since Supabase counts by address", () => {
    const waiting = after(initialForm(), sent("code"), { type: "tick" });
    expect(formStep(waiting, { type: "opened", mode: "reset" }).cooldown).toBe(RESEND_COOLDOWN_S - 1);
  });

  it("shows a note that came with the code, for an address that was not confirmed, and keeps the password typed for it", () => {
    const state = after(initialForm(), typed("password", GOOD), { type: "started", by: "submit" }, sent("confirm", "This address is not confirmed yet. We emailed a new code to confirm it."));
    expect(state).toMatchObject({ sent: "confirm", note: "This address is not confirmed yet. We emailed a new code to confirm it.", password: GOOD });
    expect(after(state, sent("confirm")).note).toBeNull();
  });

  it("says which button is working: the form's own shows it, another only makes the rest wait", () => {
    const own = formStep(initialForm(), { type: "started", by: "submit" });
    expect(own.busy).toBe("submit");
    const other = formStep(initialForm(), { type: "started", by: "other" });
    expect(other.busy).toBe("other");
    expect(canSubmit(own)).toBe(false);
    expect(canSubmit(other)).toBe(false);
  });

  it("clears an earlier error when a new try starts, and shows the new one when it fails", () => {
    const failed = after(initialForm(), { type: "refused", message: "Use your @emory.edu address." });
    expect(failed.error).toBe("Use your @emory.edu address.");
    const again = formStep(failed, { type: "started", by: "submit" });
    expect(again.error).toBeNull();
    const refused = formStep(again, { type: "settled", outcome: { ok: false, message: "We could not sign you in. Try again." }, waitingFor: "confirm" });
    expect(refused).toMatchObject({ busy: null, error: "We could not sign you in. Try again.", sent: null });
  });

  it("is usable again after signing in, should the chat send the person back", () => {
    const state = after(initialForm(), { type: "started", by: "submit" }, { type: "settled", outcome: { ok: true, step: "signed_in" }, waitingFor: "confirm" });
    expect(state.busy).toBeNull();
    expect(state.sent).toBeNull();
  });

  it("makes every button wait while the browser leaves for Google, until it is back or the wait is over", () => {
    const leaving = after(initialForm(), { type: "started", by: "other" }, { type: "settled", outcome: { ok: true, step: "leaving" }, waitingFor: "code" });
    expect(leaving.busy).toBe("other");
    expect(leaving.sent).toBeNull();
    expect(formStep(leaving, { type: "released" }).busy).toBeNull();
    const idle = initialForm();
    expect(formStep(idle, { type: "released" })).toBe(idle);
  });
});

describe("when the form's button can be pressed", () => {
  it("needs the whole eight-digit code for a sign-in code and a confirmation", () => {
    for (const kind of ["code", "confirm"] as const) {
      const waiting = after(initialForm(), sent(kind));
      expect(canSubmit(waiting)).toBe(false);
      expect(canSubmit(formStep(waiting, typed("code", "1234567")))).toBe(false);
      expect(canSubmit(formStep(waiting, typed("code", "12345678")))).toBe(true);
    }
  });

  it("needs a password that meets the rules, typed the same twice, for a new account", () => {
    const form = initialForm({ mode: "signup" });
    expect(canSubmit(form)).toBe(false);
    expect(canSubmit(after(form, typed("password", GOOD)))).toBe(false);
    expect(canSubmit(after(form, typed("password", "short"), typed("confirm", "short")))).toBe(false);
    const differs = after(form, typed("password", GOOD), typed("confirm", "measles-13"));
    expect(canSubmit(differs)).toBe(false);
    expect(passwordsDiffer(differs)).toBe(true);
    const same = after(form, typed("password", GOOD), typed("confirm", GOOD));
    expect(canSubmit(same)).toBe(true);
    expect(passwordsDiffer(same)).toBe(false);
    expect(passwordsDiffer(after(form, typed("password", GOOD)))).toBe(false);
  });

  it("needs the code and the new password for a password change", () => {
    const waiting = after(initialForm({ mode: "reset" }), sent("reset"));
    expect(canSubmit(after(waiting, typed("code", "12345678")))).toBe(false);
    expect(canSubmit(after(waiting, typed("password", GOOD), typed("confirm", GOOD)))).toBe(false);
    expect(canSubmit(after(waiting, typed("code", "12345678"), typed("password", GOOD), typed("confirm", GOOD)))).toBe(true);
  });

  it("asks only for the password once the code was accepted, offers no new code, and stays that way through later refusals", () => {
    const waiting = after(initialForm({ mode: "reset" }), sent("reset"), typed("code", "12345678"), typed("password", GOOD), typed("confirm", GOOD), { type: "started", by: "submit" });
    const refused = formStep(waiting, { type: "settled", outcome: { ok: false, message: "That is the password you already have. Choose a different one.", verified: true }, waitingFor: "reset" });
    expect(refused).toMatchObject({ verified: true, sent: "reset", busy: null });
    expect(canResend(refused)).toBe(false);
    const retyped = after(refused, typed("code", ""), typed("password", "cholera#77"), typed("confirm", "cholera#77"));
    expect(canSubmit(retyped)).toBe(true);
    const again = after(retyped, { type: "started", by: "submit" }, { type: "settled", outcome: { ok: false, message: "We could not save the password. Try again." }, waitingFor: "reset" });
    expect(again.verified).toBe(true);
  });

  it("lets sign in and the password request be pressed as they are: the browser checks the fields", () => {
    expect(canSubmit(initialForm())).toBe(true);
    expect(canSubmit(initialForm({ mode: "reset" }))).toBe(true);
  });
});
