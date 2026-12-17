import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ participant: null as unknown, locale: "en" as "en" | "es" | "fr" | "zh" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace() {}, refresh() {} }),
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));
vi.mock("@/lib/participant.server", () => ({ loadParticipant: async () => page.participant }));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));

import ConsentPage from "@/app/consent/page";
import { ConsentForm, StudyChange } from "@/components/ConsentForm";
import { SignOutButton } from "@/components/SignOutButton";
import { loadSettings } from "@/lib/config";
import { loadConsent } from "@/lib/consent";
import { firstStepsBody, missingTick } from "@/lib/firstStepsForm";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { consentOf, firstSteps, isStudyMember } from "@/lib/participant";
import type { Participant } from "@/lib/participant.server";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import type { Profile } from "@/lib/profiles";
import { MINIMUM_AGE, privacyUrl, TERMS_VERSION, termsUrl } from "@/lib/terms";
import { englishOf, englishShown, renderIn, sameAsEnglish, showsText, withoutKeptText } from "../helpers/i18n";

const LINKS = { terms: "https://example.org/site/terms.html", privacy: "https://example.org/site/privacy.html" };
type Extra = { member?: boolean; termsChangedOn?: string | null };
const form = (ask: { terms: boolean; study: boolean }, extra: Extra = {}) =>
  renderToStaticMarkup(createElement(ConsentForm, { markdown: "# The study\n\nTaking part is optional.", ask, links: LINKS, member: extra.member ?? false, termsChangedOn: extra.termsChangedOn ?? null }));
/** Each button with whether it says it cannot be used yet, and the classes that make it look the way it does. */
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((match) => ({ label: match[1], waiting: /aria-disabled="true"/.test(match[0]), look: /class="([^"]*)"/.exec(match[0])?.[1] }));
const labels = (html: string) => buttons(html).map(({ label, waiting }) => ({ label, waiting }));

const BOTH = { terms: true, study: true };
const NONE = { adult: false, terms: false };
const TICKED = { adult: true, terms: true };

describe("what the first-steps page sends", () => {
  it("sends nothing until both boxes are ticked, and says which one is missing, in the order shown", () => {
    expect(missingTick(BOTH, NONE)).toBe("adult");
    expect(missingTick(BOTH, { adult: true, terms: false })).toBe("terms");
    expect(missingTick(BOTH, { adult: false, terms: true })).toBe("adult");
    expect(missingTick(BOTH, TICKED)).toBeNull();
    for (const ticked of [NONE, { adult: true, terms: false }, { adult: false, terms: true }]) {
      expect(firstStepsBody(BOTH, ticked, "join")).toBeNull();
      expect(firstStepsBody(BOTH, ticked, "decline")).toBeNull();
      expect(firstStepsBody({ terms: true, study: false }, ticked)).toBeNull();
    }
  });

  it("sends the boxes as ticked with either study answer, and never a study answer it was not given", () => {
    expect(firstStepsBody(BOTH, TICKED, "join")).toEqual({ confirm: { adult: true, terms: true }, study: "join" });
    expect(firstStepsBody(BOTH, TICKED, "decline")).toEqual({ confirm: { adult: true, terms: true }, study: "decline" });
    expect(firstStepsBody(BOTH, TICKED)).toBeNull();
  });

  it("leaves out what the page did not ask", () => {
    // The study only (a member asked again): no boxes on the page, so none are needed and none are sent.
    expect(missingTick({ terms: false, study: true }, NONE)).toBeNull();
    expect(firstStepsBody({ terms: false, study: true }, NONE, "decline")).toEqual({ study: "decline" });
    // The terms only: "Continue" sends the boxes and no study answer.
    expect(firstStepsBody({ terms: true, study: false }, TICKED)).toEqual({ confirm: { adult: true, terms: true } });
  });

  it("is what the form uses to decide and to send, and a button pressed too early leads back to the missing box", () => {
    const source = readFileSync("components/ConsentForm.tsx", "utf8");
    expect(source).toContain("const body = firstStepsBody(ask, { adult, terms }, study);");
    expect(source).toContain('(missing === "adult" ? adultBox : termsBox).current?.focus();');
    expect(source).toContain("await save(body)");
    expect(source).toContain('router.replace("/chat")');
    expect(source).not.toContain("declined=1");
  });
});

describe("the first-steps page (the owner, 2026-12-13: general users can use EpiChat if they select not to be part of the study)", () => {
  it("asks a new person to confirm their age and the terms, then offers both answers to the study as equal buttons", () => {
    const html = form(BOTH);
    expect(html).toContain(`I am ${MINIMUM_AGE} or older.`);
    expect(html).toContain(`<a href="${LINKS.terms}" target="_blank" rel="noreferrer"`);
    expect(html).toContain(`<a href="${LINKS.privacy}" target="_blank" rel="noreferrer"`);
    expect(html.match(/\(opens in a new tab\)/g)).toHaveLength(2);
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html.match(/type="checkbox" required=""/g)).toHaveLength(2);
    // Neither box arrives ticked: agreeing is something the person does.
    expect(html).not.toContain('checked=""');
    expect(html).toContain("(optional)");
    expect(html).toContain("Taking part is optional.");
    expect(labels(html)).toEqual([
      { label: "Join the study", waiting: true },
      { label: "Use EpiChat without joining", waiting: true },
    ]);
    // Same look for yes and no, and both stay reachable by keyboard while the boxes are unticked.
    const [yes, no] = buttons(html);
    expect(yes.look).toBe(no.look);
    expect(html).not.toMatch(/<button[^>]* disabled=""/);
    expect(html).toContain("Tick both boxes under");
    // A person who was never in the study is not told that they are.
    expect(html).not.toContain("You are taking part");
    expect(html).not.toContain("changed on");
  });

  it("tells someone already in the study that they are, why they are asked again, and what leaving means", () => {
    const html = form(BOTH, { member: true });
    expect(html).toContain("You are taking part in the usability study.");
    expect(html).toContain("consent text has changed");
    expect(html).toContain("what was collected while you took part is kept for the study");
    expect(labels(html).map((button) => button.label)).toEqual(["Stay in the study", "Leave the study and keep using EpiChat"]);
  });

  it("asks only about the study when the terms are agreed already, with both buttons ready", () => {
    const html = form({ terms: false, study: true }, { member: true });
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("Tick both boxes");
    expect(labels(html)).toEqual([
      { label: "Stay in the study", waiting: false },
      { label: "Leave the study and keep using EpiChat", waiting: false },
    ]);
  });

  it("asks only for the terms when they changed, says since when, and does not show the consent text again", () => {
    const html = form({ terms: true, study: false }, { termsChangedOn: "1 February 2027" });
    expect(html).toContain("The terms of use or the privacy notice changed on 1 February 2027. Please read them and agree again.");
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).not.toContain("Taking part is optional.");
    expect(labels(html)).toEqual([{ label: "Continue", waiting: true }]);
  });

  it("offers a way out to someone who will not answer, and the page puts it beside who is signed in", async () => {
    expect(renderToStaticMarkup(createElement(SignOutButton))).toContain(">Sign out</button>");
    const button = readFileSync("components/SignOutButton.tsx", "utf8");
    expect(button).toContain("auth.signOut()");
    expect(button).toContain('router.replace("/sign-in")');
    const html = await consentPage("en", VISITS[0]);
    expect(html).toContain(`<p class="mt-2 text-sm text-ink-soft">Signed in as ${EMAIL}. Not you, or not now? <button type="button" class="text-accent underline underline-offset-2">Sign out</button></p>`);
  });

  it("offers one button to change the choice later: leaving at one press, joining after a tick that the text was read", () => {
    const leave = renderToStaticMarkup(createElement(StudyChange, { joined: true }));
    expect(labels(leave)).toEqual([{ label: "Leave the study", waiting: false }]);
    expect(leave).not.toContain('type="checkbox"');
    const join = renderToStaticMarkup(createElement(StudyChange, { joined: false }));
    expect(labels(join)).toEqual([{ label: "Join the study", waiting: true }]);
    expect(join).toContain("I have read the text above and want to take part in the study.");
    const source = readFileSync("components/ConsentForm.tsx", "utf8");
    expect(source).toContain("const waiting = !joined && !read;");
    expect(source).toContain('await save({ study: joined ? "decline" : "join" })');
  });

  it("shows the first steps to whoever owes them, and everyone else their choice with the button under the text", async () => {
    const page = readFileSync("app/consent/page.tsx", "utf8");
    for (const piece of ["ask={firstSteps(consentOf(profile), participant.consent.version)}", "links={links}", "member={member}", "termsChangedOn={", 'role="status"']) expect(page).toContain(piece);
    expect(page.indexOf("<ConsentText markdown={markdown} />")).toBeLessThan(page.indexOf("<StudyChange"));
    expect(await consentPage("en", VISITS[0])).toContain('<h2 class="mt-6 text-2xl font-semibold">Before you start</h2>');
    expect(await consentPage("en", VISITS[6])).toContain('<h2 class="mt-6 text-2xl font-semibold">Usability study</h2>');
  });
});

/* The page in every language: the agreement stays English, the page around it does not. */

const OTHERS = ["es", "fr", "zh"] as const;
const EMAIL = "student@example.org";
const EARLIER = "2026-10-01T12:00:00.000Z";
const CONSENT = await loadConsent();
const OLD_TERMS = "2026-10-01";

function stored(over: Partial<Profile> = {}): Profile {
  return {
    userId: "u-1", email: EMAIL, participantType: null, termsVersion: TERMS_VERSION, termsAgreedAt: EARLIER, studyChoice: "joined", studyChoiceAt: EARLIER,
    consentVersion: CONSENT.version, consentedAt: EARLIER, fields: { ...EMPTY_PROFILE, completedAt: EARLIER }, tutorialSeenAt: EARLIER, ...over,
  };
}
const NOT_JOINED = { studyChoice: null, consentVersion: null, consentedAt: null } as const;

type Visit = { name: string; status: "consent" | "ok"; profile: Profile | null };
/** Everyone the page can be for: each combination of what the first steps ask and whether the person is in the study, then the two who are past them. */
const VISITS: Visit[] = [
  { name: "a new person", status: "consent", profile: null },
  { name: "a member asked again about a changed consent text", status: "consent", profile: stored({ consentVersion: "2026-01-01" }) },
  { name: "a member asked about changed terms and a changed consent text", status: "consent", profile: stored({ consentVersion: "2026-01-01", termsVersion: OLD_TERMS }) },
  { name: "a member asked about changed terms", status: "consent", profile: stored({ termsVersion: OLD_TERMS }) },
  { name: "someone who declined, asked about changed terms", status: "consent", profile: stored({ ...NOT_JOINED, studyChoice: "declined", termsVersion: OLD_TERMS }) },
  { name: "someone who has not answered about the study", status: "consent", profile: stored(NOT_JOINED) },
  { name: "a member past the first steps", status: "ok", profile: stored() },
  { name: "someone past the first steps who declined", status: "ok", profile: stored({ ...NOT_JOINED, studyChoice: "declined" }) },
];

function participant(visit: Visit, env: Record<string, string> = {}, email = EMAIL): Participant {
  return { status: visit.status, user: { id: "u-1", email }, profile: visit.profile, settings: loadSettings({ CONTACT_EMAIL: "team@example.org", ...env }), consent: CONSENT };
}

/** The page as its server renders it in `locale`, less React's text separators and useId's numbers, which move with the elements before them. */
async function consentPage(locale: Locale, visit: Visit, env: Record<string, string> = {}, email = EMAIL): Promise<string> {
  page.locale = locale;
  page.participant = participant(visit, env, email);
  return renderIn(locale, await ConsentPage()).replaceAll("<!-- -->", "").replace(/_R_[0-9a-zA-Z]+_/g, "_R_id_");
}

/** The element marked as staying English, contents and all, and where it starts; null when there is none. */
function agreementOf(html: string): { at: number; markup: string } | null {
  const at = html.indexOf('<div lang="en"');
  if (at < 0) return null;
  let depth = 0;
  const tags = /<(\/?)div\b[^>]*>/g;
  tags.lastIndex = at;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return { at, markup: html.slice(at, tag.index + tag[0].length) };
  }
  throw new Error("the agreement is not closed");
}

const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("'", "&#x27;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

describe("the agreement page in every language (stage 2: the agreement stays in English and says so)", () => {
  it("is for every combination of what the first steps ask and whether the person is in the study", () => {
    const seen = VISITS.filter((visit) => visit.status === "consent").map((visit) => {
      const profile = consentOf(visit.profile);
      return JSON.stringify({ ...firstSteps(profile, CONSENT.version), member: isStudyMember(profile) });
    });
    expect(new Set(seen).size).toBe(6);
  });

  it.each(VISITS.map((visit) => [visit.name, visit] as const))("for %s, in English, has neither the mark nor the line", async (_, visit) => {
    const html = await consentPage("en", visit);
    expect(html).not.toMatch(/\slang="/);
    expect(showsText(html, en.legal.englishOnly)).toBe(false);
  });

  it.each(OTHERS.flatMap((locale) => VISITS.map((visit) => [locale, visit.name, visit] as const)))("in %s, for %s, keeps the agreement byte for byte the English one, marked English, under the line that says so", async (locale, _, visit) => {
    const english = await consentPage("en", visit);
    const html = await consentPage(locale, visit);
    const agreement = agreementOf(html);
    expect(agreement, html).not.toBeNull();
    expect(html.split(' lang="en"')).toHaveLength(2);                                  // one part stays English, and only one
    expect(english).toContain(agreement!.markup.replace('<div lang="en"', "<div"));
    expect(html.slice(0, agreement!.at).endsWith(`>${escaped(catalogueFor(locale).legal.englishOnly)}</p>`), html).toBe(true);
    if (visit.status === "ok") {
      // past the first steps: whether they take part, the consent text, the button, and what they agreed to
      for (const piece of ['role="status"', "Taking part in the EpiChat usability study", visit.profile?.studyChoice === "joined" ? ">Leave the study</button>" : ">Join the study</button>", "You agreed to the"]) {
        expect(agreement!.markup).toContain(piece);
      }
      expect(agreement!.markup).not.toContain('href="/chat"');
    } else {
      // the first steps: the form, its boxes, the study, every button and hint
      const ask = firstSteps(consentOf(visit.profile), CONSENT.version);
      expect(agreement!.markup).toContain("<button");
      if (ask.terms) expect(agreement!.markup).toContain("Tick both boxes under");
      if (ask.study) expect(agreement!.markup).toContain("usability study");
      expect(agreement!.markup).not.toContain(EMAIL);
    }
  });

  it.each(OTHERS)("in %s, translates the page around the agreement: its heading, who is signed in, Sign out and the way back", async (locale) => {
    const t = catalogueFor(locale);
    const english = englishOf(locale, { firstSteps: en.firstSteps, common: en.common, legal: en.legal });
    for (const visit of VISITS) {
      const html = await consentPage(locale, visit);
      const frame = withoutKeptText(html);
      expect(englishShown(frame, english), visit.name).toEqual([]);
      expect(sameAsEnglish(locale, await consentPage("en", visit), html, { [EMAIL]: "the address the person signed in with" }), visit.name).toEqual([]);
      if (visit.status === "ok") {
        expect(frame).toContain(`>${escaped(t.firstSteps.studyHeading)}</h2>`);
        expect(frame).toContain(`>${escaped(t.firstSteps.backToChat)}</a>`);
      } else {
        expect(frame).toContain(`>${escaped(t.firstSteps.heading)}</h2>`);
        expect(frame).toContain(`${escaped(t.firstSteps.signedInNotYou(EMAIL, ""))}<button type="button" class="text-accent underline underline-offset-2">${escaped(t.common.signOut)}</button>`);
      }
    }
  });

  it("shows the language menu as the sign-in page does: to everyone once the public has other languages, before that only to an administrator", async () => {
    const menu = 'aria-label="Language"';
    for (const visit of [VISITS[0], VISITS[6]]) {
      expect(await consentPage("en", visit)).not.toContain(menu);
      expect(await consentPage("en", visit, { RESEARCHER_EMAILS: EMAIL })).toContain(menu);
      expect(await consentPage("fr", visit, { RESEARCHER_EMAILS: EMAIL })).toContain('<option value="fr" lang="fr" selected="">Français</option>');
      expect(await consentPage("en", visit, { OFFERED_LANGUAGES: "en,es,fr,zh" })).toContain(menu);
      const placedAsOnSignIn = await consentPage("en", visit, { OFFERED_LANGUAGES: "en,es,fr,zh" });
      expect(placedAsOnSignIn).toMatch(/<main class="relative [^"]*"><div class="absolute top-4 right-4"><select aria-label="Language"/);
    }
  });
});

describe("the terms the app asks people to agree to", () => {
  it("are the ones on the website, by their effective date", () => {
    for (const file of ["../docs/terms.html", "../docs/privacy.html"]) {
      const effective = /EFFECTIVE (\d{1,2}) ([A-Z]+) (\d{4})/.exec(readFileSync(file, "utf8"));
      expect(effective, file).not.toBeNull();
      const [, day, month, year] = effective!;
      const months = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
      expect(`${year}-${String(months.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`, file).toBe(TERMS_VERSION);
    }
  });

  it("are linked on the website whatever the setting's trailing slash, and say 18", () => {
    expect(termsUrl(loadSettings({}).websiteUrl)).toBe("https://ywan446.github.io/epichat/terms.html");
    expect(privacyUrl("https://example.org/site")).toBe("https://example.org/site/privacy.html");
    expect(privacyUrl("https://example.org/site//")).toBe("https://example.org/site/privacy.html");
    expect(readFileSync("../docs/terms.html", "utf8").replace(/\s+/g, " ")).toContain(`When you sign up you confirm that you are ${MINIMUM_AGE} or older and agree to these terms.`);
  });

  it("describe EpiChat as open to everyone with the study optional, with nothing left of the notes from before", () => {
    for (const file of ["../docs/terms.html", "../docs/privacy.html"]) {
      const text = readFileSync(file, "utf8").replace(/\s+/g, " ");
      for (const gone of ["Until EpiChat opens to everyone", "Once EpiChat is open to everyone", "using it means taking part", "legal-note"]) expect(text, file).not.toContain(gone);
    }
    const terms = readFileSync("../docs/terms.html", "utf8").replace(/\s+/g, " ");
    expect(terms).toContain("Anyone aged 18 or older with an email address can use EpiChat.");
    expect(terms).toContain("Taking part in the usability study is your choice.");
    expect(readFileSync("../docs/privacy.html", "utf8").replace(/\s+/g, " ")).toContain("Taking part is your choice, made when you sign up");
  });

  it("say on the sign-in page who may use EpiChat as the setting has it, not ahead of it", () => {
    const page = readFileSync("app/sign-in/page.tsx", "utf8");
    expect(page).toContain("const open = anyEmailAllowed(settings.allowedEmailDomains);");
    expect(en.signIn.openToAnyone).toBe("EpiChat is free to use for anyone aged 18 or older.");
    expect(en.signIn.openToInstitutions).toContain("with an email address at a participating institution.");
    expect(page).toContain("open ? t.openToAnyone : t.openToInstitutions");
  });
});
