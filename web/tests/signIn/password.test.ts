import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/catalogue/en";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_RULES, isAcceptablePassword } from "@/lib/password";

const unmet = (password: string) => PASSWORD_RULES.filter((rule) => !rule.test(password)).map((rule) => rule.id);

describe("the password rules (as in GrantOtter: eight characters, a letter, a number, a special character)", () => {
  it("accepts a password that meets all four", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(isAcceptablePassword("measles-12")).toBe(true);
    expect(isAcceptablePassword("Épidémie#2026")).toBe(true);
  });

  it("asks for a letter and a number of the kinds Supabase counts, so the form never accepts what the project refuses", () => {
    expect(unmet("пароль#2026")).toEqual(["letter"]);
    expect(unmet("measles#١٢٣")).toEqual(["digit"]);
    expect(unmet("ÉÉÉÉÉÉÉ1")).toEqual(["letter", "special"]);
  });

  it("stops at the length Supabase can store", () => {
    expect(PASSWORD_MAX_LENGTH).toBe(72);
    expect(isAcceptablePassword(`a1!${"x".repeat(69)}`)).toBe(true);
    expect(isAcceptablePassword(`a1!${"x".repeat(70)}`)).toBe(false);
  });

  it("names each rule that is not met", () => {
    expect(unmet("")).toEqual(["length", "letter", "digit", "special"]);
    expect(unmet("a1!")).toEqual(["length"]);
    expect(unmet("12345678!")).toEqual(["letter"]);
    expect(unmet("abcdefgh!")).toEqual(["digit"]);
    expect(unmet("abcdefg1")).toEqual(["special"]);
  });

  it("have no words of their own: each rule's sentence is the catalogue's, found by its id", () => {
    for (const rule of PASSWORD_RULES) {
      expect(Object.keys(rule).sort(), rule.id).toEqual(["id", "test"]);
      expect(en.signIn.passwordRules, rule.id).toHaveProperty(rule.id);
    }
  });

  it("does not count a space as a special character", () => {
    expect(unmet("abcd efg1")).toEqual(["special"]);
    expect(isAcceptablePassword("abcd efg1")).toBe(false);
  });
});
