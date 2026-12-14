import { describe, expect, it } from "vitest";
import { loadConsent, parseConsent, withContact } from "@/lib/consent";

describe("parseConsent", () => {
  it("reads the version from the front matter and returns the body", () => {
    const parsed = parseConsent("---\nversion: 2026-10-07\n---\n\n# Title\n\nBody.\n");
    expect(parsed).toEqual({ version: "2026-10-07", markdown: "# Title\n\nBody." });
  });

  it("refuses a file without a version, so a bad edit cannot silently re-enroll nobody", () => {
    expect(() => parseConsent("# Title\n\nBody.")).toThrow(/version/);
    expect(() => parseConsent("---\nversion:\n---\nBody")).toThrow(/version/);
  });
});

describe("withContact", () => {
  it("substitutes the contact address, or a plain phrase when there is none", () => {
    expect(withContact("write to {{contact_email}}.", "pi@emory.edu")).toBe("write to pi@emory.edu.");
    expect(withContact("write to {{contact_email}}.", "")).toBe("write to the research team.");
  });
});

describe("the consent file", () => {
  it("has a dated version, says the study is optional, and names what joining adds", async () => {
    const consent = await loadConsent();
    expect(consent.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const text = consent.markdown.replace(/\s+/g, " ");
    for (const phrase of [
      "**Taking part is optional.**", "whether or not you join the study", "18 or older", "conversations", "summarized reasoning", "feedback", "browser", "Anthropic",
      "quote from your conversations", "Contact you by email", "it does not go back to your earlier conversations", "they are never quoted", "you can change your mind at any time from the account menu",
      "What was collected while you took part is kept for the study", "{{contact_email}}",
    ]) {
      expect(text).toContain(phrase);
    }
    // No draft marks, and nothing left of the text from when the study was required.
    for (const gone of ["cannot use EpiChat", "[OPEN", "[TO DECIDE", "[CHECK WHEN BUILT", "DRAFT"]) expect(text).not.toContain(gone);
  });
});
