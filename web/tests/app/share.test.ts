import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";

const read = (file: string) => readFileSync(file, "utf8");

describe("the public share page", () => {
  it("reads by token, counts the open without letting a failure break the render, and is never indexed or cached", () => {
    const page = read("app/s/[token]/page.tsx");
    for (const piece of ["isToken(", "byToken(", "notFound()", "view(", '"share_opened"', "try {", 'dynamic = "force-dynamic"', "robots: { index: false, follow: false }", "<SharedConversation"]) {
      expect(page).toContain(piece);
    }
    expect(read("app/s/[token]/not-found.tsx")).toContain("This shared conversation is no longer available.");
    const config = read("next.config.ts");
    for (const piece of ["X-Robots-Tag", "noindex, nofollow", "no-store", '"/s/:path*"']) expect(config).toContain(piece);
  });

  it("shows the turns and the panel with nothing to type, press, or sign in to", () => {
    const shared = read("components/SharedConversation.tsx");
    for (const piece of [
      "<Turn", "<ScenarioSection", "references={false}", "<RunsSection", "<DataSection", "<ParametersSection", "<ActivitySection", "deriveArtifacts(",
      "View report", "No report was written.", "A frozen copy of an EpiChat conversation, shared by one of its users on", "EpiChat is a research prototype from Emory University.",
    ]) {
      expect(shared).toContain(piece);
    }
    const order = ['title="Scenario"', 'title="Data"', 'title="Parameters"', 'title="Runs"', 'title="Report"', 'title="Activity"'].map((title) => shared.indexOf(title));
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
