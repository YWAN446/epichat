/** The check that a person, not a program, is at the sign-in form (the owner, 2026-12-16): Cloudflare Turnstile, verified by Supabase Auth. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, refresh() {} }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));

import { ASKING, HumanCheck } from "@/components/signIn/HumanCheck";
import { SignInForm } from "@/components/SignInForm";
import { loadSettings } from "@/lib/config";
import { createAccount, passwordSignIn, problemMessage, requestCode, requestReset, resendConfirmation, type AuthLike } from "@/lib/signIn/flows";
import { PROOF_WAIT_ASKING_MS, PROOF_WAIT_MS, TURNSTILE_SCRIPT, noProof, proofSource, type Proof } from "@/lib/signIn/humanCheck";

const read = (file: string) => readFileSync(file, "utf8");
const EMAIL = "student@emory.edu";
const GOOD = "measles-12";
const fine = { data: {}, error: null };

/** A clock the test moves by hand. */
function clock() {
  let now = 0;
  let next = 1;
  const due = new Map<number, { at: number; run: () => void }>();
  return {
    timers: {
      set(run: () => void, ms: number) {
        due.set(next, { at: now + ms, run });
        return next++;
      },
      clear(handle: unknown) {
        due.delete(handle as number);
      },
    },
    pass(ms: number) {
      now += ms;
      for (const [handle, timer] of [...due]) {
        if (timer.at > now) continue;
        due.delete(handle);
        timer.run();
      }
    },
    waiting: () => due.size,
  };
}

/** Whether a promise has settled, and with what, without waiting for it. */
async function settled<T>(promise: Promise<T>): Promise<{ done: boolean; value?: T }> {
  const pending = Symbol("pending");
  const value = await Promise.race([promise, Promise.resolve(pending)]);
  return value === pending ? { done: false } : { done: true, value: value as T };
}

describe("the proofs the widget gives", () => {
  it("hands each proof out once, and asks the widget for the next one each time", async () => {
    const renew = vi.fn();
    const source = proofSource(renew, clock().timers);
    source.solved("first");
    expect(await source.take()).toBe("first");
    expect(renew).toHaveBeenCalledTimes(1);
    // the same proof is never given twice: the second request waits for the widget's next one
    const second = source.take();
    expect((await settled(second)).done).toBe(false);
    source.solved("second");
    expect(await second).toBe("second");
    expect(renew).toHaveBeenCalledTimes(2);
  });

  it("keeps only the newest proof, and none that has expired or whose challenge failed", async () => {
    const time = clock();
    const source = proofSource(() => {}, time.timers);
    source.solved("old");
    source.solved("new");
    expect(await source.take()).toBe("new");
    source.solved("stale");
    source.expired();
    const afterExpiry = source.take();
    expect((await settled(afterExpiry)).done).toBe(false);
    source.solved("fresh");
    expect(await afterExpiry).toBe("fresh");
    source.solved("lost");
    source.failed();
    const afterFailure = source.take();
    expect((await settled(afterFailure)).done).toBe(false);
    time.pass(PROOF_WAIT_MS);
    expect(await afterFailure).toBeNull();
  });

  it("gives requests their proofs in the order they asked", async () => {
    const source = proofSource(() => {}, clock().timers);
    const [a, b] = [source.take(), source.take()];
    source.solved("one");
    source.solved("two");
    expect([await a, await b]).toEqual(["one", "two"]);
  });

  it("waits a short while for a proof, then lets the request go without one", async () => {
    const time = clock();
    const source = proofSource(() => {}, time.timers);
    const proof = source.take();
    time.pass(PROOF_WAIT_MS - 1);
    expect((await settled(proof)).done).toBe(false);
    time.pass(1);
    expect(await proof).toBeNull();
    expect(time.waiting()).toBe(0);
    // a proof that arrives afterwards is kept for the next request, not lost
    source.solved("late");
    expect(await source.take()).toBe("late");
  });

  it("waits longer while the widget is asking the person to do something", async () => {
    expect(PROOF_WAIT_ASKING_MS).toBeGreaterThan(PROOF_WAIT_MS);
    const time = clock();
    const source = proofSource(() => {}, time.timers);
    const proof = source.take();
    time.pass(PROOF_WAIT_MS - 1);
    source.asking(true);
    time.pass(PROOF_WAIT_MS);
    expect((await settled(proof)).done).toBe(false);
    source.solved("clicked");
    expect(await proof).toBe("clicked");
    // and a request made while it asks gets the long wait from the start
    source.asking(true);
    const patient = source.take();
    time.pass(PROOF_WAIT_ASKING_MS - 1);
    expect((await settled(patient)).done).toBe(false);
    time.pass(1);
    expect(await patient).toBeNull();
  });

  it("stops everyone waiting when the widget cannot work or the form is gone", async () => {
    const time = clock();
    const renew = vi.fn();
    const source = proofSource(renew, time.timers);
    const proof = source.take();
    source.gone();
    expect(await proof).toBeNull();
    expect(time.waiting()).toBe(0);
    expect(await source.take()).toBeNull();
    source.solved("too late");
    expect(await source.take()).toBeNull();
    expect(renew).not.toHaveBeenCalled();
    expect(await noProof()).toBeNull();
  });
});

describe("the requests that carry a proof", () => {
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
  /** A check that gives a new proof each time it is asked. */
  function numbered(): Proof {
    let n = 0;
    return async () => `proof-${++n}`;
  }

  it("each call that makes an account, signs in with a password or sends an email carries one", async () => {
    const a = auth();
    await passwordSignIn(a, EMAIL, GOOD, numbered());
    expect(a.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: GOOD, options: { captchaToken: "proof-1" } });
    await createAccount(a, EMAIL, GOOD, numbered());
    expect(a.signUp).toHaveBeenCalledWith({ email: EMAIL, password: GOOD, options: { captchaToken: "proof-1" } });
    await requestCode(a, EMAIL, numbered());
    expect(a.signInWithOtp).toHaveBeenCalledWith({ email: EMAIL, options: { shouldCreateUser: true, captchaToken: "proof-1" } });
    await requestReset(a, EMAIL, numbered());
    expect(a.resetPasswordForEmail).toHaveBeenCalledWith(EMAIL, { captchaToken: "proof-1" });
    await resendConfirmation(a, EMAIL, numbered());
    expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL, options: { captchaToken: "proof-1" } });
  });

  it("a sign-in that turns into sending the confirmation again uses a second proof, since the first is spent", async () => {
    const a = auth({ signInWithPassword: vi.fn().mockResolvedValue({ data: {}, error: { code: "email_not_confirmed", status: 400 } }) });
    const outcome = await passwordSignIn(a, EMAIL, GOOD, numbered());
    expect(outcome).toMatchObject({ ok: true, step: "code_sent" });
    expect(a.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: GOOD, options: { captchaToken: "proof-1" } });
    expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL, options: { captchaToken: "proof-2" } });
  });

  it("without a proof every call is exactly what it was before the check existed", async () => {
    for (const proof of [undefined, noProof, async () => null, async () => "", () => Promise.reject(new Error("widget broke"))] as (Proof | undefined)[]) {
      const a = auth();
      await passwordSignIn(a, EMAIL, GOOD, proof);
      await createAccount(a, EMAIL, GOOD, proof);
      await requestCode(a, EMAIL, proof);
      await requestReset(a, EMAIL, proof);
      await resendConfirmation(a, EMAIL, proof);
      expect(a.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: GOOD });
      expect(a.signUp).toHaveBeenCalledWith({ email: EMAIL, password: GOOD });
      expect(a.signInWithOtp).toHaveBeenCalledWith({ email: EMAIL, options: { shouldCreateUser: true } });
      expect(a.resetPasswordForEmail).toHaveBeenCalledWith(EMAIL);
      expect(a.resend).toHaveBeenCalledWith({ type: "signup", email: EMAIL });
    }
  });

  it("a password that does not meet the rules asks for no proof: nothing is sent", async () => {
    const proof = vi.fn(numbered());
    const a = auth();
    expect((await createAccount(a, EMAIL, "short", proof)).ok).toBe(false);
    expect(proof).not.toHaveBeenCalled();
    expect(a.signUp).not.toHaveBeenCalled();
  });

  it("a request Supabase refuses for want of a proof says what happened and what to do", async () => {
    const refused = { data: {}, error: { code: "captcha_failed", status: 400, message: "captcha protection: request disallowed (no captcha_token found)" } };
    const message = problemMessage(refused.error, "fallback");
    for (const piece of ["could not confirm that a person is at this form", "Reload the page", "content blocker"]) expect(message).toContain(piece);
    expect(message).not.toContain("captcha");
    const a = auth({ signInWithPassword: vi.fn().mockResolvedValue(refused), signInWithOtp: vi.fn().mockResolvedValue(refused), signUp: vi.fn().mockResolvedValue(refused), resetPasswordForEmail: vi.fn().mockResolvedValue(refused), resend: vi.fn().mockResolvedValue(refused) });
    for (const outcome of [await passwordSignIn(a, EMAIL, GOOD), await requestCode(a, EMAIL), await createAccount(a, EMAIL, GOOD), await requestReset(a, EMAIL), await resendConfirmation(a, EMAIL)]) {
      expect(outcome).toEqual({ ok: false, message });
    }
  });

  it("the calls that spend an emailed code, change a signed-in person's password or leave for Google take no proof", () => {
    const flows = read("lib/signIn/flows.ts");
    for (const name of ["confirmAccount", "verifyCode", "finishReset", "googleSignIn"]) {
      const start = flows.indexOf(`export async function ${name}(`);
      expect(start).toBeGreaterThan(0);
      const body = flows.slice(start, flows.indexOf("\nexport ", start + 1) === -1 ? undefined : flows.indexOf("\nexport ", start + 1));
      expect(body).not.toMatch(/proof|captcha/i);
    }
  });
});

describe("the form", () => {
  const form = (humanCheckKey?: string | null) => renderToStaticMarkup(createElement(SignInForm, { domains: ["emory.edu"], google: true, humanCheckKey }));

  it("draws nothing for the check until a site key is set, and then one place for the widget under the form", () => {
    const without = form();
    expect(without).toBe(form(null));
    expect(without).toContain(">Sign in</button>");
    const withKey = form("1x00000000000000000000AA");
    expect(withKey.startsWith(without)).toBe(true);
    expect(withKey.slice(without.length)).toMatch(/^<div class="mt-4"><p role="status"[^>]*><\/p><div><\/div><\/div>$/);
    // the key is given to Cloudflare's script by the page, never written into the markup
    expect(withKey).not.toContain("1x00000000000000000000AA");
    expect(renderToStaticMarkup(createElement(HumanCheck, { siteKey: null, onProof: () => {} }))).toBe("");
    expect(ASKING).toBe("Please confirm in the box below that you are a person. Then press the button again if nothing happens.");
  });

  it("every step that needs a proof asks the one widget for it", () => {
    const source = read("components/SignInForm.tsx");
    for (const call of ["passwordSignIn(auth(), to, password, proof)", "createAccount(auth(), to, password, proof)", "requestReset(auth(), to, proof)", "requestCode(auth(), to, proof)", "again(auth(), email, proof)"]) {
      expect(source).toContain(call);
    }
    expect(source.match(/<HumanCheck /g)).toHaveLength(1);
    expect(read("app/sign-in/page.tsx")).toContain("humanCheckKey={settings.turnstileSiteKey}");
  });

  it("the widget is Cloudflare's own script, shown only when it wants something, and adds no field to the form", () => {
    expect(TURNSTILE_SCRIPT).toBe("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
    const widget = read("components/signIn/HumanCheck.tsx");
    for (const piece of ['appearance: "interaction-only"', '"response-field": false', "sitekey: siteKey", "turnstile?.reset(widget)", "turnstile?.remove(widget)", ".catch(() => source.gone())"]) expect(widget).toContain(piece);
  });
});

describe("the setting, and what people and the owner are told", () => {
  it("the site key comes from TURNSTILE_SITE_KEY; empty or unset leaves the check out", () => {
    expect(loadSettings({}).turnstileSiteKey).toBeNull();
    expect(loadSettings({ TURNSTILE_SITE_KEY: "  " }).turnstileSiteKey).toBeNull();
    expect(loadSettings({ TURNSTILE_SITE_KEY: " 0x4AAAAAAA-example " }).turnstileSiteKey).toBe("0x4AAAAAAA-example");
    expect(read(".env.example")).toMatch(/^TURNSTILE_SITE_KEY=\r?$/m);
  });

  it("the privacy notice names Cloudflare and what it receives", () => {
    const notice = read("../docs/privacy.html").replace(/\s+/g, " ");
    expect(notice).toContain("<strong>Cloudflare</strong> checks that a person, and not a program, is at the sign-in page (its Turnstile service). When you open that page it receives your IP address and details of your browser and device.");
  });

  it("the deploy notes give the order that never locks anyone out", () => {
    const doc = read("docs/DEPLOY.md").replace(/\s+/g, " ");
    const [site, secret] = [doc.indexOf("set `TURNSTILE_SITE_KEY` to the site key"), doc.indexOf('turn on "Enable CAPTCHA protection"')];
    expect(site).toBeGreaterThan(0);
    expect(secret).toBeGreaterThan(site);
    expect(doc).toContain("Do the steps in this order, or nobody can sign in with an email address in between");
    expect(doc).toContain("To switch it off: turn the Supabase setting off first");
  });
});
