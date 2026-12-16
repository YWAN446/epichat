import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";

describe("the sign-in page: a password, an emailed code or Google, and no link in any email", () => {
  const form = readFileSync("components/SignInForm.tsx", "utf8");
  const flows = readFileSync("lib/signIn/flows.ts", "utf8");
  const page = readFileSync("app/sign-in/page.tsx", "utf8");
  // The words the form and the page show, in English; the other languages are checked against these in tests/i18n.
  const english = readFileSync("lib/i18n/catalogue/en.ts", "utf8");

  it("asks for the eight-digit code after every email and offers no sign-in link", () => {
    expect(en.signIn.codeSentTo("student@emory.edu")).toContain("eight-digit code");
    expect(en.signIn.codeSentIfAccount("student@emory.edu")).toContain("eight-digit code");
    for (const entry of ["t.codeSentTo", "t.codeSentIfAccount"]) expect(form).toContain(entry);
    for (const type of ['type: "email"', 'type: "signup"', 'type: "recovery"']) expect(flows).toContain(type);
    expect(form + flows + english).not.toMatch(/emailRedirectTo|magic link|six-digit|token_hash/i);
  });

  it("has no page for an emailed link to land on; the one callback route is Google's", () => {
    expect(existsSync("app/auth/confirm/route.ts")).toBe(false);
    expect(existsSync("app/auth/confirm/page.tsx")).toBe(false);
    expect(existsSync("app/reset-password/page.tsx")).toBe(false);
    const callback = readFileSync("app/auth/callback/route.ts", "utf8");
    expect(callback).toContain("exchangeCodeForSession(code)");
    expect(callback).not.toMatch(/verifyOtp|token_hash/);
  });

  it("checks the domain in the form before every email and goes to the chat after sign-in", () => {
    expect(flows).toContain("isAllowedEmail(");
    expect(form).toContain('router.replace("/chat")');
  });

  it("opens only the forms it knows from the address, and starts the password form with the signed-in person's address", () => {
    expect(page).toContain('mode === "signup" || mode === "reset" ? mode : undefined');
    expect(page).toContain('start === "reset" ? await signedInEmail() : undefined');
    expect(page).toContain('googleReturn === "failed"');
  });

  it("leaves who may use EpiChat to the server, for every way in", () => {
    const gate = readFileSync("lib/participant.ts", "utf8");
    expect(gate).toContain("!user.email_confirmed_at || !isAllowedEmail(user.email, settings.allowedEmailDomains)");
    expect(readFileSync("app/auth/callback/route.ts", "utf8")).toContain("${origin}/chat");
  });

  it("shows the Google button only when the Supabase project has Google switched on", () => {
    expect(page).toContain("googleSignInEnabled()");
    expect(page).toContain("google={google}");
  });

  it("passes a Google sign-in that landed on the home page on to the callback route", () => {
    const home = readFileSync("app/page.tsx", "utf8");
    expect(home).toContain("redirect(`${CALLBACK_PATH}?code=${encodeURIComponent(code)}`)");
    expect(home.indexOf("CALLBACK_PATH}?code")).toBeLessThan(home.indexOf("auth.getUser()"));
  });

  it("says before sign-in that the study is optional, and links the terms and the privacy notice", () => {
    // Saying no to the study no longer signs anyone out, so the page has no "declined" notice.
    expect(page).not.toContain("declined");
    expect(page).toContain("settings.contactEmail");
    expect(en.signIn.about(en.signIn.openToAnyone, en.signIn.privacyNotice, en.signIn.termsOfUse)).toContain("usability study. Taking part in it is optional");
    expect(page).toMatch(/placed\(\s*t\.about,/);
    expect(page).toContain("termsUrl(settings.websiteUrl)");
    expect(page).toContain("privacyUrl(settings.websiteUrl)");
  });

  it("signs out an account that is not eligible and says so, instead of bouncing it between pages", () => {
    expect(page).toContain("forbidden");
    expect(page).toContain("<ForbiddenNotice");
    const notice = readFileSync("components/ForbiddenNotice.tsx", "utf8");
    expect(notice).toContain("auth.signOut()");
    expect(en.signIn.ineligibleAccount).toContain("cannot use EpiChat");
    expect(notice).toContain("t.ineligibleAccount");
    // With any address allowed, the only account turned away is one whose address is unconfirmed, and the notice says that instead.
    expect(page).toContain("const open = anyEmailAllowed(settings.allowedEmailDomains);");
    expect(page).toContain("<ForbiddenNotice contactEmail={settings.contactEmail} open={open} />");
    expect(en.signIn.unconfirmedAccount).toContain("email address is not confirmed yet");
    expect(notice).toContain("open ? t.unconfirmedAccount : t.ineligibleAccount");
  });
});
