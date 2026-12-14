import { describe, expect, it } from "vitest";
import { PASSWORD_MIN_LENGTH, PASSWORD_RULES, isAcceptablePassword } from "@/lib/password";

const unmet = (password: string) => PASSWORD_RULES.filter((rule) => !rule.test(password)).map((rule) => rule.id);

describe("the password rules (as in GrantOtter: eight characters, a letter, a number, a special character)", () => {
  it("accepts a password that meets all four", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(isAcceptablePassword("measles-12")).toBe(true);
    expect(isAcceptablePassword("Épidémie#2026")).toBe(true);
  });

  it("names each rule that is not met", () => {
    expect(unmet("")).toEqual(["length", "letter", "digit", "special"]);
    expect(unmet("a1!")).toEqual(["length"]);
    expect(unmet("12345678!")).toEqual(["letter"]);
    expect(unmet("abcdefgh!")).toEqual(["digit"]);
    expect(unmet("abcdefg1")).toEqual(["special"]);
  });

  it("does not count a space as a special character", () => {
    expect(unmet("abcd efg1")).toEqual(["special"]);
    expect(isAcceptablePassword("abcd efg1")).toBe(false);
  });
});
