import { describe, expect, it } from "vitest";
import { plural } from "@/lib/i18n/plural";

describe("a counted noun", () => {
  it("picks each language's form", () => {
    const days = { one: "jour", many: "de jours", other: "jours" };
    expect([0, 1, 1.5, 2, 1_000_000].map((n) => plural("fr", n, days))).toEqual(["jour", "jour", "jour", "jours", "de jours"]);
    expect([0, 1, 1.5, 2].map((n) => plural("en", n, { one: "day", other: "days" }))).toEqual(["days", "day", "days", "days"]);
    expect(plural("zh", 1, { other: "天" })).toBe("天");
  });

  it("takes the other form for a class the entry gives no form of", () => {
    expect([1, 2, 1_000_000].map((n) => plural("es", n, { one: "día", other: "días" }))).toEqual(["día", "días", "días"]);
    expect(plural("es", 1_000_000, { one: "día", many: "de días", other: "días" })).toBe("de días");
    expect(plural("zh", 1, { one: "x", many: "y", other: "天" })).toBe("天");
  });
});
