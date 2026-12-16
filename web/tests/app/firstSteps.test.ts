import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, refresh() {} }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));

import { ConsentForm, StudyChange } from "@/components/ConsentForm";
import { SignOutButton } from "@/components/SignOutButton";
import { loadSettings } from "@/lib/config";
import { firstStepsBody, missingTick } from "@/lib/firstStepsForm";
import { en } from "@/lib/i18n/catalogue/en";
import { MINIMUM_AGE, privacyUrl, TERMS_VERSION, termsUrl } from "@/lib/terms";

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

  it("offers a way out to someone who will not answer, and the page puts it beside who is signed in", () => {
    expect(renderToStaticMarkup(createElement(SignOutButton))).toContain(">Sign out</button>");
    const button = readFileSync("components/SignOutButton.tsx", "utf8");
    expect(button).toContain("auth.signOut()");
    expect(button).toContain('router.replace("/sign-in")');
    const page = readFileSync("app/consent/page.tsx", "utf8");
    expect(page).toContain("Signed in as {participant.user?.email}. Not you, or not now? <SignOutButton />");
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

  it("shows the first steps to whoever owes them, and everyone else their choice with the button under the text", () => {
    const page = readFileSync("app/consent/page.tsx", "utf8");
    for (const piece of ["Before you start", "ask={firstSteps(consentOf(profile), participant.consent.version)}", "links={links}", "member={member}", "termsChangedOn={", "Usability study", 'role="status"']) expect(page).toContain(piece);
    expect(page.indexOf("<ConsentText markdown={markdown} />")).toBeLessThan(page.indexOf("<StudyChange"));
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
