import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, refresh() {} }) }));

import { ConsentForm, StudyChange } from "@/components/ConsentForm";
import { loadSettings } from "@/lib/config";
import { MINIMUM_AGE, privacyUrl, TERMS_VERSION, termsUrl } from "@/lib/terms";

const LINKS = { terms: "https://example.org/site/terms.html", privacy: "https://example.org/site/privacy.html" };
const form = (ask: { terms: boolean; study: boolean }) => renderToStaticMarkup(createElement(ConsentForm, { markdown: "# The study\n\nTaking part is optional.", ask, links: LINKS }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((match) => ({ label: match[1], disabled: / disabled=""/.test(match[0]) }));

describe("the first-steps page (the owner, 2026-12-13: general users can use EpiChat if they select not to be part of the study)", () => {
  it("asks a new person to confirm their age and the terms, then offers both answers to the study as buttons", () => {
    const html = form({ terms: true, study: true });
    expect(html).toContain(`I am ${MINIMUM_AGE} or older.`);
    expect(html).toContain(`<a href="${LINKS.terms}" target="_blank" rel="noreferrer"`);
    expect(html).toContain(`<a href="${LINKS.privacy}" target="_blank" rel="noreferrer"`);
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    // Neither box arrives ticked: agreeing is something the person does.
    expect(html).not.toContain('checked=""');
    expect(html).toContain("(optional)");
    expect(html).toContain("Taking part is optional.");
    expect(buttons(html)).toEqual([
      { label: "Join the study", disabled: true },
      { label: "Use EpiChat without joining", disabled: true },
    ]);
    expect(html).toContain("Tick both boxes above to continue.");
  });

  it("asks only about the study when the terms are agreed already, with both buttons ready", () => {
    const html = form({ terms: false, study: true });
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("Tick both boxes");
    expect(buttons(html)).toEqual([
      { label: "Join the study", disabled: false },
      { label: "Use EpiChat without joining", disabled: false },
    ]);
  });

  it("asks only for the terms when the study is answered already, without showing the consent text again", () => {
    const html = form({ terms: true, study: false });
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).not.toContain("Taking part is optional.");
    expect(buttons(html)).toEqual([{ label: "Continue", disabled: true }]);
  });

  it("sends the boxes only when they were asked and ticked, and goes on to the chat whichever study answer was given", () => {
    const source = readFileSync("components/ConsentForm.tsx", "utf8");
    expect(source).toContain("const ready = !ask.terms || (adult && terms);");
    expect(source).toContain("...(ask.terms ? { confirm: { adult: true, terms: true } } : {})");
    expect(source).toContain('router.replace("/chat")');
    expect(source).not.toContain("declined=1");
    expect(source).not.toContain("signOut");
  });

  it("offers one button to change the choice later: leaving for a member, joining for anyone else", () => {
    expect(buttons(renderToStaticMarkup(createElement(StudyChange, { joined: true })))).toEqual([{ label: "Leave the study", disabled: false }]);
    expect(buttons(renderToStaticMarkup(createElement(StudyChange, { joined: false })))).toEqual([{ label: "Join the study", disabled: false }]);
  });

  it("shows the first steps to whoever owes them and the choice to everyone else", () => {
    const page = readFileSync("app/consent/page.tsx", "utf8");
    for (const piece of ["Before you start", "ask={firstSteps(consentOf(profile), participant.consent.version)}", "links={links}", "Usability study"]) expect(page).toContain(piece);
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
});
