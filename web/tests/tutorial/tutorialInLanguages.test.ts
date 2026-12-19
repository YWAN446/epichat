import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { PracticeReport } from "@/components/panel/ReportSection";
import { ProfileSummary } from "@/components/tutorial/ProfileSummary";
import { StepCard } from "@/components/tutorial/StepCard";
import { catalogueFor, type Catalogue } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { TUTORIAL_LAST_STEP } from "@/lib/enums";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import { currentPart, INITIAL } from "@/lib/tutorial/machine";
import { STEPS, cardText, stepsFor, type CardText } from "@/lib/tutorial/steps";
import { leaves, renderIn } from "../helpers/i18n";

const OTHERS = LOCALES.filter((locale) => locale !== "en");

/** The parts of the screen a card can name, each by the path of its label's entry in the catalogue. */
const CONTROLS = {
  dashboard: ["header", "dashboard"],
  profile: ["dashboard", "tabs", "profile"],
  scenario: ["dashboard", "sections", "scenario"],
  data: ["dashboard", "sections", "data"],
  parameters: ["dashboard", "sections", "parameters"],
  runs: ["dashboard", "sections", "runs"],
  report: ["dashboard", "sections", "report"],
  incidence: ["charts", "views", "incidence"],
  next: ["tutorial", "buttons", "next"],
} as const;
type Control = keyof typeof CONTROLS;
const EVERY_CONTROL = Object.keys(CONTROLS) as Control[];

/** Which parts of the screen each card names, written once: checked against the English texts, and held in every language. */
const NAMED: Record<CardText, Control[]> = {
  start: [],
  list: [],
  listFolded: [],
  conversation: [],
  dashboard: ["dashboard", "profile"],
  dashboardFolded: ["dashboard", "profile"],
  example: [],
  proposal: [],
  openScenario: ["dashboard", "scenario"],
  scenario: [],
  dataReply: [],
  dataFetched: [],
  openData: ["data"],
  data: [],
  runReply: [],
  runDone: [],
  openRuns: ["dashboard", "runs"],
  runs: [],
  incidence: ["incidence"],
  chart: [],
  option: [],
  bothRuns: [],
  openParameters: ["parameters"],
  parameters: [],
  reportReply: [],
  reportWritten: [],
  openReport: ["dashboard", "report"],
  downloads: ["next"],
  openProfile: ["profile"],
  profile: [],
  finish: ["dashboard"],
  openDashboard: ["dashboard"],
  question: [],
};
const CARDS = Object.keys(NAMED) as CardText[];

const labelOf = (t: Catalogue, control: Control): string => CONTROLS[control].reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], t) as string;

/** The catalogue with one label changed, as a reader might change it: every other entry is the same. */
function withLabel(t: Catalogue, control: Control, label: string): Catalogue {
  const set = (node: Record<string, unknown>, [key, ...rest]: readonly string[]): Record<string, unknown> => ({ ...node, [key]: rest.length === 0 ? label : set(node[key] as Record<string, unknown>, rest) });
  return set(t as unknown as Record<string, unknown>, CONTROLS[control]) as unknown as Catalogue;
}

/** Whether `words` stand in `text` as a whole word or words, not inside another (Data in "Database" does not count). */
const hasWord = (text: string, words: string) => new RegExp(`(?<![\\p{L}\\p{N}])${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text);
const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

const RECORDED = readFileSync(new URL("../fixtures/english/tutorial-cards.txt", import.meta.url), "utf8").replaceAll("\r\n", "\n").split("\n");

describe("the tutorial's cards in English", () => {
  it("say what the recording of English says, letter for letter", () => {
    for (const step of STEPS) {
      step.parts.forEach((part, index) => {
        expect(RECORDED).toContain(`step ${step.number}.${index} text: ${cardText(en, part.text)}`);
        if (part.folded) expect(RECORDED).toContain(`step ${step.number}.${index} folded text: ${cardText(en, part.folded.text)}`);
      });
    }
    expect(RECORDED).toContain(`open the dashboard: ${cardText(en, "openDashboard")}`);
  });

  it("are every card of the catalogue: the steps', the folded ones', the one that opens the Dashboard, and the question", () => {
    const used = stepsFor(1).flatMap((step) => step.parts.flatMap((part) => [part.text, ...(part.folded ? [part.folded.text] : [])]));
    const narrow = currentPart(STEPS, { ...INITIAL, step: 2, part: 0 }, true).text;
    expect(narrow).toBe("openDashboard");
    expect(used).toContain("question"); // the card of a recording with a question before the run
    expect(new Set([...used, narrow])).toEqual(new Set(Object.keys(en.tutorial.cards)));
    expect(new Set(CARDS)).toEqual(new Set(Object.keys(en.tutorial.cards)));
  });

  it("name the parts of the screen the list says, each by its English label, and no other", () => {
    for (const key of CARDS) {
      const text = cardText(en, key);
      for (const control of EVERY_CONTROL) expect(hasWord(text, labelOf(en, control)), `${key} and ${control}: "${text}"`).toBe(NAMED[key].includes(control));
    }
  });

  it("keep the question for a recording that has one, in a sentence of its own", () => {
    expect(cardText(en, "question")).toBe("The assistant asks before it assumes. Press this reply to answer.");
  });
});

describe.each(LOCALES)("the tutorial's cards in %s", (locale) => {
  const t = catalogueFor(locale);

  it("follow a label a reader changes: a card that names a part of the screen takes its label from the catalogue", () => {
    for (const control of EVERY_CONTROL) {
      const changed = withLabel(t, control, "⟪changed⟫");
      for (const key of CARDS) expect(cardText(changed, key).includes("⟪changed⟫"), `${key} and ${control}`).toBe(NAMED[key].includes(control));
    }
  });
});

describe.each(OTHERS)("the tutorial's cards in %s", (locale) => {
  const t = catalogueFor(locale);

  it("each differ from the English", () => {
    for (const key of CARDS) expect(cardText(t, key), key).not.toBe(cardText(en, key));
  });

  it("name each part of the screen by the language's own label, and never by the English one", () => {
    for (const key of CARDS) {
      const text = cardText(t, key);
      for (const control of NAMED[key]) expect(text, `${key} names ${control}`).toContain(labelOf(t, control));
      // a label the language writes as English does ("Incidence" in French) is the language's own
      for (const control of EVERY_CONTROL.filter((c) => labelOf(t, c) !== labelOf(en, c))) expect(hasWord(text, labelOf(en, control)), `${key} has the English "${labelOf(en, control)}": "${text}"`).toBe(false);
    }
  });
});

describe.each(LOCALES)("the tutorial's own words in %s", (locale) => {
  const t = catalogueFor(locale);
  const tu = t.tutorial;

  it("are the card's band and buttons", () => {
    const card = (props: Partial<Parameters<typeof StepCard>[0]>) => renderIn(locale, h(StepCard, { step: 1, text: "…", onEnd: () => {}, ...props }));
    const first = card({ step: 0, endLabel: tu.buttons.skipTutorial, primary: { label: tu.buttons.start, onPress: () => {} } });
    for (const piece of [`aria-label="${escaped(tu.name)}"`, `>${escaped(tu.band.practice)}<`, `>${escaped(tu.buttons.start)}<`, `>${escaped(tu.buttons.skipTutorial)}<`]) expect(first).toContain(piece);
    const press = card({ step: 5, onSkip: () => {} });
    for (const piece of [`>${escaped(tu.band.step(5, TUTORIAL_LAST_STEP))}<`, `>${escaped(tu.buttons.skipStep)}<`, `>${escaped(tu.buttons.end)}<`]) expect(press).toContain(piece);
    expect(card({ step: TUTORIAL_LAST_STEP })).toContain(`>${escaped(tu.band.finished)}<`);
  });

  it("number the steps from 1 to the last", () => {
    expect(tu.band.step(3, TUTORIAL_LAST_STEP)).toMatch(/(?<!\d)3(?!\d)/);
    expect(tu.band.step(3, TUTORIAL_LAST_STEP)).toMatch(/(?<!\d)10(?!\d)/);
  });

  it("are the practice report's line under its downloads; the report's own title and line are marked with the recording's language on a page in another", () => {
    // a report recorded in the page's language: nothing marked
    const own = renderIn(locale, h(PracticeReport, { title: "A title", subtitle: "A line", language: locale }));
    expect(own).toContain(`>${escaped(tu.practiceReport)}<`);
    expect(own).not.toContain(" lang=");
    // English's, on a page in another language: its title and line are marked English, the page's own line is not
    const english = renderIn(locale, h(PracticeReport, { title: "A title", subtitle: "A line", language: "en" }));
    expect(english).toContain(`>${escaped(tu.practiceReport)}<`);
    if (locale === "en") expect(english).toBe(own);
    else {
      expect(english).toContain('<div lang="en"><p class="font-medium">A title</p><p class="text-xs text-ink-faint">A line</p></div>');
      expect(english.split(" lang=")).toHaveLength(2);
    }
  });

  it("are the practice Profile tab's: the questionnaire's labels where they are the same in English, the answers as the questionnaire names them", () => {
    const full: ProfileFields = { ...EMPTY_PROFILE, role: "epidemiologist", experience: "some", goals: ["learning", "deciding"], diseaseInterest: "measles", countryInterest: "KEN", affiliation: "Emory University", homeCountry: "USA", preferredLanguage: "en" };
    const html = renderIn(locale, h(ProfileSummary, { profile: full }));
    const f = t.profile.fields;
    for (const label of [t.profile.memoryKinds.role, tu.profile.experience, tu.profile.goals, f.disease, f.country, f.affiliation, f.homeCountry, f.language]) expect(html).toContain(`>${escaped(label)}<`);
    for (const answer of [t.profile.roles.epidemiologist, t.profile.experiences.some, t.quantities.names([t.profile.goals.learning, t.profile.goals.deciding]), t.names.diseases.measles, t.names.countries.KEN, t.names.countries.USA]) expect(html).toContain(`>${escaped(answer)}<`);
    expect(html).toContain(`>${escaped(tu.profile.note)}<`);
    const empty = renderIn(locale, h(ProfileSummary, { profile: EMPTY_PROFILE }));
    expect(empty.split(`>${escaped(tu.profile.notSet)}<`).length - 1).toBe(8);
  });
});

describe("the practice Profile tab's labels of its own", () => {
  it("are those with no entry of the same English in the questionnaire's area", () => {
    const questionnaire = new Set(leaves(en.profile).map(([, value]) => value));
    for (const [key, value] of leaves(en.tutorial.profile)) expect(questionnaire.has(value), `tutorial.profile.${key}`).toBe(false);
    expect(en.profile.memoryKinds.role).toBe("Role");
  });
});
