import { readFileSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ participant: null as unknown, locale: "en" as "en" | "es" | "fr" | "zh" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace() {}, refresh() {} }),
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
}));
vi.mock("@/lib/participant.server", () => ({ loadParticipant: async () => page.participant }));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));

import ProfilePage from "@/app/profile/page";
import { ProfileSetup } from "@/components/ProfileSetup";
import { MemoryItem, MemoryListView, Preferences, ProblemLine, ProfilePanel, draftOf, patchOf } from "@/components/panel/ProfilePanel";
import { ownProblem } from "@/lib/client/problem";
import { loadSettings } from "@/lib/config";
import { loadConsent } from "@/lib/consent";
import { EXPERIENCE_LABELS, GOAL_LABELS, MEMORY_KINDS, MEMORY_KIND_LABELS, RESULTS_PREF_LABELS, ROLE_LABELS } from "@/lib/enums";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";
import type { Locale } from "@/lib/i18n/locales";
import type { Participant } from "@/lib/participant.server";
import type { Memory } from "@/lib/profile/about";
import { countryIso3For, diseaseKeyFor, homeCountryIso3For } from "@/lib/client/profile";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import { TERMS_VERSION } from "@/lib/terms";
import { englishOf, englishShown, renderIn, sameAsEnglish, showsText, withoutElements, withoutKeptText } from "../helpers/i18n";

const read = (file: string) => readFileSync(file, "utf8");

describe("the profile page", () => {
  it("decides from loadParticipant, sends the unconsented to consent and the signed-out to sign in, and renders the questionnaire", () => {
    const page = read("app/profile/page.tsx");
    for (const piece of ["loadParticipant()", 'export const dynamic = "force-dynamic"', 'redirect("/consent")', 'redirect("/sign-in")', "<ProfileSetup", "prefillRole("]) {
      expect(page).toContain(piece);
    }
  });

  it("asks the questionnaire, resolves the country to its code, posts to the setup route, and opens the chat", () => {
    const form = read("components/ProfileSetup.tsx");
    for (const piece of ['fetch("/api/profile/setup"', 'router.replace("/chat")', "<datalist", "countryIso3For(", "t.saveFailed", "t.problems", "required"]) {
      expect(form).toContain(piece);
    }
    const html = renderIn("en", setup(EMPTY_PROFILE, false));
    expect(html).toContain(">Tell us about yourself</h1>");
    expect([en.profile.saveFailed, en.profile.problems.country]).toEqual(["Could not save. Please try again.", "Pick a country from the list."]);
  });

  it("sends someone past the first steps on through the chat, which hands an unprofiled one to the profile page, as the consent page does", () => {
    // Someone enrolled before the terms existed has a profile already: the chat is where they belong, not the questionnaire.
    expect(read("components/ConsentForm.tsx")).toContain('router.replace("/chat")');
    expect(read("app/chat/page.tsx")).toContain("redirectFor(participant.status)");
    expect(read("lib/participant.ts")).toContain('if (status === "profile") return "/profile";');
    expect(read("app/consent/page.tsx")).toContain('redirect("/profile")');
  });

  it("ships the consent text with the new page and routes", () => {
    const config = read("next.config.ts");
    for (const route of ['"/profile"', '"/api/profile"', '"/api/profile/setup"', '"/api/memories"', '"/api/memories/[id]"']) expect(config).toContain(route);
  });
});

describe("the Profile tab", () => {
  it("is a real tab list beside Details, with the arrow keys moving the selection", () => {
    const tabs = read("components/panel/PanelTabs.tsx");
    for (const piece of ['role="tablist"', 'role="tab"', "aria-selected", 'role="tabpanel"', "aria-controls", '"ArrowRight"', '"ArrowLeft"', "{texts.dashboard.tabs[id]}"]) expect(tabs).toContain(piece);
    expect(en.dashboard.tabs).toEqual({ details: "This conversation", profile: "Profile" });
  });

  it("keeps both panels mounted, so a half-edited profile and the Details sections survive a tab switch", () => {
    const tabs = read("components/panel/PanelTabs.tsx");
    expect(tabs).toContain('hidden={tab !== "details"}');
    expect(tabs).toContain('hidden={tab !== "profile"}');
    expect(tabs).not.toContain('tab === "details" ? details : profile');
  });

  it("shows the profile, the preferences, and the memory as three sections with the spec's words", () => {
    const panel = read("components/panel/ProfilePanel.tsx");
    for (const piece of ["loadMemories(", "patchProfile(", "addMemory(", "updateMemory(", "removeMemory(", "forgetAll(", "memoryAddedLine(", "memoryWrites", "<datalist", "countryIso3For(", 'role="switch"', "onSectionOpen("]) {
      expect(panel).toContain(piece);
    }
    expect(panel).not.toContain("window.confirm");
    const html = renderIn("en", h(ProfilePanel, { profile: FULL, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING }));
    for (const title of ["Profile", "Preferences", "Memory"]) expect(html).toContain(`<span class="flex-1">${title}</span>`);
    expect(html).toContain("Changes reach the assistant from your next conversation.");
    expect(renderIn("en", h(Preferences, { profile: FULL, onProfileChange: NOTHING }))).toContain("<span>Remember things about me across conversations</span>");
    const list = (over: Partial<Parameters<typeof MemoryListView>[0]>) =>
      renderIn("en", h(MemoryListView, { enabled: true, state: { status: "ready", items: [] }, problem: null, confirming: false, busy: false, onRetry: NOTHING, onSave: PRESSED, onRemove: NOTHING, onAdd: PRESSED, onConfirm: NOTHING, onForget: NOTHING, ...over }));
    expect(list({})).toContain("Nothing remembered yet. The assistant adds what you tell it about your role, your situation, and your preferences; you can add your own.");
    expect(list({ state: { status: "failed" } })).toContain('<p class="text-xs text-warn-ink">Memory could not be loaded. <button type="button" class="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50">Retry</button></p>');
    expect(list({ state: { status: "ready", items: MEMORIES } })).toContain(">Forget everything</button>");
    // the confirmation's question and its two buttons, each its word alone
    const asked = list({ state: { status: "ready", items: MEMORIES }, confirming: true });
    expect(asked).toContain(`<span class="text-xs">Forget all ${MEMORIES.length} memories?</span>`);
    expect(asked).toMatch(/>Forget<\/button>/);
    expect(asked).toMatch(/>Keep<\/button>/);
    expect(list({ state: { status: "ready", items: MEMORIES.slice(0, 1) }, confirming: true })).toContain('<span class="text-xs">Forget all 1 memory?</span>');
  });

  it("is wired into the chat: the tabs in the right column, the preferred download first, and a lapsed profile sent to the page", () => {
    const chat = read("components/Chat.tsx");
    for (const piece of ["<PanelTabs", "<ProfilePanel", '"profile_required"', 'router.replace("/profile")', 'onSectionOpen("profile")', "memoryWrites={artifacts.memoryWrites}", "preferredFormat={profile.reportFormat}", "initialProfile"]) {
      expect(chat).toContain(piece);
    }
    const details = read("components/panel/DetailsPanel.tsx");
    expect(details).toContain("preferredFormat");
    expect(details).not.toContain(">Details</h2>");
    expect(read("components/panel/ReportSection.tsx")).toContain("orderFormats(");
    expect(read("components/Welcome.tsx")).toContain("{t.profileHint}");
    expect(en.chat.welcome.profileHint).toContain("Profile tab");
    for (const page of ["app/chat/page.tsx", "app/chat/[id]/page.tsx"]) {
      const source = read(page);
      expect(source).toContain("initialProfile=");
      // the lists of names are the catalogue's, in the page's language: the page no longer hands the database's to the chat
      expect(source).not.toContain("diseases=");
    }
  });
});

/* The questionnaire and the Profile tab in every language */

const OTHERS = ["es", "fr", "zh"] as const;
const NOTHING = () => {};
const PRESSED = async () => true;
const EMAIL = "student@example.org";
const EARLIER = "2026-10-01T12:00:00.000Z";
const FULL: ProfileFields = {
  role: "epidemiologist", experience: "some", goals: ["learning", "deciding"], diseaseInterest: "measles", countryInterest: "KEN", decisions: "Whether to run a catch-up campaign",
  affiliation: "Emory University", homeCountry: "USA", preferredLanguage: "en", resultsPref: "charts", reportFormat: "docx", memoryEnabled: true, completedAt: EARLIER,
};
const MEMORIES: Memory[] = MEMORY_KINDS.map((kind, i) => ({ id: `m-${i + 1}`, kind, text: `A ${kind} to remember, number ${i + 1}`, source: i % 2 ? "agent" : "participant", createdAt: EARLIER }));
/** The test's own answers, the same in every language: what a person typed, and the English name of the languages' list. */
const SAMPLES: Record<string, string> = {
  "Whether to run a catch-up campaign": "typed by the person", "Emory University": "typed by the person", "English": "a language's English name, as the list has it",
};

const setup = (initial: ProfileFields, completed: boolean) => h(ProfileSetup, { initial, prefillRole: null, completed, accountId: "u-1" });
/** Each form control as the form reads it when it sends: its tag with the values and choices, less what is only read (labels, placeholders, the mark of a language). */
const controls = (html: string) => [...html.matchAll(/<(?:input|select|option|textarea|datalist|button)\b[^>]*>/g)].map((match) => match[0].replace(/\s(?:placeholder|aria-label|lang)="[^"]*"/g, ""));
const englishFor = (locale: Locale) => englishOf(locale, { profile: en.profile, firstSteps: en.firstSteps });
/** The suggestion lists of names, the disease's, the country's and the home country's, in either form: in the page's language. */
const NAMED_LIST = /\slist="(?:panel-)?(disease|country|home-country)-options"/;
/**
 * The controls as the form sends them: a disease or a country by its code, as the form sends it whatever the page's language
 * (a name the lists do not know as it is), and without the lists of names, which are the page's.
 */
function sent(locale: Locale, html: string): string[] {
  const t = catalogueFor(locale);
  const codeOf: Record<string, (text: string) => string | null> = { disease: (text) => diseaseKeyFor(t, text), country: (text) => countryIso3For(t, text), "home-country": (text) => homeCountryIso3For(t, text) };
  const lists = withoutElements(html, (tag) => /^<datalist id="(?:panel-)?(?:disease|country|home-country)-options"/.test(tag));
  return controls(lists).map((tag) => {
    const field = NAMED_LIST.exec(tag)?.[1];
    return field ? tag.replace(/\svalue="([^"]*)"/, (_, value: string) => ` value="${codeOf[field](value.replaceAll("&#x27;", "'")) ?? value}"`) : tag;
  });
}
/** The page's suggestion lists: the names each offers, and whether it says it is English. */
const datalists = (html: string) => [...html.matchAll(/<datalist id="([\w-]+)"([^>]*)>([\s\S]*?)<\/datalist>/g)].map(([, id, rest, inside]) => ({ id, english: rest.includes(' lang="en"'), names: [...inside.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]) }));

describe("the questionnaire and the Profile tab in every language", () => {
  it("keep the English of each choice equal to the About block's, which the assistant reads", () => {
    expect(en.profile.roles).toEqual(ROLE_LABELS);
    expect(en.profile.experiences).toEqual(EXPERIENCE_LABELS);
    expect(en.profile.goals).toEqual(GOAL_LABELS);
    expect(en.profile.resultsPrefs).toEqual(RESULTS_PREF_LABELS);
    expect(en.profile.memoryKinds).toEqual(MEMORY_KIND_LABELS);
  });

  it.each(OTHERS)("in %s, the questionnaire is translated, its diseases and countries are the page's, the languages' list stays English and says so, and it sends what English sends", (locale) => {
    const t = catalogueFor(locale);
    for (const initial of [EMPTY_PROFILE, FULL]) {
      for (const completed of [false, true]) {
        const english = renderIn("en", setup(initial, completed));
        const html = renderIn(locale, setup(initial, completed));
        expect(sent(locale, html)).toEqual(sent("en", english));
        expect(english).not.toMatch(/\slang="/);
        const lists = datalists(html);
        expect(lists.map((list) => [list.id, list.english])).toEqual([["disease-options", false], ["country-options", false], ["home-country-options", false], ["language-options", true]]);
        expect(lists[0].names).toContain(t.names.diseases.measles);
        expect(lists[1].names).toContain(t.names.countries.KEN);
        expect(lists[2].names).toContain(t.names.countries.USA);
        expect(englishShown(withoutKeptText(html), englishFor(locale))).toEqual([]);
        expect(sameAsEnglish(locale, english, html, SAMPLES)).toEqual([]);
        expect(showsText(html, catalogueFor(locale).profile.setup.heading)).toBe(true);
        if (completed) expect(showsText(html, catalogueFor(locale).firstSteps.backToChat)).toBe(true);
      }
    }
  });

  it.each(["en", ...OTHERS] as const)("in %s, the menu's language never becomes the stored Preferred language", (locale) => {
    // the field shows what is stored, by its English name, and nothing when nothing is: the page's language is not an answer
    expect(renderIn(locale, setup(FULL, true))).toMatch(/<input id="language"[^>]* value="English"/);
    expect(renderIn(locale, setup(EMPTY_PROFILE, false))).toMatch(/<input id="language"[^>]* value=""/);
    expect(renderIn(locale, h(ProfilePanel, { profile: FULL, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING }))).toMatch(/<input list="panel-language-options"[^>]* value="English"/);
    // the tab saves only what changed, and the menu changes nothing of it
    expect(patchOf(catalogueFor(locale), draftOf(catalogueFor(locale), FULL), FULL, "KEN", "USA")).toEqual({});
    expect(read("components/LanguageMenu.tsx")).not.toMatch(/api\/profile|preferredLanguage/);
  });

  it("sends the questionnaire's answers as the form holds them, with nothing of the page's language", () => {
    const form = read("components/ProfileSetup.tsx");
    expect(form).toContain("const body = { role, experience, goals, diseaseInterest: disease.trim() ? (diseaseKeyFor(texts, disease) ?? disease.trim()) : null, countryInterest: iso3, decisions: decisions.trim() || null, affiliation: affiliation.trim() || null, homeCountry: homeIso3, preferredLanguage: language.trim() || null, resultsPref, reportFormat };");
    for (const english of ["Please choose", "Pick a country", "Could not save", "Tell us about yourself", "Save and continue", "(optional)"]) expect(form).not.toContain(english);
  });

  const tab = (memoryEnabled: boolean): ReactNode[] => [
    h(ProfilePanel, { profile: { ...FULL, memoryEnabled }, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING }),
    h(Preferences, { profile: { ...FULL, memoryEnabled }, onProfileChange: NOTHING }),
    h("ul", null, MEMORIES.map((memory) => h(MemoryItem, { key: memory.id, memory, busy: false, onSave: PRESSED, onRemove: NOTHING }))),
  ];
  const list = (over: Partial<Parameters<typeof MemoryListView>[0]>) =>
    h(MemoryListView, { enabled: true, state: { status: "ready", items: MEMORIES }, problem: null, confirming: false, busy: false, onRetry: NOTHING, onSave: PRESSED, onRemove: NOTHING, onAdd: PRESSED, onConfirm: NOTHING, onForget: NOTHING, ...over });
  // each list in English and in the page's language: EpiChat's own problem, and a route's, are in the page's language
  const lists = (own: string, gone = en.problems.routes.memoryGone): ReactNode[] => [
    list({ state: { status: "loading" } }),
    list({ state: { status: "failed" }, enabled: false }),
    list({ state: { status: "ready", items: [] } }),
    list({}),
    list({ confirming: true }),
    list({ confirming: true, state: { status: "ready", items: MEMORIES.slice(0, 1) } }),
    list({ problem: ownProblem(own) }),
    list({ problem: ownProblem(gone) }),
  ];

  it.each(OTHERS)("in %s, the Profile tab is translated in every state its list can be in, its dates too; the languages' list stays English and the memories are the person's words", (locale) => {
    const t = catalogueFor(locale);
    const englishNodes = [...tab(true), ...tab(false), ...lists(en.profile.saveFailed)];
    const nodes = [...tab(true), ...tab(false), ...lists(t.profile.saveFailed, t.problems.routes.memoryGone)];
    nodes.forEach((node, index) => {
      const english = renderIn("en", englishNodes[index]);
      const html = renderIn(locale, node);
      expect(sent(locale, html)).toEqual(sent("en", english));
      expect(english).not.toMatch(/\slang="/);
      for (const list of datalists(html)) expect([list.id, list.english]).toEqual([list.id, list.id === "panel-language-options"]);
      expect(englishShown(withoutKeptText(html), englishFor(locale))).toEqual([]);
      expect(sameAsEnglish(locale, english, html, { ...SAMPLES, ...Object.fromEntries(MEMORIES.map((memory) => [memory.text, "what the person or the assistant wrote"])) })).toEqual([]);
    });
    const items = renderIn(locale, tab(true)[2]);
    for (const memory of MEMORIES) expect(items).toContain(`<p lang="" class="flex-1">${memory.text}</p>`);
    expect(items).toContain(t.profile.memory.addedByYou(longDate(locale, new Date(EARLIER))));
    expect(items).toContain(t.profile.memory.addedByAssistant(longDate(locale, new Date(EARLIER))).replaceAll("'", "&#x27;"));
    expect(renderIn(locale, lists(t.profile.saveFailed)[4])).toContain(t.profile.memory.forgetAll(MEMORIES.length).replaceAll("'", "&#x27;"));
  });

  it("shows EpiChat's own problem and a route's message in the page's language, unmarked", () => {
    const own = (locale: Locale) => renderIn(locale, h(ProblemLine, { problem: ownProblem(catalogueFor(locale).profile.saveFailed) }));
    const route = (locale: Locale) => renderIn(locale, h(ProblemLine, { problem: ownProblem(catalogueFor(locale).problems.routes.memoryGone) }));
    expect(own("en")).toBe('<p role="alert" class="text-xs text-warn-ink">Could not save. Please try again.</p>');
    expect(route("en")).toBe('<p role="alert" class="text-xs text-warn-ink">That memory is no longer there.</p>');
    expect(own("fr")).toBe("<p role=\"alert\" class=\"text-xs text-warn-ink\">Impossible d&#x27;enregistrer. Veuillez réessayer.</p>");
    expect(route("fr")).toBe('<p role="alert" class="text-xs text-warn-ink">Cet élément mémorisé n&#x27;existe plus.</p>');
  });
});

const CONSENT = await loadConsent();

describe("the questionnaire's page in every language", () => {
  async function profilePage(locale: Locale, env: Record<string, string> = {}): Promise<string> {
    page.locale = locale;
    page.participant = {
      status: "profile", user: { id: "u-1", email: EMAIL }, settings: loadSettings({ CONTACT_EMAIL: "team@example.org", ...env }), consent: CONSENT,
      profile: { userId: "u-1", email: EMAIL, participantType: null, termsVersion: TERMS_VERSION, termsAgreedAt: EARLIER, studyChoice: "declined", studyChoiceAt: EARLIER, consentVersion: null, consentedAt: null, fields: EMPTY_PROFILE, tutorialSeenAt: null },
    } satisfies Participant;
    return renderIn(locale, await ProfilePage());
  }

  it("says who is signed in in the page's language", async () => {
    expect(await profilePage("en")).toContain(`<p class="mt-6 text-sm text-ink-soft">Signed in as ${EMAIL}.</p>`);
    for (const locale of OTHERS) {
      const html = await profilePage(locale);
      expect(html).toContain(`<p class="mt-6 text-sm text-ink-soft">${catalogueFor(locale).firstSteps.signedInAs(EMAIL).replaceAll("'", "&#x27;")}</p>`);
      expect(englishShown(withoutKeptText(html), englishFor(locale))).toEqual([]);
    }
  });

  it("shows the language menu as the sign-in page does: to everyone once the public has other languages, before that only to an administrator", async () => {
    const menu = 'aria-label="Language"';
    expect(await profilePage("en")).not.toContain(menu);
    expect(await profilePage("en", { RESEARCHER_EMAILS: EMAIL })).toContain(menu);
    expect(await profilePage("en", { OFFERED_LANGUAGES: "en,es,fr,zh" })).toMatch(/<main class="relative [^"]*"><div class="absolute top-4 right-4"><select aria-label="Language"/);
  });
});

describe("consent and deployment (profile)", () => {
  it("tells people that their answers and the assistant's memory are kept, in the consent text and the privacy notice", () => {
    const consent = read("content/consent.md").replace(/\s+/g, " ");
    expect(consent).toContain("your profile answers, what the assistant remembers about you");
    const notice = read("../docs/privacy.html").replace(/\s+/g, " ");
    expect(notice).toContain("your answers to the profile questions");
    expect(notice).toContain("what the assistant remembers about you between conversations, which you can see, edit and switch off");
  });

  it("documents the migration, the routes, and the verification steps", () => {
    const doc = read("docs/DEPLOY.md");
    for (const phrase of ["0006_profile_memory.sql", "## 6g. Profile verification", "/api/profile", "/api/memories", "profile_completed", "memory_added", "memory_toggled", "version: 2026-10-10", "Tell us about yourself", "seq = 1"]) {
      expect(doc).toContain(phrase);
    }
  });
});
