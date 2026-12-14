import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, refresh() {} }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));

import { SignInForm } from "@/components/SignInForm";
import type { Mode, Sent } from "@/lib/signIn/form";

const DOMAINS = ["emory.edu"];
const form = (props: { google?: boolean; mode?: Mode; sent?: Sent; error?: string } = {}) =>
  renderToStaticMarkup(createElement(SignInForm, { domains: DOMAINS, google: props.google ?? false, initial: { mode: props.mode, sent: props.sent, email: props.sent ? "student@emory.edu" : undefined, error: props.error } }));
const GOOGLE = "Continue with Google";

describe("the sign-in form (the owner, 2026-12-13: email and password or Google, and the emailed code stays)", () => {
  it("opens on email and password, with the emailed code one press away and the other two forms linked", () => {
    const html = form();
    for (const piece of [">Sign in</h2>", 'autoComplete="current-password"', ">Sign in</button>", "Email me a sign-in code instead", "Forgot password?", "New here? Create an account"]) {
      expect(html).toContain(piece);
    }
    expect(html).toContain('type="password"');
    expect(html).toContain('aria-label="Show password"');
  });

  it("offers Google only when the project has it switched on, on the sign-in and the sign-up form and not on the password form", () => {
    expect(form()).not.toContain(GOOGLE);
    expect(form({ google: true })).toContain(GOOGLE);
    expect(form({ google: true, mode: "signup" })).toContain(GOOGLE);
    expect(form({ mode: "signup" })).not.toContain(GOOGLE);
    expect(form({ google: true, mode: "reset" })).not.toContain(GOOGLE);
  });

  it("asks a new account for a password twice and shows the four rules, none met yet", () => {
    const html = form({ mode: "signup" });
    for (const piece of ["Create your account", "At least 8 characters", "A letter (a to z)", "A number", "A special character", "The same password again", "Create account", "Have an account? Sign in"]) expect(html).toContain(piece);
    // The rules are tied to the field they describe, and both fields stop at the length Supabase stores.
    expect(html).toMatch(/id="password"[^>]*aria-describedby="password-rules"|aria-describedby="password-rules"[^>]*id="password"/);
    expect(html).toContain('<ul id="password-rules"');
    expect(html.match(/maxLength="72"/g)).toHaveLength(2);
    expect(html.match(/\(not met yet\)/g)).toHaveLength(4);
    expect(html.match(/autoComplete="new-password"/g)).toHaveLength(2);
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*>Create account/);
  });

  it("tells a person who only ever used emailed codes that the password form sets a first password", () => {
    const html = form({ mode: "reset" });
    for (const piece of ["Set or reset your password", "set a first password if you have only signed in with emailed codes", "Email me a code", "Back to sign in"]) expect(html).toContain(piece);
    expect(html).not.toContain('type="password"');
  });

  it("waits for the eight-digit code after each email, and never mentions a link", () => {
    const code = form({ sent: "code" });
    for (const piece of ["Enter your sign-in code", "We sent an eight-digit code to", "student@emory.edu", "Sign-in code", "spam folder", "Send a new code", "Use a different address"]) expect(code).toContain(piece);
    const confirm = form({ mode: "signup", sent: "confirm" });
    for (const piece of ["Confirm your email address", "Confirm and sign in", "Code from the email"]) expect(confirm).toContain(piece);
    const reset = form({ mode: "reset", sent: "reset" });
    for (const piece of ["If there is an account for", "New password", "At least 8 characters", "Save the password and sign in"]) expect(reset).toContain(piece);
    // For a password manager: the address the new password belongs to.
    expect(reset).toMatch(/<input[^>]*autoComplete="username"[^>]*value="student@emory.edu"/);
    for (const html of [code, confirm, reset]) {
      expect(html).toContain('autoComplete="one-time-code"');
      expect(html).not.toMatch(/\blink\b/i);
    }
  });

  it("shows why Google sign-in came back without signing in", () => {
    expect(form({ error: "Google sign-in did not finish. Try again, or use your email address." })).toMatch(/role="alert"[^>]*>Google sign-in did not finish/);
  });
});
