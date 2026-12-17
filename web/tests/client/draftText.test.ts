import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { dropDraft, keepDraft, restoreDraft, restoredText, takeDraft, type DraftPlace } from "@/lib/client/draftText";
import { reloadLeaving } from "@/lib/client/staleTab";
import { TabStorage, blockedStorage } from "../helpers/storage";

/** The .ts and .tsx files under a folder, by their paths from web/. */
const sources = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => `${folder}/${name.replaceAll("\\", "/")}`);

// Two accounts' opaque ids, as the server pages pass participant.user.id.
const ANN = "5f0c6a1e-9a43-4c1b-8f0e-2b7d3c4a1e01";
const BEN = "a7d2e9b4-1c58-4f3a-9e6d-0c8b5a2f7d02";
const at = (conversation: string | null, account = ANN): DraftPlace => ({ conversation, account });

describe("the message being written, across a reload", () => {
  it("comes back to its conversation, word for word, and only once", () => {
    const tab = new TabStorage();
    const text = "Measles in Lagos,\nwith 2 doses — à 95 %, 您好";
    keepDraft(at("c1"), text, tab);
    expect(takeDraft(at("c1"), tab)).toBe(text);
    expect(takeDraft(at("c1"), tab)).toBe("");
  });

  it("is kept for a conversation that has no id yet, and comes back to the new conversation only", () => {
    const tab = new TabStorage();
    keepDraft(at(null), "A first message", tab);
    expect(takeDraft(at(null), tab)).toBe("A first message");

    keepDraft(at(null), "A first message", tab);
    expect(takeDraft(at("c1"), tab)).toBe("");
  });

  it("is never given to another conversation, and does not wait for its own once the page has opened elsewhere", () => {
    const tab = new TabStorage();
    keepDraft(at("c1"), "For the first conversation", tab);
    expect(tab.length).toBe(1);
    expect(takeDraft(at("c2"), tab)).toBe("");
    expect(takeDraft(at(null), tab)).toBe("");
    expect(takeDraft(at("c1"), tab)).toBe("");
    expect(tab.length).toBe(0);
  });

  it("is never given to another account: one signed in meanwhile in another tab, then a reload of this one", () => {
    const tab = new TabStorage();
    keepDraft(at(null, ANN), "Ann's question", tab);
    expect(takeDraft(at(null, BEN), tab)).toBe("");
    expect(tab.length).toBe(0);
    keepDraft(at("c1", ANN), "Ann's question", tab);
    expect(takeDraft(at("c1", BEN), tab)).toBe("");
    expect(takeDraft(at("c1", ANN), tab)).toBe("");
  });

  it("keeps the account's opaque id with the text, and nothing else of the account", () => {
    const tab = new TabStorage();
    keepDraft(at("c1"), "Text", tab);
    expect(JSON.parse(tab.getItem("epichat.draft")!)).toEqual({ conversation: "c1", text: "Text", account: ANN });
  });

  it("is one key in the tab's storage, removed on being taken", () => {
    const tab = new TabStorage();
    keepDraft(at("c1"), "One", tab);
    keepDraft(at("c2"), "Two", tab);
    expect(tab.length).toBe(1);
    expect(takeDraft(at("c1"), tab)).toBe("");
    keepDraft(at("c2"), "Two", tab);
    expect(takeDraft(at("c2"), tab)).toBe("Two");
    expect(tab.length).toBe(0);
  });

  it("keeps nothing for an empty box, and an empty box replaces an earlier draft", () => {
    const tab = new TabStorage();
    keepDraft(at("c1"), "  \n ", tab);
    expect(tab.length).toBe(0);
    keepDraft(at("c1"), "Earlier", tab);
    expect(tab.length).toBe(1);
    keepDraft(at("c1"), "", tab);
    expect(takeDraft(at("c1"), tab)).toBe("");
  });

  it("is gone after signing out", () => {
    const tab = new TabStorage();
    keepDraft(at(null), "Not for the next person", tab);
    expect(tab.length).toBe(1);
    dropDraft(tab);
    expect(tab.length).toBe(0);
    expect(takeDraft(at(null), tab)).toBe("");
  });

  it("is dropped by every sign-out in the browser, and when the sign-in form opens (a session that ran out)", () => {
    const signingOut = [...sources("components"), ...sources("app")].filter((file) => readFileSync(file, "utf8").includes("auth.signOut("));
    expect(signingOut).toEqual(expect.arrayContaining(["components/AccountMenu.tsx", "components/SignOutButton.tsx", "components/ForbiddenNotice.tsx"]));
    for (const file of [...signingOut, "components/SignInForm.tsx"]) expect(readFileSync(file, "utf8"), file).toContain("dropDraft()");
  });

  it("is lost, and nothing else, when the tab cannot keep anything (a private window)", () => {
    expect(() => keepDraft(at("c1"), "Lost", blockedStorage)).not.toThrow();
    expect(takeDraft(at("c1"), blockedStorage)).toBe("");
    expect(() => dropDraft(blockedStorage)).not.toThrow();
    expect(() => keepDraft(at("c1"), "Lost", null)).not.toThrow();
    expect(takeDraft(at("c1"), null)).toBe("");
    const state = reactState();
    expect(() => restoreDraft(at("c1"), { value: "Typed" }, state.set, blockedStorage)).not.toThrow();
    expect(state.render()).toBe("Typed");
  });

  it("gives nothing for what it did not write, or wrote before it kept the account", () => {
    const tab = new TabStorage();
    const stored = [
      "not json", "null", "[]", "\"text\"", `{"conversation":"c1","account":"${ANN}"}`, `{"conversation":1,"text":"x","account":"${ANN}"}`, `{"text":"x","account":"${ANN}"}`,
      `{"conversation":"c1","text":"x","account":1}`, '{"conversation":"c1","text":"x"}',
    ];
    for (const value of stored) {
      tab.setItem("epichat.draft", value);
      expect(takeDraft(at("c1"), tab), value).toBe("");
      expect(tab.length).toBe(0);
    }
  });
});

describe("what the box holds once the page has come to life", () => {
  it("is what was typed while it loaded, when nothing was kept", () => {
    expect(restoredText("", "")).toBe("");
    expect(restoredText("", "M")).toBe("M");
    expect(restoredText("", "Measles\nin Lagos")).toBe("Measles\nin Lagos");
  });

  it("is the kept text when nothing was typed", () => {
    expect(restoredText("Kept", "")).toBe("Kept");
    expect(restoredText("Kept", " \n")).toBe("Kept");
  });

  it("is the kept text, then what was typed while the page loaded, on a new line", () => {
    expect(restoredText("Measles in Lagos", "M")).toBe("Measles in Lagos\nM");
    expect(restoredText("Line one\nline two", "à 95 %, 您好")).toBe("Line one\nline two\nà 95 %, 您好");
  });

  it("gives the kept text once when the box already holds it (a browser putting the form back), with anything typed after it", () => {
    expect(restoredText("Measles in Lagos", "Measles in Lagos")).toBe("Measles in Lagos");
    expect(restoredText("Measles in Lagos", "Measles in Lagos, 2 doses")).toBe("Measles in Lagos, 2 doses");
  });

  it("is not cut to the message's longest: the box shows it all, and Send says it is too long, as for any text in the box", () => {
    const kept = "a".repeat(6000);
    expect(restoredText(kept, "b")).toHaveLength(6002);
    const chat = readFileSync("components/Chat.tsx", "utf8");
    expect(chat).toContain("if (userText.length > maxMessageChars) {");
    expect(chat).toContain("setError(ownProblem(t.composer.tooLong(maxMessageChars)));");
  });
});

/** A component's useState as an effect sees it: what is set waits for the next render, and applies in order. */
function reactState(initial = "") {
  let value = initial;
  const queue: ((current: string) => string)[] = [];
  return {
    set: (update: (current: string) => string) => void queue.push(update),
    /** The state at the next render; `typed` first, as a keystroke handled before the effect would have set it. */
    render: (typed?: string) => {
      if (typed !== undefined) value = typed;
      for (const update of queue.splice(0)) value = update(value);
      return value;
    },
  };
}

/**
 * The page the language was changed on: the chat's side of the reload (components/Chat.tsx), its message box, and the language
 * menu's choice, after which the page goes.
 */
function pageBefore(place: DraftPlace, tab: Storage) {
  const win = new EventTarget();
  const box = { value: "" };
  const leaving = reloadLeaving(win, { keep: () => keepDraft(place, box.value, tab), drop: () => dropDraft(tab), stay: () => {} });
  return {
    box,
    /** The menu starts the reload; the person may still type until the page goes. */
    choose: () => leaving.start(),
    gone: () => {
      win.dispatchEvent(new Event("pagehide"));
      leaving.stop();
    },
  };
}

/** The page the reload brings: its box as the server sent it, with whatever was typed before it came to life, and its state. */
function pageAfter(place: DraftPlace, tab: Storage, typed = "") {
  const box = { value: typed };
  const state = reactState();
  return { box, state, open: () => restoreDraft(place, box, state.set, tab) };
}

describe("a change of language, page by page", () => {
  it("brings the message back into the box of the page that comes", () => {
    const tab = new TabStorage();
    const before = pageBefore(at("c1"), tab);
    before.box.value = "Measles in Lagos";
    before.choose();
    before.gone();
    const after = pageAfter(at("c1"), tab);
    after.open();
    expect(after.state.render()).toBe("Measles in Lagos");
    expect(tab.length).toBe(0);
  });

  it("keeps what was typed after the choice, until the page went", () => {
    const tab = new TabStorage();
    const before = pageBefore(at(null), tab);
    before.box.value = "Measles";
    before.choose();
    before.box.value = "Measles in Lagos";
    before.gone();
    const after = pageAfter(at(null), tab);
    after.open();
    expect(after.state.render()).toBe("Measles in Lagos");
  });

  it("loses neither the message nor a key pressed before the page came to life", () => {
    const tab = new TabStorage();
    const before = pageBefore(at("c1"), tab);
    before.box.value = "Measles in Lagos";
    before.choose();
    before.gone();
    const after = pageAfter(at("c1"), tab, "W");
    after.open();
    expect(after.state.render()).toBe("Measles in Lagos\nW");
  });

  it("keeps what was typed before the page came to life when nothing was kept", () => {
    const tab = new TabStorage();
    const after = pageAfter(at("c1"), tab, "Typed early");
    after.open();
    expect(after.state.render()).toBe("Typed early");
  });

  it("gives the message once when the browser put it back in the box", () => {
    const tab = new TabStorage();
    const before = pageBefore(at("c1"), tab);
    before.box.value = "Measles in Lagos";
    before.choose();
    before.gone();
    const after = pageAfter(at("c1"), tab, "Measles in Lagos");
    after.open();
    expect(after.state.render()).toBe("Measles in Lagos");
  });

  it("keeps a key handled after the page came to life but before the message came back", () => {
    const tab = new TabStorage();
    const before = pageBefore(at("c1"), tab);
    before.box.value = "Measles in Lagos";
    before.choose();
    before.gone();
    const after = pageAfter(at("c1"), tab, "Wx");
    after.open();
    expect(after.state.render("Wx")).toBe("Measles in Lagos\nWx");
  });

  it("is not undone when React runs the mount effect a second time (StrictMode, in development)", () => {
    for (const typed of ["", "W"]) {
      const tab = new TabStorage();
      const before = pageBefore(at("c1"), tab);
      before.box.value = "Measles in Lagos";
      before.choose();
      before.gone();
      const after = pageAfter(at("c1"), tab, typed);
      after.open();
      after.open();
      expect(after.state.render(), typed).toBe(typed ? "Measles in Lagos\nW" : "Measles in Lagos");
    }
  });

  it("is not given to another account that signed in meanwhile, and is gone", () => {
    const tab = new TabStorage();
    const before = pageBefore(at(null, ANN), tab);
    before.box.value = "Ann's question";
    before.choose();
    before.gone();
    const after = pageAfter(at(null, BEN), tab);
    after.open();
    expect(after.state.render()).toBe("");
    expect(tab.length).toBe(0);
  });

  it("is not given to another conversation, and does not wait for its own", () => {
    const tab = new TabStorage();
    const before = pageBefore(at("c1"), tab);
    before.box.value = "For the first conversation";
    before.choose();
    before.gone();
    const elsewhere = pageAfter(at("c2"), tab, "W");
    elsewhere.open();
    expect(elsewhere.state.render()).toBe("W");
    const later = pageAfter(at("c1"), tab);
    later.open();
    expect(later.state.render()).toBe("");
  });

  it("keeps nothing when the page goes without a reload started", () => {
    const tab = new TabStorage();
    const before = pageBefore(at("c1"), tab);
    before.box.value = "Not kept";
    before.gone();
    expect(tab.length).toBe(0);
  });

  it("is the chat's, as these pages are: kept when the page goes, brought back after mounting, for the account every page names", () => {
    const chat = readFileSync("components/Chat.tsx", "utf8");
    expect(chat).toContain("const keepAtExit = useEffectEvent(() => keepDraft({ conversation: conversationId, account: accountId }, inputBox.current?.value ?? input));");
    expect(chat).toContain("keep: () => keepAtExit(),");
    expect(chat).toContain("restoreDraft({ conversation: openedWith, account: accountId }, inputBox.current, setInput);");
    const rendering = sources("app").filter((file) => /<Chat\s/.test(readFileSync(file, "utf8")));
    expect(rendering.sort()).toEqual(["app/chat/[id]/page.tsx", "app/chat/page.tsx"]);
    for (const page of rendering) expect(readFileSync(page, "utf8"), page).toContain("accountId={participant.user.id}");
    // the tutorial's workspace keeps no message: its box is off, and it neither renders the chat nor reads a kept text
    expect(readFileSync("components/tutorial/TutorialWorkspace.tsx", "utf8")).not.toMatch(/draftText|<Chat\s/);
  });
});
