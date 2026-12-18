import { describe, expect, it } from "vitest";

import { catalogueFor } from "@/lib/i18n/catalogue";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import { makeDeps } from "./helpers";

describe("lookup_disease", () => {
  it("returns the measles entry with every parameter's status", async () => {
    const out = await lookupDisease({ disease_name: "measles" }, makeDeps());
    const body = JSON.parse(out.content);
    expect(body.canonical_name).toBe("measles");
    expect(body.display_name).toBe("Measles");
    expect(body.parameters.r0).toMatchObject({ status: "ok", min: 12, max: 18, typical: 15 });
    expect(body.parameters.r0.source).toContain("http");
    expect(Object.keys(body.parameters)).toEqual(["r0", "incubation_days", "infectious_days", "fatality_rate", "average_contacts_daily", "immunity_duration", "asymptomatic_fraction"]);
    expect(out.payload).toMatchObject({ kind: "disease", canonical_name: "measles" });
  });

  it("resolves an alias and omits parameters a disease lacks", async () => {
    expect(JSON.parse((await lookupDisease({ disease_name: "german measles" }, makeDeps())).content).canonical_name).toBe("rubella");
    const polio = JSON.parse((await lookupDisease({ disease_name: "poliomyelitis" }, makeDeps())).content);   // dengue is complete since Annie's October port
    expect(polio.canonical_name).toBe("polio");
    expect(Object.keys(polio.parameters)).toEqual(["r0", "incubation_days", "infectious_days"]);
  });

  it("resolves a name in the page's language: \"rubeola\" is rubella on a Spanish page, and measles, the database's English alias, on an English one", async () => {
    const canonical = async (name: string, locale: "en" | "es") => JSON.parse((await lookupDisease({ disease_name: name }, makeDeps({ texts: catalogueFor(locale) }))).content).canonical_name;
    expect(await canonical("rubeola", "es")).toBe("rubella");
    expect(await canonical("sarampión", "es")).toBe("measles");
    expect(await canonical("rubeola", "en")).toBe("measles");
  });

  it("lists the known diseases for an unknown name", async () => {
    const out = await lookupDisease({ disease_name: "unicorn fever" }, makeDeps());
    expect(out.content).toBe("UNKNOWN DISEASE: 'unicorn fever'. Known diseases: measles, covid19, mumps, rubella, varicella, pertussis, influenza, meningococcal, hepatitis_a, ebola, dengue, rsv, cholera, polio, tuberculosis, mpox. If it spreads between people, follow \"A disease outside the database\": offer the user to give the values or to have you search the web for them, and configure nothing until they choose. If it is not infectious, decline.");
    expect(out.isError).toBeUndefined();
    expect(out.payload).toBeUndefined();
  });
});

describe("lookup_disease model note (disease scope, 2026-12-04)", () => {
  it("says how the model only approximates dengue, cholera and tuberculosis", async () => {
    for (const [name, word] of [["dengue", "mosquito"], ["cholera", "water"], ["tb", "latent"]] as const) {
      const out = await lookupDisease({ disease_name: name }, makeDeps());
      expect(JSON.parse(out.content).model_note).toContain(word);
      expect((out.payload as { model_note?: string }).model_note).toContain(word);
    }
  });

  it("carries no note for a disease the model fits", async () => {
    expect(JSON.parse((await lookupDisease({ disease_name: "measles" }, makeDeps())).content)).not.toHaveProperty("model_note");
  });
});
