import { createElement as h, createRef, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { elementsOf, treeOf } from "../helpers/elements";
import { englishOf, englishShown, escaped, inLanguage, renderIn, sameAsEnglish, withoutKeptText } from "../helpers/i18n";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {} }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));

const { AccountMenu, AccountMenuItems } = await import("@/components/AccountMenu");
const { Chat } = await import("@/components/Chat");
const { ChatHeader } = await import("@/components/ChatHeader");
const { Composer } = await import("@/components/Composer");
const { ConversationList, ConversationListView } = await import("@/components/ConversationList");
const { LanguageMenu, menuChoices } = await import("@/components/LanguageMenu");
const { RecapBar } = await import("@/components/RecapBar");
const { CopyButton, ShareDialog } = await import("@/components/ShareDialog");
const { SignOutButton } = await import("@/components/SignOutButton");
const { StageStrip } = await import("@/components/StageStrip");
const { Suggestions } = await import("@/components/Suggestions");
const { Welcome } = await import("@/components/Welcome");
const { WorkspaceShell } = await import("@/components/WorkspaceShell");
const { useTexts } = await import("@/components/i18n/TextsContext");
const { draftsOf } = await import("@/lib/client/drafts");
const { DEFAULT_LAYOUT } = await import("@/lib/client/layout");
const { introQuestions } = await import("@/lib/client/welcome");
const { STAGES } = await import("@/lib/enums");
const { catalogueFor } = await import("@/lib/i18n/catalogue");
const { en } = await import("@/lib/i18n/catalogue/en");
const { longDate, shortDate } = await import("@/lib/i18n/dates");
const { LOCALES } = await import("@/lib/i18n/locales");
const { EMPTY_PROFILE } = await import("@/lib/profile/schema");
type Locale = (typeof LOCALES)[number];
type Block = import("@/lib/chat/events").Block;

const OTHERS = ["es", "fr", "zh"] as const;
const NOTHING = () => {};
const LANGUAGES = ["en", "es", "fr", "zh"] as Locale[];
const NOW = new Date(2026, 9, 8, 12);
const ITEMS = [
  { id: "c-1", title: "Measles in Nairobi", updatedAt: new Date(2026, 9, 8, 9).toISOString() },
  { id: "c-2", title: "Dengue in Lima", updatedAt: new Date(2026, 9, 7, 9).toISOString() },
  { id: "c-3", title: "Influenza in Lyon", updatedAt: new Date(2026, 8, 30, 9).toISOString() },
  { id: "c-4", title: "Cholera in Dhaka", updatedAt: new Date(2025, 11, 25, 9).toISOString() },
];
const SHARE = { token: "tok-123", url: "/s/tok-123", takenAt: "2026-10-09T12:00:00.000Z", turnCount: 3 };
const TURNS = [
  {
    id: "t-1", userText: "Measles in Nairobi", notice: null,
    blocks: [
      { kind: "text", text: "Measles it is." }, { kind: "stage", stage: "configure" }, { kind: "recap", items: ["Measles", "Nairobi, 4.4 million people", "Agents"] },
      { kind: "suggestions", items: ["Fetch the data"] },
    ] as Block[],
  },
];

const header = (over: Partial<Parameters<typeof ChatHeader>[0]> = {}) =>
  h(ChatHeader, { busy: false, onShare: NOTHING, canShare: true, onMenu: NOTHING, onDashboard: NOTHING, menuOpen: false, dashboardOpen: false, unseen: true, languages: LANGUAGES, ...over });
const composer = (over: Partial<Parameters<typeof Composer>[0]> = {}) =>
  h(Composer, { value: "", onChange: NOTHING, onSubmit: NOTHING, onKeyDown: NOTHING, disabled: false, maxLength: 6000, inputRef: createRef<HTMLTextAreaElement>(), onAttach: NOTHING, ...over });
const listView = (over: Partial<Parameters<typeof ConversationListView>[0]> = {}) =>
  h(ConversationListView, { items: ITEMS, currentId: "c-1", busy: false, now: NOW, confirming: null, failed: false, onNew: NOTHING, onPick: NOTHING, onDelete: NOTHING, onBlur: NOTHING, ...over });
const items = (over: Partial<Parameters<typeof AccountMenuItems>[0]> = {}) =>
  h(AccountMenuItems, { contactEmail: "team@example.org", websiteUrl: "https://example.org/", researcher: true, onProfile: NOTHING, onSignOut: NOTHING, onFollow: NOTHING, ...over });
const welcome = (over: Partial<Parameters<typeof Welcome>[0]> = {}) =>
  h(Welcome, { disabled: false, contactEmail: "team@example.org", error: null, onPick: NOTHING, children: "COMPOSER", ...over });
const shell = (over: Partial<Parameters<typeof WorkspaceShell>[0]> = {}) =>
  h(WorkspaceShell, { header: null, sidebar: "LIST", panel: "DASH", drawerOpen: false, sheetOpen: false, onClose: NOTHING, columnRef: { current: null }, layout: DEFAULT_LAYOUT, onResize: NOTHING, children: "MAIN", ...over });
const chat = (over: Partial<Parameters<typeof Chat>[0]> = {}) =>
  h(Chat, {
    email: "student@emory.edu", accountId: "u-1", conversations: ITEMS, initial: null, maxMessageChars: 6000, contactEmail: "team@example.org", websiteUrl: "https://example.org/", initialShare: null,
    initialProfile: EMPTY_PROFILE, tutorialOffer: false, researcher: true, languages: LANGUAGES, ...over,
  });

/**
 * Every component of the frame in every state its props reach, and the inner parts that only a press or the browser's
 * clock reaches; the share dialog's two states are screens of their own (tests/i18n/pagesInLanguages.test.ts).
 */
function frame(locale: Locale): [string, ReactNode][] {
  const t = catalogueFor(locale);
  return [
    ["top bar", header()],
    ["top bar, nothing to share yet", header({ canShare: false, unseen: false, busy: true })],
    ["language menu", h(LanguageMenu, { offered: LANGUAGES })],
    ["account menu", h(AccountMenu, { email: "student@emory.edu", contactEmail: "team@example.org", websiteUrl: "https://example.org/", researcher: true, onProfile: NOTHING })],
    ["account menu, open", items()],
    ["account menu, open, no address", items({ contactEmail: "", researcher: false })],
    ["conversation list", h(ConversationList, { items: ITEMS, currentId: "c-1", busy: false, onNew: NOTHING, onPick: NOTHING, onRemoved: NOTHING })],
    ["conversation list, empty and busy", h(ConversationList, { items: [], currentId: null, busy: true, onNew: NOTHING, onPick: NOTHING, onRemoved: NOTHING })],
    ["conversation list by day, a delete to confirm, one that failed", listView({ confirming: "c-2", failed: true })],
    ["message box", composer()],
    ["message box, working", composer({ disabled: true, onAttach: undefined })],
    ["message box, reading an attachment", composer({ attaching: true, note: t.chat.attach.readingPicture })],
    ["message box, a reply to stop", composer({ onStop: NOTHING })],
    ["message box, stopping", composer({ onStop: NOTHING, stopping: true })],
    ["decisions, one", h(RecapBar, { items: ["Measles"] })],
    ["decisions, three", h(RecapBar, { items: ["Measles", "Nairobi", "Agents"] })],
    ...STAGES.map((stage): [string, ReactNode] => [`stages at ${stage}`, h(StageStrip, { stage })]),
    ["the assistant's suggestions", h(Suggestions, { items: ["Fetch the data"], source: "model", disabled: false, onPick: NOTHING })],
    ["EpiChat's drafts", h(Suggestions, { items: draftsOf(t).configure, source: "draft", disabled: false, onPick: NOTHING })],
    ["welcome with the offer and EpiChat's own problem", welcome({ offer: { onTake: NOTHING, onDecline: NOTHING }, error: { text: t.chat.reply.interrupted } })],
    ["welcome with a route's message", welcome({ contactEmail: "", error: { text: t.problems.chat.unavailable } })],
    ["copy, pressed", h(CopyButton, { copied: true, onCopy: NOTHING })],
    ["shell with the list open", shell({ drawerOpen: true })],
    ["shell with the Dashboard open", shell({ sheetOpen: true })],
    ["sign out", h(SignOutButton)],
    ["chat, empty, with the offer", chat({ tutorialOffer: true })],
    ["chat, a conversation", chat({ initial: { id: "c-1", title: "Measles in Nairobi", turns: TURNS }, initialShare: SHARE })],
  ];
}

const AREAS = { chat: en.chat, sidebar: en.sidebar, share: en.share, header: en.header, common: en.common, dashboard: en.dashboard, activity: en.activity, parameters: en.parameters, quantities: en.quantities, data: en.data, charts: en.charts, results: en.results, profile: en.profile };
/** The test's own data, the same on every page: each with why. */
const SAMPLES: Record<string, string> = {
  "student@emory.edu": "the person's address, under the avatar",
  "Measles it is.": "the assistant's reply in the conversation",
  S: "the avatar's letter, from the address",
  COMPOSER: "the message box's place in the welcome, a stand-in",
  LIST: "the conversation list's place in the shell, a stand-in",
  DASH: "the Dashboard's place in the shell, a stand-in",
  MAIN: "the middle column's place in the shell, a stand-in",
};

describe("the frame of the workspace in another language", () => {
  it.each(OTHERS)("in %s, no part of the frame shows an English sentence of its areas, or the fixed words of one", (locale) => {
    const english = englishOf(locale, AREAS);
    for (const [name, node] of frame(locale)) {
      const html = withoutKeptText(renderIn(locale, node));
      expect(englishShown(html, english), `${name}\n\n${html}`).toEqual([]);
    }
  });

  it.each(OTHERS)("in %s, no part of the frame shows a text in the very words of the English page, less the shared names and the test's data", (locale) => {
    const english = frame("en");
    frame(locale).forEach(([name, node], index) => {
      const shown = renderIn(locale, node);
      expect(sameAsEnglish(locale, renderIn("en", english[index][1]), shown, SAMPLES), `${name}\n\n${shown}`).toEqual([]);
    });
  });

  it.each(OTHERS)("in %s, EpiChat's own buttons are in the language, unmarked; the assistant's words are marked as of no known language", (locale) => {
    const t = catalogueFor(locale);
    const drafts = renderIn(locale, h(Suggestions, { items: draftsOf(t).configure, source: "draft", disabled: false, onPick: NOTHING }));
    expect(drafts).not.toContain("lang=");
    for (const draft of draftsOf(t).configure) expect(drafts).toContain(`>${escaped(draft)}</button>`);
    const model = renderIn(locale, h(Suggestions, { items: ["Fetch the data", "Use agents"], source: "model", disabled: false, onPick: NOTHING }));
    expect(model.match(/<button [^>]*lang=""[^>]*>/g)).toHaveLength(2);
    const start = renderIn(locale, welcome());
    for (const chip of [...introQuestions(t), ...draftsOf(t).understand]) expect(start).toContain(`>${escaped(chip)}</button>`);
    expect(start).not.toMatch(/<button [^>]*lang=/);
    // the route's message and EpiChat's own are each in the page's language (the route answers in the person's): unmarked
    const route = catalogueFor(locale).problems.chat.unavailable;
    expect(renderIn(locale, welcome({ error: { text: route } }))).toContain(`<p role="alert" class="mb-3 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink">${escaped(route)}</p>`);
    expect(renderIn(locale, welcome({ error: { text: catalogueFor(locale).chat.reply.interrupted } }))).not.toContain('<p role="alert" lang=');
    // the decisions are the assistant's, the titles the person's
    expect(renderIn(locale, h(RecapBar, { items: ["Measles", "Nairobi"] }))).toContain('<span lang="">Measles</span>');
    expect(renderIn(locale, listView())).toContain('<span lang="" class="truncate">Measles in Nairobi</span>');
  });

  it.each(LANGUAGES)("in %s, the welcome's questions and examples and the drafts above the box send the very text they read (multi-language stage 3)", (locale) => {
    const t = catalogueFor(locale);
    const sent: [string, string][] = [];
    const start = elementsOf(treeOf(welcome({ onPick: (text: string, source: string) => sent.push([text, source]) }), inLanguage(locale)), (shape) => shape.type === "button");
    for (const button of start) (button.props.onClick as () => void)();
    expect(sent).toEqual([...introQuestions(t).map((text) => [text, "intro"]), ...draftsOf(t).understand.map((text) => [text, "draft"])]);
    expect(start.map((button) => button.children)).toEqual(sent.map(([text]) => text));
    const replies: string[] = [];
    const above = elementsOf(treeOf(h(Suggestions, { items: draftsOf(t).configure, source: "draft", disabled: false, onPick: (reply: string) => replies.push(reply) }), inLanguage(locale)), (shape) => shape.type === "button");
    for (const button of above) (button.props.onClick as () => void)();
    expect(replies).toEqual(draftsOf(t).configure);
    expect(above.map((button) => button.children)).toEqual(replies);
  });

  it("marks nothing on an English page, so English markup does not change", () => {
    const pages = [h(Suggestions, { items: draftsOf(en).configure, source: "draft", disabled: false, onPick: NOTHING }), h(Suggestions, { items: ["Fetch the data"], source: "model", disabled: false, onPick: NOTHING }), welcome({ error: { text: en.problems.chat.unavailable } }), h(RecapBar, { items: ["Measles"] }), listView()];
    for (const node of pages) expect(renderIn("en", node)).not.toContain("lang=");
  });

  it.each(LOCALES)("in %s, the stages, the day labels and the share line read from the catalogue", (locale) => {
    const t = catalogueFor(locale);
    const strip = renderIn(locale, h(StageStrip, { stage: "ground" }));
    for (const stage of STAGES) expect(strip).toContain(`>${t.chat.stages[stage]}</li>`);
    expect(strip).toContain(t.chat.stageHints.ground.replaceAll("'", "&#x27;"));
    const list = renderIn(locale, listView());
    for (const label of [t.sidebar.today, t.sidebar.yesterday]) expect(list).toContain(`>${escaped(label)}</h2>`);
    // an older day by its date, with the year when it is not this year's
    for (const [iso, withYear] of [[ITEMS[2].updatedAt, false], [ITEMS[3].updatedAt, true]] as const) expect(list).toContain(`>${escaped(shortDate(locale, new Date(iso), withYear))}</h2>`);
    // when the shared copy was taken, and how many exchanges it holds
    const line = t.share.snapshot(longDate(locale, new Date(SHARE.takenAt)), SHARE.turnCount);
    expect(renderIn(locale, h(ShareDialog, { open: true, conversationId: "c-1", share: SHARE, onChange: NOTHING, onClose: NOTHING }))).toContain(`<p class="text-xs text-ink-faint">${escaped(line)}</p>`);
  });
});

describe("the top bar on a phone", () => {
  const bar = (locale: Locale, over: Partial<Parameters<typeof ChatHeader>[0]> = {}) => renderIn(locale, header(over));
  const startTags = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
  const classOf = (tag: string) => (/class="([^"]*)"/.exec(tag)?.[1] ?? "").split(" ");

  it.each(LOCALES)("in %s, below 640 px the language menu is a globe the size of the bar's icons, with the native select laid over it", (locale) => {
    const t = catalogueFor(locale);
    const html = bar(locale);
    const menu = /<span ([^>]*)><svg ([^>]*)>.*?<\/svg><select ([^>]*)>(.*?)<\/select><\/span>/.exec(html);
    expect(menu, html).not.toBeNull();
    const [, wrapper, globe, select, options] = menu!;
    // the globe: hidden from screen readers, gone from 640 px; its box is the ☰ button's (px-2.5, 32 px high)
    expect(globe).toContain('aria-hidden="true"');
    expect(classOf(globe)).toEqual(expect.arrayContaining(["size-4", "sm:hidden"]));
    expect(classOf(wrapper)).toEqual(expect.arrayContaining(["relative", "shrink-0", "max-sm:px-2.5", "max-sm:py-2"]));
    // the select: the same name and options as before, invisible over the globe below 640 px, focusable, with the ring drawn on the globe
    expect(select).toContain(`aria-label="${t.languageMenu.label}"`);
    expect(classOf(select)).toEqual(expect.arrayContaining(["max-sm:absolute", "max-sm:inset-0", "max-sm:opacity-0", "max-w-32"]));
    expect(select).not.toContain("tabindex");
    expect(classOf(wrapper)).toEqual(expect.arrayContaining(["max-sm:has-focus-visible:outline-2", "max-sm:has-focus-visible:outline-offset-2", "max-sm:has-focus-visible:outline-accent"]));
    expect(options.match(/<option /g)).toHaveLength(4);
    expect(renderIn(locale, h(LanguageMenu, { offered: LANGUAGES }))).toMatch(/^<select /);         // the sign-in page's menu is the select alone
  });

  it("has no Researcher view at any width; the account menu has it, for a researcher only", () => {
    expect(bar("fr")).not.toContain("/admin");
    for (const locale of LOCALES) {
      const t = catalogueFor(locale).sidebar.account;
      expect(renderIn(locale, items({ researcher: true }))).toContain(`class="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-paper-2 focus-visible:bg-paper-2 focus-visible:outline-none" href="/admin">${t.researcherView}</a>`);
      expect(renderIn(locale, items({ researcher: false }))).not.toContain("/admin");
    }
  });

  it.each([["en", "Dashboard"], ["es", "Panel"], ["fr", "Tableau"], ["zh", "仪表板"]] as const)("in %s, the Dashboard button shows %s below 640 px and keeps its full name as its label", (locale, short) => {
    const t = catalogueFor(locale).header;
    expect(t.dashboardShort).toBe(short);
    expect(bar(locale)).toContain(`aria-label="${t.dashboard}"`);
    expect(bar(locale)).toMatch(new RegExp(`aria-label="${t.dashboard}"[^>]*><span class="sm:hidden">${short}</span><span class="max-sm:hidden">${t.dashboard}</span>`));
  });

  it.each(LOCALES)("in %s, no button of the bar wraps or shrinks", (locale) => {
    const html = bar(locale);
    const pressed = [...startTags(html, "button"), ...startTags(html, "a"), ...startTags(html, "span").filter((tag) => tag.includes("max-sm:px-2.5"))];
    expect(pressed).toHaveLength(4);       // ☰, the language menu, Share, the Dashboard
    for (const tag of pressed) expect(classOf(tag), tag).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]));
  });

  it("gives EpiChat's name's room to the globe below 399 px, and only when the globe shows; the name itself keeps its classes", () => {
    const row = (html: string) => /<header [^>]*><div class="([^"]*)">/.exec(html)![1].split(" ");
    const gives = "max-[399px]:[&amp;_h1]:sr-only";        // as the page writes it
    // the same rule decides the menu and the room, so they cannot disagree
    const cases: [Locale, Locale[]][] = [["en", ["en"]], ["en", ["en", "es"]], ["fr", ["en"]], ["zh", ["zh"]], ["es", ["en", "es", "fr", "zh"]]];
    for (const [locale, languages] of cases) {
      const html = bar(locale, { languages });
      const globe = menuChoices(languages, locale) !== null;
      expect(html.includes("<select"), `${locale} ${languages}`).toBe(globe);
      expect(row(html).includes(gives), `${locale} ${languages}`).toBe(globe);
      // the name below 349 px as on every page; with no globe nothing else hides it
      expect(html).toMatch(/<h1 class="leading-none font-semibold tracking-tight text-\[1\.3rem\] max-\[349px\]:sr-only">EpiChat<\/h1>/);
    }
    expect(bar("en", { languages: ["en"] })).not.toContain("399px");
  });
});

describe("the check for words left in English", () => {
  function Stray({ word }: { word: string }) {
    const t = useTexts();
    return h("div", null, h("button", { type: "button" }, t.share.copy), h("button", { type: "button", "aria-label": "Fold the list away" }, word), h("span", null, "12 · 3"), h("span", { lang: "en" }, "Kept as it is"));
  }

  it("finds a text and a name that never were in the catalogue, and nothing that was translated", () => {
    const english = renderIn("en", h(Stray, { word: "Unfold" }));
    const french = renderIn("fr", h(Stray, { word: "Unfold" }));
    expect(sameAsEnglish("fr", english, french, {})).toEqual(["Fold the list away", "Unfold"]);
    // numbers and punctuation alone, text marked English, the shared names and the test's samples do not count
    expect(sameAsEnglish("fr", english, french, { Unfold: "a sample", "Fold the list away": "a sample" })).toEqual([]);
    expect(sameAsEnglish("fr", renderIn("en", h("p", null, "EpiChat")), renderIn("fr", h("p", null, "EpiChat")), {})).toEqual([]);
    // an entry the language keeps as in English (SAME_AS_ENGLISH) is not a leftover
    expect(sameAsEnglish("fr", renderIn("en", h("p", null, en.chat.composer.label)), renderIn("fr", h("p", null, catalogueFor("fr").chat.composer.label)), {})).toEqual([]);
    expect(sameAsEnglish("es", renderIn("en", h("p", null, en.chat.composer.label)), renderIn("es", h("p", null, "Message")), {})).toEqual(["Message"]);
  });
});
