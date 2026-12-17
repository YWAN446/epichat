import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ locale: "en" as "en" | "es" | "fr" | "zh", participant: null as unknown }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {} }),
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
}));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));
vi.mock("@/lib/participant.server", () => ({ loadParticipant: async () => page.participant, redirectFor: () => null }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));
vi.mock("@/lib/tutorial/seen", () => ({ tutorialStartedBefore: async () => false }));
vi.mock("@/lib/profiles", () => ({ supabaseProfileStore: () => ({ markTutorialSeen: async () => {} }) }));

const { default: TutorialPage } = await import("@/app/tutorial/page");
const { loadSettings } = await import("@/lib/config");
const { catalogueFor } = await import("@/lib/i18n/catalogue");
const { EMPTY_PROFILE } = await import("@/lib/profile/schema");
const { renderIn } = await import("../helpers/i18n");
type Locale = "en" | "es" | "fr" | "zh";

describe("protected pages", () => {
  for (const page of ["app/chat/page.tsx", "app/chat/[id]/page.tsx", "app/admin/page.tsx", "app/consent/page.tsx", "app/profile/page.tsx"]) {
    it(`${page} decides from loadParticipant and is never static`, () => {
      const source = readFileSync(page, "utf8");
      expect(source).toContain("loadParticipant()");
      expect(source).toContain('export const dynamic = "force-dynamic"');
    });
  }

  it("the chat and admin pages redirect anyone who is not an enrolled participant", () => {
    for (const page of ["app/chat/page.tsx", "app/chat/[id]/page.tsx", "app/admin/page.tsx"]) {
      expect(readFileSync(page, "utf8")).toContain("redirectFor(participant.status)");
    }
  });

  it("the admin page is for researchers only", () => {
    const source = readFileSync("app/admin/page.tsx", "utf8");
    expect(source).toContain("isResearcher(");
    expect(source).toContain("notFound()");
  });

  it("the admin page shows the weekly suggested-reply table behind the researcher check (round-1 UI cleanup)", () => {
    const source = readFileSync("app/admin/page.tsx", "utf8");
    for (const piece of ["<SuggestionUseTable", "weeklySuggestionUse(", "researcherUserIds(", "loadUseEvents(", "Researcher accounts are left out."]) expect(source).toContain(piece);
    expect(source.indexOf("notFound()")).toBeLessThan(source.indexOf("loadUseEvents("));
    expect(source).not.toContain("sub-project 4");
    expect(readFileSync("components/admin/SuggestionUseTable.tsx", "utf8")).not.toMatch(/user_text|userText|email/);
  });

  it("the admin page shows the cost of the model calls behind the researcher check, and stands when the cost cannot be read", () => {
    const source = readFileSync("app/admin/page.tsx", "utf8");
    for (const piece of ["<CostTable", "summarizeCost(", "loadUsageDays(admin, previousMonthStart(monthStart))", "loadTurnCosts(admin, monthStart)", "easternMonthStart(now)", "budgetUsd: participant.settings.monthlyBudgetUsd", "researcherIds: researchers"]) expect(source).toContain(piece);
    expect(source.indexOf("notFound()")).toBeLessThan(source.indexOf("loadUsageDays("));
    expect(source).toMatch(/Promise\.all\(\[loadUsageDays\([^\]]+\]\)\.catch\(/);            // a failed read leaves the other sections up
    expect(source).toContain("The cost could not be read just now.");
    for (const file of ["components/admin/CostTable.tsx", "lib/admin/cost.ts"]) expect(readFileSync(file, "utf8")).not.toMatch(/user_text|userText|email|\btitle\b/);
  });

  it("the admin page shows the tutorial's counts behind the researcher check", () => {
    const source = readFileSync("app/admin/page.tsx", "utf8");
    for (const piece of ["<TutorialTable", "summarizeTutorial(", "loadTutorialEvents(", "People on their first run-through. Researcher accounts are left out.", '.eq("study_choice", "joined")', "of which in the usability study"]) expect(source).toContain(piece);
    expect(source.indexOf("notFound()")).toBeLessThan(source.indexOf("loadTutorialEvents("));
  });

  it("the tutorial page is for enrolled participants and falls back to the chat without a recording", () => {
    const source = readFileSync("app/tutorial/page.tsx", "utf8");
    for (const piece of ["loadParticipant()", "redirectFor(", "loadRecording()", 'redirect("/chat?from=tutorial")', "tutorialSeenAt", "<TutorialWorkspace", "searchParams", "TUTORIAL_ENTRIES"]) expect(source).toContain(piece);
    expect(source.indexOf("redirectFor(")).toBeLessThan(source.indexOf("loadRecording()"));
    const route = readFileSync("app/tutorial/report/route.ts", "utf8");
    for (const piece of ["requireParticipant()", "renderHtml(", "renderMarkdown(", "loadRecording()"]) expect(route).toContain(piece);
  });

  it("the tutorial stays English inside, with no language menu, and says so above it in the page's language", async () => {
    const tutorial = async (locale: Locale, env: Record<string, string> = {}) => {
      page.locale = locale;
      page.participant = { status: "ok", user: { id: "u-1", email: "student@example.org" }, settings: loadSettings({ CONTACT_EMAIL: "team@example.org", ...env }), consent: null, profile: { fields: EMPTY_PROFILE, tutorialSeenAt: "2026-10-01T12:00:00.000Z" } };
      return renderIn(locale, await TutorialPage({ searchParams: Promise.resolve({ entry: "first_visit" }) })).replace(/_R_[0-9a-zA-Z]+_/g, "_R_id_");
    };
    // a researcher, offered every language: the tutorial still has no menu
    const english = await tutorial("en", { RESEARCHER_EMAILS: "student@example.org" });
    expect(english).not.toMatch(/\slang="/);
    expect(english).not.toContain('aria-label="Language"');
    expect(english).not.toContain(catalogueFor("en").firstSteps.tutorialInEnglish);
    for (const locale of ["es", "fr", "zh"] as const) {
      const html = await tutorial(locale, { RESEARCHER_EMAILS: "student@example.org" });
      const line = `<p lang="${locale === "zh" ? "zh-Hans" : locale}" class="border-b border-line bg-paper-2 px-4 py-1.5 text-center text-xs text-ink-soft">${catalogueFor(locale).firstSteps.tutorialInEnglish.replaceAll("'", "&#x27;")}</p>`;
      expect(html).toContain(line);
      // the workspace is the English one, whole, inside one element marked English that only a page in another
      // language has: the same markup once the line is taken away and that element unwrapped (React puts the
      // pictures' preload links first, outside it)
      const unwrapped = html.replace(line, "").replace('<div lang="en" class="contents">', "");
      expect(unwrapped.endsWith("</div>")).toBe(true);
      expect(unwrapped.slice(0, -"</div>".length)).toBe(english);
    }
  });

  it("the home page sends a signed-in user to the chat and everyone else to sign in", () => {
    const source = readFileSync("app/page.tsx", "utf8");
    expect(source).toContain('redirect(user ? "/chat" : "/sign-in")');
  });

  it("the resumed-conversation page checks ownership and answers 404 otherwise", () => {
    const source = readFileSync("app/chat/[id]/page.tsx", "utf8");
    expect(source).toContain("supabaseConversationStore(admin).get(id, participant.user.id)");
    expect(source).toContain("notFound()");
    expect(source).toContain("listForReplay(id)");
    // stored runs get their numbers in the conversation; the page opens without them when that read fails
    expect(source).toContain("supabaseRunStore(admin).numbers?.(id).catch((error: unknown) => {");
    expect(source).toContain("return new Map<string, number>();");
    expect(source).toContain("const replay = numberRuns(stored, numbers);");
    expect(source).toContain("z.uuid().safeParse(id)");
  });

  it("both chat pages open a session and render the chat", () => {
    for (const page of ["app/chat/page.tsx", "app/chat/[id]/page.tsx"]) {
      const source = readFileSync(page, "utf8");
      expect(source).toContain("<SessionProvider>");
      expect(source).toContain("<Chat");
    }
    expect(readFileSync("app/chat/page.tsx", "utf8")).toContain("initial={null}");
    expect(existsSync("components/ChatShell.tsx")).toBe(false);
  });

  it("the chat component streams from the chat route, and reports suggestion use", () => {
    const source = readFileSync("components/Chat.tsx", "utf8");
    expect(source).toContain('fetch("/api/chat"');
    expect(source).toContain("readEvents<ChatStreamEvent>");
    expect(source).toContain("applyEvent(");
    expect(source).toContain('kind: "suggestion_used"');
    expect(source).toContain('kind: "conversation_resumed"');
    expect(source).toContain("useSessionId()");
    expect(source).toContain("<Suggestions");
    expect(readFileSync("components/ConversationList.tsx", "utf8")).toContain('method: "DELETE"');
  });

  it("New resets the chat's own state, since the first turn swaps the address without remounting the page", () => {
    const chat = readFileSync("components/Chat.tsx", "utf8");
    expect(chat).toContain("function startNew");
    expect(chat).toContain("onNew={startNew}");
    expect(readFileSync("components/ConversationList.tsx", "utf8")).toContain("onClick={onNew}");
    expect(readFileSync("components/ChatHeader.tsx", "utf8")).not.toContain("onNew");
  });
});
