import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
