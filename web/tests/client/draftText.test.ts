import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { dropDraft, keepDraft, takeDraft } from "@/lib/client/draftText";

/** A tab's sessionStorage. */
class TabStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

/** The .ts and .tsx files under a folder, by their paths from web/. */
const sources = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => `${folder}/${name.replaceAll("\\", "/")}`);

/** A private window, or site data blocked: every use of the storage throws. */
const blocked = new Proxy({} as Storage, {
  get() {
    throw new DOMException("The operation is insecure.", "SecurityError");
  },
});

describe("the message being written, across a reload", () => {
  it("comes back to its conversation, word for word, and only once", () => {
    const tab = new TabStorage();
    const text = "Measles in Lagos,\nwith 2 doses — à 95 %, 您好";
    keepDraft("c1", text, tab);
    expect(takeDraft("c1", tab)).toBe(text);
    expect(takeDraft("c1", tab)).toBe("");
  });

  it("is kept for a conversation that has no id yet, and comes back to the new conversation only", () => {
    const tab = new TabStorage();
    keepDraft(null, "A first message", tab);
    expect(takeDraft(null, tab)).toBe("A first message");

    keepDraft(null, "A first message", tab);
    expect(takeDraft("c1", tab)).toBe("");
  });

  it("is never given to another conversation, and does not wait for its own once the page has opened elsewhere", () => {
    const tab = new TabStorage();
    keepDraft("c1", "For the first conversation", tab);
    expect(tab.length).toBe(1);
    expect(takeDraft("c2", tab)).toBe("");
    expect(takeDraft(null, tab)).toBe("");
    expect(takeDraft("c1", tab)).toBe("");
    expect(tab.length).toBe(0);
  });

  it("is one key in the tab's storage, removed on being taken", () => {
    const tab = new TabStorage();
    keepDraft("c1", "One", tab);
    keepDraft("c2", "Two", tab);
    expect(tab.length).toBe(1);
    expect(takeDraft("c1", tab)).toBe("");
    keepDraft("c2", "Two", tab);
    expect(takeDraft("c2", tab)).toBe("Two");
    expect(tab.length).toBe(0);
  });

  it("keeps nothing for an empty box, and an empty box replaces an earlier draft", () => {
    const tab = new TabStorage();
    keepDraft("c1", "  \n ", tab);
    expect(tab.length).toBe(0);
    keepDraft("c1", "Earlier", tab);
    expect(tab.length).toBe(1);
    keepDraft("c1", "", tab);
    expect(takeDraft("c1", tab)).toBe("");
  });

  it("is gone after signing out", () => {
    const tab = new TabStorage();
    keepDraft(null, "Not for the next person", tab);
    expect(tab.length).toBe(1);
    dropDraft(tab);
    expect(tab.length).toBe(0);
    expect(takeDraft(null, tab)).toBe("");
  });

  it("is dropped by every sign-out in the browser, and when the sign-in form opens (a session that ran out)", () => {
    const signingOut = [...sources("components"), ...sources("app")].filter((file) => readFileSync(file, "utf8").includes("auth.signOut("));
    expect(signingOut).toEqual(expect.arrayContaining(["components/AccountMenu.tsx", "components/SignOutButton.tsx", "components/ForbiddenNotice.tsx"]));
    for (const file of [...signingOut, "components/SignInForm.tsx"]) expect(readFileSync(file, "utf8"), file).toContain("dropDraft()");
  });

  it("is lost, and nothing else, when the tab cannot keep anything (a private window)", () => {
    expect(() => keepDraft("c1", "Lost", blocked)).not.toThrow();
    expect(takeDraft("c1", blocked)).toBe("");
    expect(() => dropDraft(blocked)).not.toThrow();
    expect(() => keepDraft("c1", "Lost", null)).not.toThrow();
    expect(takeDraft("c1", null)).toBe("");
  });

  it("gives nothing for what it did not write", () => {
    const tab = new TabStorage();
    for (const stored of ["not json", "null", "[]", '{"conversation":"c1"}', '{"conversation":1,"text":"x"}', '{"text":"x"}']) {
      tab.setItem("epichat.draft", stored);
      expect(takeDraft("c1", tab)).toBe("");
      expect(tab.length).toBe(0);
    }
  });
});
