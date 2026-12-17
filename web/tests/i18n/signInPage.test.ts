import { readFileSync } from "node:fs";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { englishOf, leaves, renderIn, showsText } from "../helpers/i18n";

const page = vi.hoisted(() => ({ locale: "en" as "en" | "es" | "fr" | "zh", env: {} as Record<string, string> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, refresh() {} }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { email: "student@emory.edu" } } }) } }) }));
vi.mock("@/lib/supabase/providers", () => ({ googleSignInEnabled: async () => true }));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));
vi.mock("@/lib/config", async (original) => {
  const real = (await original()) as typeof import("@/lib/config");
  return { ...real, loadSettings: () => real.loadSettings(page.env) };
});

const { SignInForm } = await import("@/components/SignInForm");
const { ForbiddenNotice } = await import("@/components/ForbiddenNotice");
const { HumanCheck } = await import("@/components/signIn/HumanCheck");
const { ChatHeader } = await import("@/components/ChatHeader");
const { default: SignInPage } = await import("@/app/sign-in/page");
const { en } = await import("@/lib/i18n/catalogue/en");
const { SHARED, catalogueFor } = await import("@/lib/i18n/catalogue");
type Locale = "en" | "es" | "fr" | "zh";

const OTHERS = ["es", "fr", "zh"] as const;
/** Every English sentence of the two areas, and the fixed words of each English function, a reader would notice; less the entries the language may keep as in English. */
const englishFor = (locale: Locale) => englishOf(locale, { signIn: en.signIn, header: en.header });

const form = (props: { domains?: string[]; google?: boolean; mode?: "signin" | "signup" | "reset"; sent?: "code" | "confirm" | "reset"; error?: string; humanCheckKey?: string | null } = {}) =>
  createElement(SignInForm, {
    domains: props.domains ?? ["*"],
    google: props.google ?? true,
    humanCheckKey: props.humanCheckKey ?? null,
    initial: { mode: props.mode, sent: props.sent, email: "student@emory.edu", error: props.error },
  });

const header = (props: { canShare?: boolean; unseen?: boolean } = {}) =>
  createElement(ChatHeader, { busy: false, onShare: () => {}, canShare: props.canShare ?? true, onMenu: () => {}, onDashboard: () => {}, menuOpen: false, dashboardOpen: false, unseen: props.unseen ?? true, languages: ["en", "es", "fr", "zh"] });

async function signInPage(locale: Locale, env: Record<string, string>, params: Record<string, string>): Promise<string> {
  page.locale = locale;
  page.env = env;
  return renderIn(locale, await SignInPage({ searchParams: Promise.resolve(params) }));
}

/** Everything the sign-in page, its forms and the top bar can show in one language, as far as props and the address reach. */
async function everything(locale: Locale): Promise<string[]> {
  const shown: string[] = [];
  for (const mode of ["signin", "signup", "reset"] as const) {
    for (const sent of [undefined, "code", "confirm", "reset"] as const) {
      for (const google of [false, true]) shown.push(renderIn(locale, form({ mode, sent, google, domains: ["emory.edu"], humanCheckKey: "site-key", error: catalogueFor(locale).signIn.googleDidNotFinish })));
    }
  }
  for (const open of [false, true]) for (const contactEmail of ["", "team@example.org"]) shown.push(renderIn(locale, createElement(ForbiddenNotice, { contactEmail, open })));
  shown.push(renderIn(locale, createElement(HumanCheck, { siteKey: "site-key", onProof: () => {} })));
  shown.push(renderIn(locale, header()), renderIn(locale, header({ canShare: false, unseen: false })));
  const settings: Record<string, string>[] = [
    { ALLOWED_EMAIL_DOMAINS: "emory.edu", CONTACT_EMAIL: "team@example.org", OFFERED_LANGUAGES: "en,es,fr,zh" },
    { ALLOWED_EMAIL_DOMAINS: "*", CONTACT_EMAIL: "" },
  ];
  for (const env of settings) {
    const visits: Record<string, string>[] = [{}, { forbidden: "1" }, { google: "failed" }, { mode: "signup" }, { mode: "reset" }];
    for (const params of visits) shown.push(await signInPage(locale, env, params));
  }
  return shown;
}

describe("the sign-in page and the top bar in another language", () => {
  it.each(OTHERS)("shows no English sentence of the sign-in texts in %s", (locale) => {
    const html = renderIn(locale, form({ domains: ["*"], google: true }));
    const english = leaves(en.signIn).map(([, v]) => v).filter((v): v is string => typeof v === "string" && !SHARED.includes(v) && v.length > 3);
    for (const sentence of english) expect(showsText(html, sentence), sentence).toBe(false);
  });

  it.each(OTHERS)("in %s, no form, step, notice, page or top bar shows an English sentence or the fixed words of one", async (locale) => {
    const english = englishFor(locale);
    for (const html of await everything(locale)) {
      for (const words of english) expect(showsText(html, words), `${words}\n\n${html}`).toBe(false);
    }
  });

  it.each(OTHERS)("in %s, the address a code went to is still set in bold, and the page's two links keep their places", async (locale) => {
    for (const sent of ["code", "reset"] as const) expect(renderIn(locale, form({ sent }))).toContain('<span class="font-medium">student@emory.edu</span>');
    const html = await signInPage(locale, { CONTACT_EMAIL: "team@example.org" }, {});
    const texts = catalogueFor(locale).signIn;
    const escaped = (text: string) => text.replaceAll("'", "&#x27;");
    expect(html).toContain(`href="https://ywan446.github.io/epichat/privacy.html" target="_blank" rel="noreferrer">${escaped(texts.privacyNotice)}</a>`);
    expect(html).toContain(`href="https://ywan446.github.io/epichat/terms.html" target="_blank" rel="noreferrer">${escaped(texts.termsOfUse)}</a>`);
    expect(html).toContain('href="mailto:team@example.org">team@example.org</a>');
  });
});

describe("the sign-in page and the top bar in English", () => {
  it("shows the sign-in texts of today in English", () => {
    const html = renderIn("en", form({ domains: ["*"], google: true }));
    for (const text of [
      en.signIn.signInHeading, en.signIn.continueWithGoogle, en.signIn.or, en.signIn.emailLabel, en.signIn.passwordFields.password.label, en.signIn.passwordFields.password.show,
      en.signIn.show, en.signIn.signInButton, en.signIn.emailMeSignInCode, en.signIn.forgotPassword, en.signIn.newHere,
    ]) {
      expect(html).toContain(text);
    }
  });

  it("are today's sentences, entry by entry", () => {
    const s = en.signIn;
    expect([s.signInHeading, s.signUpHeading, s.resetHeading, s.codeHeading, s.confirmHeading]).toEqual(["Sign in", "Create your account", "Set or reset your password", "Enter your sign-in code", "Confirm your email address"]);
    expect([s.passwordFields.password.show, s.passwordFields.password.hide, s.passwordFields.newPassword.show, s.passwordFields.newPassword.hide, s.passwordFields.again.show, s.passwordFields.again.hide]).toEqual([
      "Show password", "Hide password", "Show new password", "Hide new password", "Show the same password again", "Hide the same password again",
    ]);
    expect(s.codeArrives(s.codeSentTo("student@emory.edu"))).toBe("We sent an eight-digit code to student@emory.edu. It can take a minute to arrive. Look in the spam folder too.");
    expect(s.codeArrives(s.codeSentIfAccount("student@emory.edu"))).toBe("If there is an account for student@emory.edu, we sent it an eight-digit code. It can take a minute to arrive. Look in the spam folder too.");
    expect([s.resendCode, s.resendCodeIn(42), s.checking, s.creating, s.sending, s.signingIn]).toEqual(["Send a new code", "Send a new code (in 42 s)", "Checking…", "Creating…", "Sending…", "Signing in…"]);
    expect([s.passwordsDiffer, s.codeAccepted, s.continueWithoutPassword]).toEqual(["The two passwords are not the same.", "The code was accepted and you are signed in. Choose the password.", "Continue without a new password"]);
    expect([s.passwordRules.length(8), s.passwordRules.letter, s.passwordRules.digit, s.passwordRules.special, s.passwordRules.met, s.passwordRules.notMet]).toEqual(["At least 8 characters", "A letter (a to z)", "A number", "A special character, such as ! @ # -", "(met)", "(not met yet)"]);
    expect(s.humanCheckAsking).toBe("Please confirm in the box below that you are a person.");
    expect(s.ifMistakenWriteToTeam(s.ineligibleAccount)).toBe("This account cannot use EpiChat, so you were signed out. EpiChat is open to addresses at the participating institutions only. If you think this is a mistake, write to the EpiChat team.");
    expect([en.header.conversations, en.header.chat, en.header.share, en.header.dashboard, en.header.dashboardShort]).toEqual(["Conversations", "Chat", "Share", "Dashboard", "Dashboard"]);
    expect(en.sidebar.account.researcherView).toBe("Researcher view");
    expect(en.legal.englishOnly).toBe("This part is in English.");
  });

  it("writes the page's paragraph with its two links exactly as before", async () => {
    const html = await signInPage("en", { ALLOWED_EMAIL_DOMAINS: "*", CONTACT_EMAIL: "team@example.org" }, {});
    expect(html).toContain(
      '<p class="mt-1.5 leading-relaxed">EpiChat is free to use for anyone aged 18 or older. Your conversations and records of how you use the app are kept and used to improve EpiChat, as the <a class="text-accent underline underline-offset-2" href="https://ywan446.github.io/epichat/privacy.html" target="_blank" rel="noreferrer">privacy notice</a> says. EpiChat is also the subject of a usability study. Taking part in it is optional: after you sign in for the first time you agree to the <a class="text-accent underline underline-offset-2" href="https://ywan446.github.io/epichat/terms.html" target="_blank" rel="noreferrer">terms of use</a> and choose whether to join the study.</p>',
    );
    expect(html).toContain('<p class="mt-3 leading-relaxed">Questions: <a class="text-accent underline underline-offset-2" href="mailto:team@example.org">team@example.org</a></p>');
  });
});

describe("where the menu sits on the sign-in page", () => {
  it("is anchored to the page's column, and with one language the page has no menu", async () => {
    const one = await signInPage("en", { OFFERED_LANGUAGES: "en" }, {});
    expect(one).toContain('<main class="relative mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">');
    expect(one).not.toContain("<select");
    const four = await signInPage("es", { OFFERED_LANGUAGES: "en,es,fr,zh" }, {});
    expect(four).toMatch(/<main class="relative [^"]*"><div class="absolute top-4 right-4"><select/);
  });
});

describe("the human check in the page's language", () => {
  // Cloudflare's codes (developers.cloudflare.com/turnstile/reference/supported-languages/): two letters, or the
  // language and country in lower case; Simplified Chinese is zh-cn. Without one the widget follows the browser.
  it("draws Turnstile's widget in the language of the page, not the browser's", async () => {
    const { widgetOptions, proofSource } = await import("@/lib/signIn/humanCheck");
    const handlers = { source: proofSource(() => {}), note() {} };
    const languages = Object.fromEntries((["en", "es", "fr", "zh"] as const).map((locale) => [locale, widgetOptions("site-key", handlers, locale).language]));
    expect(languages).toEqual({ en: "en", es: "es", fr: "fr", zh: "zh-cn" });
    const widget = readFileSync("components/signIn/HumanCheck.tsx", "utf8");
    expect(widget).toContain("const locale = useLocale();");
    expect(widget).toContain("}, locale),");
    expect(widget).toContain("[siteKey, onProof, locale]");
  });
});

describe("the catalogue in the second language's other areas", () => {
  it("holds the line later stages put above what stays in English", () => {
    expect(catalogueFor("es").legal.englishOnly).toBe("Esta parte está en inglés.");
    expect(catalogueFor("fr").legal.englishOnly).toBe("Cette partie est en anglais.");
    expect(catalogueFor("zh").legal.englishOnly).toBe("此部分为英文。");
  });
});
