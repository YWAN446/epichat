import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ locale: "en" as "en" | "es" | "fr" | "zh", env: {} as Record<string, string>, row: null as unknown }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace() {}, refresh() {} }),
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));
vi.mock("@/lib/db/shares", () => ({ supabaseShareStore: () => ({ byToken: async () => page.row, view: async () => null }) }));
vi.mock("@/lib/stepEvents", () => ({ supabaseStepEventSink: () => ({ log: async () => {} }) }));
vi.mock("@/lib/config", async (original) => {
  const real = (await original()) as typeof import("@/lib/config");
  return { ...real, loadSettings: () => real.loadSettings(page.env) };
});

const { default: SharePage } = await import("@/app/s/[token]/page");
const { default: SharedUnavailable } = await import("@/app/s/[token]/not-found");
const { SharedConversation } = await import("@/components/SharedConversation");
const { Turn } = await import("@/components/Turn");
const { catalogueFor } = await import("@/lib/i18n/catalogue");
const { en } = await import("@/lib/i18n/catalogue/en");
const { longDate } = await import("@/lib/i18n/dates");
const { loadRecording } = await import("@/lib/tutorial/recording");
const { englishOf, englishShown, renderIn, showsText, withoutKeptText } = await import("../helpers/i18n");
type Locale = "en" | "es" | "fr" | "zh";

const read = (file: string) => readFileSync(file, "utf8");
const OTHERS = ["es", "fr", "zh"] as const;
const TAKEN = "2026-10-09T12:00:00.000Z";
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";
const recording = loadRecording()!;
const SNAPSHOT = { version: 1 as const, title: recording.title, takenAt: TAKEN, turns: recording.turns, report: recording.report };
const shared = (over: Partial<Parameters<typeof SharedConversation>[0]> = {}) => h(SharedConversation, { snapshot: SNAPSHOT, token: TOKEN, takenAt: TAKEN, languages: [], ...over });
const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("'", "&#x27;").replaceAll('"', "&quot;");

describe("a shared conversation in the reader's language", () => {
  it.each(OTHERS)("in %s, its frame, its sections' titles and its date are translated", (locale: Locale) => {
    const t = catalogueFor(locale);
    const english = englishOf(locale, { share: { page: en.share.page }, dashboard: { sections: en.dashboard.sections }, header: { dashboard: en.header.dashboard } });
    for (const node of [shared(), shared({ snapshot: { ...SNAPSHOT, report: null } })]) {
      const html = renderIn(locale, node);
      expect(englishShown(withoutKeptText(html), english)).toEqual([]);
      expect(html).toContain(escaped(t.share.page.takenOn(longDate(locale, new Date(TAKEN)))));
      expect(html).toContain(`<aside aria-label="${escaped(t.header.dashboard)}"`);
      for (const section of Object.values(t.dashboard.sections)) expect(showsText(html, section), section).toBe(true);
    }
    expect(renderIn(locale, shared())).toContain(`>${escaped(t.share.page.viewReport)}</a>`);
    expect(renderIn(locale, shared({ snapshot: { ...SNAPSHOT, report: null } }))).toContain(`>${escaped(t.share.page.noReport)}</p>`);
  });

  it("in English reads as it did, its date as the pages write it", () => {
    const html = renderIn("en", shared());
    expect(html).toContain("A frozen copy of an EpiChat conversation, shared by one of its users on 9 October 2026");
    expect(html).toContain('<aside aria-label="Dashboard"');
    expect(html).not.toMatch(/\slang="/);
  });

  it.each(OTHERS)("in %s, marks the words of the person and the assistant as theirs, and the report's title and generated line as English, the language it was written in", (locale: Locale) => {
    const html = renderIn(locale, shared());
    expect(html).toContain(`<h1 lang="" class="mb-4 text-xl font-semibold">${escaped(recording.title)}</h1>`);
    expect(html).toContain(`<p lang="en" class="font-medium">${escaped(recording.report!.title)}</p>`);
    expect(html).toContain(`<p lang="en" class="text-xs text-ink-faint">${escaped(recording.report!.subtitle)}</p>`);
    const user = recording.turns.find((turn) => turn.userText)!;
    expect(html).toContain(`<p lang="" class="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent-wash px-4 py-2.5 whitespace-pre-wrap">${escaped(user.userText)}</p>`);
    expect(html).toContain('<div lang="" class="prose-epichat break-words">');
    expect(html).not.toContain('<div class="prose-epichat break-words">');
  });

  it("marks the assistant's words in the chat as well, and a stored notice as English", () => {
    const turn = { id: "t-1", userText: "Model measles in Nairobi", blocks: [{ kind: "text" as const, text: "Here is the **plan**." }, { kind: "notice" as const, message: "The reply was cut short." }], notice: null };
    const fr = renderIn("fr", h(Turn, { turn, status: null }));
    expect(fr).toContain('<div lang="" class="prose-epichat break-words">');
    expect(fr).toContain('<p role="status" lang="en" class="my-2 rounded-r-lg');
    const english = renderIn("en", h(Turn, { turn, status: null }));
    expect(english).toContain('<div class="prose-epichat break-words">');
    expect(english).toContain('<p role="status" class="my-2 rounded-r-lg');
  });

  it.each(["en", ...OTHERS] as const)("in %s, words a snapshot's notice, an old snapshot's too, as the length limit's in the reader's language, unmarked", (locale: Locale) => {
    // as a snapshot taken before the notices had languages holds it: the English sentence; a turn without a notice has none
    const old = {
      version: 1 as const, title: "Measles in Nairobi", takenAt: TAKEN, report: null,
      turns: [
        { id: "t-1", userText: "Model measles in Nairobi", blocks: [{ kind: "text" as const, text: "Here is a long answer." }], notice: "This reply reached the length limit and was cut off. Ask me to continue." },
        { id: "t-2", userText: "And again", blocks: [{ kind: "text" as const, text: "Done." }], notice: null },
      ],
    };
    const notices = renderIn(locale, shared({ snapshot: old })).match(/<p role="status"[^>]*class="my-2 rounded-r-lg[^"]*"[^>]*>[^<]*<\/p>/g);
    expect(notices).toEqual([`<p role="status" class="my-2 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2 text-sm text-warn-ink">${escaped(catalogueFor(locale).problems.cutOff)}</p>`]);
  });

  it("offers the public languages only, as the sign-in page does: the reader has no account", async () => {
    page.row = { id: "s-1", token: TOKEN, conversation_id: "c-1", user_id: "u-1", title: recording.title, snapshot: SNAPSHOT, turn_count: 5, taken_at: TAKEN, revoked_at: null, view_count: 0 };
    const sharePage = async (locale: Locale, env: Record<string, string>) => {
      page.locale = locale;
      page.env = env;
      return renderIn(locale, await SharePage({ params: Promise.resolve({ token: TOKEN }) }));
    };
    const menu = 'aria-label="Language"';
    expect(await sharePage("en", {})).not.toContain(menu);
    expect(await sharePage("en", { RESEARCHER_EMAILS: "student@example.org" })).not.toContain(menu);
    const open = await sharePage("fr", { OFFERED_LANGUAGES: "en,fr" });
    const select = open.slice(open.indexOf(`<select aria-label="${catalogueFor("fr").languageMenu.label}"`), open.indexOf("</select>", open.indexOf(`<select aria-label="${catalogueFor("fr").languageMenu.label}"`)));
    expect(select.match(/<option /g)).toHaveLength(2);
    expect(select).toContain('<option value="fr" lang="fr" selected="">Français</option>');
    expect(open).toContain(escaped(catalogueFor("fr").share.page.takenOn(longDate("fr", new Date(TAKEN)))));
  });

  it.each(["en", ...OTHERS] as const)("in %s, says a link that no longer works is no longer available", async (locale: Locale) => {
    page.locale = locale;
    const html = renderIn(locale, await SharedUnavailable());
    expect(html).toContain(`<p class="text-ink-soft">${escaped(catalogueFor(locale).share.page.unavailable)}</p>`);
  });
});

describe("the public share page", () => {
  it("reads by token, counts the open without letting a failure break the render, and is never indexed or cached", () => {
    const page = read("app/s/[token]/page.tsx");
    for (const piece of ["isToken(", "byToken(", "notFound()", "view(", '"share_opened"', "try {", 'dynamic = "force-dynamic"', "robots: { index: false, follow: false }", "<SharedConversation"]) {
      expect(page).toContain(piece);
    }
    expect(en.share.page.unavailable).toBe("This shared conversation is no longer available.");
    const config = read("next.config.ts");
    for (const piece of ["X-Robots-Tag", "noindex, nofollow", "no-store", '"/s/:path*"']) expect(config).toContain(piece);
  });

  it("shows the turns and the panel with nothing to type, press, or sign in to", () => {
    const shared = read("components/SharedConversation.tsx");
    for (const piece of ["<Turn", "<ScenarioSection", "references={false}", "<RunsSection", "<DataSection", "<ParametersSection", "<ActivitySection", "deriveArtifacts("]) {
      expect(shared).toContain(piece);
    }
    expect([en.share.page.viewReport, en.share.page.noReport, en.share.page.takenOn("9 October 2026"), en.share.page.footer]).toEqual([
      "View report", "No report was written.", "A frozen copy of an EpiChat conversation, shared by one of its users on 9 October 2026", "EpiChat is a research prototype from Emory University.",
    ]);
    const order = ["sections.scenario", "sections.data", "sections.parameters", "sections.runs", "sections.report", "sections.activity"].map((title) => shared.indexOf(title));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const piece of ["<Composer", "<Suggestions", "<StageStrip", "<RecapBar", "FeedbackControl", "sign-in", "<DetailsPanel"]) expect(shared).not.toContain(piece);
    expect(read("components/panel/LiteratureTable.tsx")).toContain("references = true");
  });
});

describe("the Share dialog", () => {
  it("creates, updates, copies, and stops sharing from a native dialog, with the spec's sentence", () => {
    const dialog = read("components/ShareDialog.tsx");
    for (const piece of ["<dialog", "showModal()", "{t.create}", "{t.update}", "{t.stop}", "t.copy", "t.copied", "navigator.clipboard", "describeShare(", "requestShare(", "revokeShare(", "{t.explanation}"]) {
      expect(dialog).toContain(piece);
    }
    const t = en.share;
    expect([t.create, t.update, t.stop, t.copy, t.copied]).toEqual(["Create link", "Update snapshot", "Stop sharing", "Copy", "Copied"]);
    expect(t.explanation).toBe("Anyone with the link can read this conversation as it is now. Your email is not shown.");
    const header = read("components/ChatHeader.tsx");
    expect(header).toContain("onShare");
    expect(en.header.share).toBe("Share");
    expect(header).toContain(">{t.share}<");
    const chat = read("components/Chat.tsx");
    for (const piece of ["<ShareDialog", "initialShare", "<ChatHeader"]) expect(chat).toContain(piece);
    const reset = /function resetConversation\(\) \{[\s\S]*?\n  \}/.exec(chat)?.[0] ?? "";
    expect(reset).toContain("setShare(null)");
    const page = read("app/chat/[id]/page.tsx");
    expect(page).toContain("active(");
    expect(page).toContain("initialShare=");
  });
});

describe("review fixes (share)", () => {
  it("tells everyone, in the privacy notice, that a link shows a copy to anyone who has it", () => {
    // Since the study became optional the consent form is only about the study; what holds for everyone is in the notice.
    const notice = read("../docs/privacy.html").replace(/\s+/g, " ");
    expect(notice).toContain("A link you create to share a conversation shows a copy of it, without your email address, to anyone who has the link. We count how often it is opened.");
  });

  it("sends a participant whose consent lapsed to the consent page instead of a dead end", () => {
    const chat = read("components/Chat.tsx");
    expect(chat).toContain('"consent_required"');
    expect(chat).toContain('router.replace("/consent")');
  });
});
