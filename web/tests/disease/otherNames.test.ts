import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import parity from "../fixtures/parity.json";
import { referenceUsable } from "@/lib/client/references";
import { detectDisease, knownDiseases, lookup, resolveDisease } from "@/lib/disease/db";
import { references } from "@/lib/disease/refs";
import { LOCALES } from "@/lib/i18n/locales";
import { chosenReference } from "@/lib/tools/chosenReference";

describe("a disease named in another language", () => {
  it.each([
    ["Hay un brote de sarampión en Kenia", "measles"], ["brote de rubéola", "rubella"], ["casos de tos ferina", "pertussis"], ["paperas", "mumps"],
    ["une épidémie de rougeole au Mali", "measles"], ["la coqueluche", "pertussis"], ["les oreillons", "mumps"], ["la grippe saisonnière", "influenza"],
    ["模拟肯尼亚的麻疹疫情", "measles"], ["德国麻疹", "rubella"], ["风疹疫情", "rubella"], ["猴痘", "mpox"], ["新冠疫情", "covid19"],
    ["SARAMPIÓN EN BOLIVIA", "measles"], ["brote de sarampion", "measles"], ["Épidémie de ROUGEOLE", "measles"],
  ])("finds the disease named in %s", (text, key) => expect(detectDisease(text)).toBe(key));

  // hives, a complaint, and "numb, as if from a rash": 麻疹 there is no word of its own
  it.each(["荨麻疹", "a common gripe about the model", "他发麻疹子似的", "荨麻疹的皮疹"])("finds none in %s", (text) => expect(detectDisease(text)).toBe(null));

  it("reads a word two languages share in the page's language", () => {
    expect(detectDisease("rubeola outbreak")).toBe("measles"); // English, as today
    expect(detectDisease("brote de rubeola", "es")).toBe("rubella"); // Spanish without its accent
    expect(detectDisease("una ola de gripe")).toBe(null);
    expect(detectDisease("una ola de gripe", "es")).toBe("influenza");
    expect(detectDisease("rubeola outbreak", "fr")).toBe("measles");
  });

  it("looks for English names first, so English text is read as today", () => {
    const texts = [...stringsOf(parity), ...literalsIn("tests/disease", "otherNames.test.ts")];
    expect(texts.length).toBeGreaterThan(400);
    for (const text of texts) {
      const today = asToday(text);
      expect(detectDisease(text), text).toBe(today);
      for (const locale of LOCALES) if (today !== null) expect(detectDisease(text, locale), `${text} (${locale})`).toBe(today);
    }
  });

  it("takes a name with another word beside it for another disease", () => {
    expect(resolveDisease("禽流感")).toEqual({ key: null, near: "influenza" });
    expect(resolveDisease("gripe aviar")).toEqual({ key: null, near: "influenza" });
    expect(resolveDisease("Sarampión")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("brote de sarampión")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("la rougeole")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("麻疹疫情")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("荨麻疹")).toEqual({ key: null, near: null });
    expect(resolveDisease("rubeola")).toEqual({ key: "measles", near: null }); // the database's English alias first
  });

  it("lets a reference be used by the disease's name in another language, and refuses another disease's by its keys", () => {
    const index = references("measles")!.parameters.r0.estimates.findIndex((estimate) => referenceUsable(estimate as never)) + 1;
    expect(index).toBeGreaterThan(0);
    for (const locale of LOCALES) expect(typeof chosenReference({ disease: "Sarampión", parameter: "r0", index }, "measles", "sir", "random", locale), locale).toBe("object");
    expect(chosenReference({ disease: "Rougeole", parameter: "r0", index }, "influenza", "sir", "random", "fr")).toBe(
      "use_reference: that reference is from the list of measles, and this scenario is influenza; choose from influenza's list (look influenza up to show it), or start a scenario for measles",
    );
  });
});

/** Every string in a JSON value. */
function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsOf);
  return value && typeof value === "object" ? Object.values(value).flatMap(stringsOf) : [];
}

/** Every string literal in the test files of a folder but one. */
function literalsIn(folder: string, but: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".test.ts") && name !== but)
    .flatMap((name) => [...readFileSync(`${folder}/${name}`, "utf8").matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((match) => JSON.parse(`"${match[1]}"`) as string));
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The reading before other languages' names: the database's English keys and aliases as whole ASCII words, longest first.
const ENGLISH = knownDiseases()
  .flatMap((key) => [key, ...lookup(key)!.aliases.map((alias) => alias.toLowerCase())].map((term) => ({ term, key })))
  .sort((a, b) => b.term.length - a.term.length)
  .map(({ term, key }) => ({ pattern: new RegExp(`\\b${escaped(term)}\\b`), key }));
function asToday(text: string): string | null {
  const lower = text.toLowerCase();
  return ENGLISH.find(({ pattern }) => pattern.test(lower))?.key ?? null;
}
