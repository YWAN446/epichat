import { describe, expect, it } from "vitest";
import { CONTACT_PAIRS, validateParams } from "@/lib/sim/params";
import { layerProblem } from "@/lib/tools/contactSettings";
import { contactsSourceLabel } from "@/lib/client/format";
import { countryDemographics } from "@/lib/data/countryDemographics";
import { en } from "@/lib/i18n/catalogue/en";

/** Network audit, 2026-12-07: the age-structured network has Prem's four settings while its matrix is a country's own, so a school
 *  closure runs there in either mode; ten more places have a matrix (Prem 2017, from Starsim's data). */
describe("contacts by setting on the age-structured network", () => {
  const closure = [{ type: "contact_reduction", layer: "school", scale: 1, start_day: 30, end_day: 72 }];
  it("takes a layer with a country's matrix, and refuses one on the default or a user's matrix", () => {
    // the schema checks the tag's pattern; configure_simulation and fetch_demographics check the matrix behind it (layerProblem, below)
    expect(validateParams({ schema_version: 2, network: { network_type: "age_structured", contacts_source: "prem_2021:KEN" }, interventions: closure }).ok).toBe(true);
    for (const network of [{ network_type: "age_structured" }, { network_type: "age_structured", contacts_source: "user" }, { network_type: "random", contacts_source: "prem_2021:KEN" }]) {
      expect(validateParams({ schema_version: 2, network, interventions: closure })).toEqual({ ok: false, error: expect.stringContaining("needs contacts by setting: the age-structured network with a country's own contact matrix") });
    }
    expect(validateParams({ schema_version: 2, network: { network_type: "hybrid" }, interventions: closure }).ok).toBe(true);
  });

  it("says which condition failed when the matrix behind the tag is not the country's own (review)", () => {
    const cells = (iso3: string) => Object.fromEntries(CONTACT_PAIRS.map((pair, i) => [pair, countryDemographics(iso3)!.contacts![i]]));
    const at = (network: Record<string, unknown>, country?: string) => {
      const r = validateParams({ schema_version: 2, network: { network_type: "age_structured", ...network }, demographics: country ? { country } : {}, interventions: closure });
      if (!r.ok) throw new Error(r.error);
      return layerProblem(r.params);
    };
    expect(at({ contacts_source: "prem_2021:KEN", contacts: cells("KEN") }, "KEN")).toBeNull();
    expect(at({ contacts_source: "prem_2017:JPN", contacts: cells("JPN") }, "JPN")).toBeNull();
    expect(at({ contacts_source: "prem_2021:KEN" }, "KEN")).toMatch(/cells were changed/);                       // the tag on the default cells
    expect(at({ contacts_source: "prem_2021:SOM" }, "SOM")).toMatch(/none exists for Somalia/);
    expect(at({ contacts_source: "prem_2021:JPN", contacts: cells("JPN") }, "JPN")).toMatch(/none exists for Japan/);    // its study is 2017
    expect(at({ contacts_source: "prem_2021:KEN", contacts: cells("KEN") }, "TZA")).toMatch(/still Kenya's while its country is /);
    expect(at({ contacts_source: "prem_2021:KEN", contacts: { ...cells("KEN"), children_children: 5 } }, "KEN")).toMatch(/cells were changed/);
    const whole = validateParams({ schema_version: 2, network: { network_type: "age_structured" }, interventions: [{ ...closure[0], layer: "all" }] });
    expect(whole.ok && layerProblem(whole.params)).toBeNull();
  });

  it("names the study of a country's matrix", () => {
    expect(countryDemographics("KEN")?.contacts_study).toBe("prem_2021");
    expect(countryDemographics("JPN")).toMatchObject({ contacts_study: "prem_2017", contacts: expect.any(Array) });
    expect(countryDemographics("SOM")).toMatchObject({ contacts_study: null, contacts: null });
    expect(contactsSourceLabel(en, "prem_2017:JPN")).toBe("Prem 2017, Japan");
    expect(contactsSourceLabel(en, "prem_2021:KEN")).toBe("Prem 2021, Kenya");
  });
});
