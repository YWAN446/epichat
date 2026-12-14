import { describe, expect, it } from "vitest";
import { anyEmailAllowed, isAllowedEmail, normalizeEmail } from "@/lib/auth";
import { loadSettings } from "@/lib/config";

describe("isAllowedEmail", () => {
  const domains = ["emory.edu", "example.org"];

  it("accepts an allowed domain whatever the case or surrounding spaces", () => {
    expect(isAllowedEmail(" Student@Emory.EDU ", domains)).toBe(true);
    expect(isAllowedEmail("a@example.org", domains)).toBe(true);
  });

  it("rejects other domains, subdomains, lookalikes, and empty values", () => {
    expect(isAllowedEmail("a@gmail.com", domains)).toBe(false);
    expect(isAllowedEmail("a@mail.emory.edu", domains)).toBe(false);
    expect(isAllowedEmail("a@emory.edu.evil.com", domains)).toBe(false);
    expect(isAllowedEmail("emory.edu", domains)).toBe(false);
    expect(isAllowedEmail("a@", [""])).toBe(false);
    expect(isAllowedEmail("", domains)).toBe(false);
    expect(isAllowedEmail(null, domains)).toBe(false);
    expect(isAllowedEmail(undefined, domains)).toBe(false);
  });
});

describe("any address (ALLOWED_EMAIL_DOMAINS=*)", () => {
  it("admits every address that has a name and a domain, and still nothing else", () => {
    for (const domains of [["*"], ["emory.edu", "*"]]) {
      expect(anyEmailAllowed(domains)).toBe(true);
      expect(isAllowedEmail("someone@gmail.com", domains)).toBe(true);
      expect(isAllowedEmail(" Student@Emory.EDU ", domains)).toBe(true);
      for (const bad of ["gmail.com", "@gmail.com", "someone@", "", null, undefined]) expect(isAllowedEmail(bad, domains)).toBe(false);
    }
  });

  it("is off unless the list holds the star itself", () => {
    expect(anyEmailAllowed(["emory.edu"])).toBe(false);
    expect(anyEmailAllowed([])).toBe(false);
    expect(isAllowedEmail("a@gmail.com", ["*.edu"])).toBe(false);
    expect(isAllowedEmail("a@*", ["emory.edu"])).toBe(false);
  });

  it("reads the star from the setting", () => {
    expect(loadSettings({ ALLOWED_EMAIL_DOMAINS: " * " }).allowedEmailDomains).toEqual(["*"]);
    expect(loadSettings({}).allowedEmailDomains).toEqual(["emory.edu"]);
  });
});

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail(" Student@Emory.EDU ")).toBe("student@emory.edu");
  });
});
