import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { optionLabel } from "@/lib/client/optionLabel";
import { TRY_NEXT_MAX, tryNextLabels } from "@/lib/client/tryNext";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { Lever } from "@/lib/sim/client";
import type { RunPayload } from "@/lib/tools/types";
import service from "../fixtures/what_if_levers.json";
import { WHAT_IF_PAYLOADS } from "../helpers/whatIf";

const OTHERS = ["es", "fr", "zh"] as const;
/** Every option the service sends in the recording of buttons.txt, each kind once at least. */
const LEVERS = WHAT_IF_PAYLOADS.flatMap(([, diagnostic]) => diagnostic.levers);
const payload = (levers: Lever[], severity = "info"): RunPayload =>
  ({ kind: "run", diagnostics: [{ id: "unfinished", severity, title: "t", evidence: {}, levers: [] }, { id: "what_if", severity: "info", title: "Interventions to try", evidence: {}, levers }] }) as unknown as RunPayload;
const numbers = (text: string) => (text.match(/\d+/g) ?? []).sort();
const lever = (label: string, interventions: Record<string, unknown>[]): Lever => ({ patch: {}, current: {}, direction: "change", rationale: "r", basis: "rule", interventions, label });
/** Every option of the service's own fixture (scripts/export_parity_fixtures.py writes it from diagnose), as Python wrote it. */
const SERVICE_LEVERS = (service.cases as unknown as { diagnostics: { levers: Lever[] }[] }[]).flatMap((c) => c.diagnostics).flatMap((d) => d.levers);
const kind = (l: Lever) => `${l.interventions![0].type} ${l.interventions![0].layer ?? ""}`;
/**
 * The most an option may take on a phone, in letters, a Chinese character counted as two: at 320 px the option's box holds
 * about 30 letters a line, so this is four lines. The English longest, at the same numbers, is 69.
 */
const LONGEST_OPTION = 110;
const width = (text: string) => [...text].reduce((sum, letter) => sum + (/[\u3000-\u9fff\uff00-\uffef]/.test(letter) ? 2 : 1), 0);
const CAMPAIGN = LEVERS[0];
const campaign = CAMPAIGN.interventions![0];

describe("an option under a run, in the page's language (multi-language stage 3)", () => {
  it("rebuilds every option the service sends, letter for letter, in English", () => {
    expect(new Set(LEVERS.map((l) => `${l.interventions![0].type} ${l.interventions![0].layer ?? ""}`)).size).toBe(6);
    for (const l of LEVERS) expect(optionLabel(en, l)).toBe(l.label);
  });

  it("copies in tests/helpers/whatIf.ts the fixed words of each option the service writes (epichat/sim/diagnostics.py), every one of them", () => {
    const source = readFileSync("../epichat/sim/diagnostics.py", "utf8");
    const start = source.indexOf("\ndef _what_if(");
    const labels = [...source.slice(start, source.indexOf("\ndef ", start + 1)).matchAll(/"([^"]* and rerun)"/g)].map((match) => match[1]);
    expect(labels).toHaveLength(5);
    // what the service writes from its values ({anchor}, {where}…) may be anything; the rest is the label's fixed words
    const patterns = labels.map((label) => new RegExp(`^${label.split(/\{[^}]*\}/).map((words) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*?")}$`));
    for (const l of LEVERS) expect(patterns.filter((pattern) => pattern.test(l.label!)).map(String), l.label!).toHaveLength(1);
    for (const pattern of patterns) expect(LEVERS.some((l) => pattern.test(l.label!)), String(pattern)).toBe(true);
  });

  it("rebuilds, letter for letter, every option of the service's own fixture that adds one measure, so a change of its wording fails here", () => {
    const measures = SERVICE_LEVERS.filter((l) => l.interventions?.length === 1);
    expect(new Set(measures.map(kind)).size).toBe(6);
    for (const l of measures) expect(optionLabel(en, l), l.label ?? undefined).toBe(l.label);
    // a change of the model, not a measure ("Switch to the hybrid network and rerun"), keeps the service's English
    const others = SERVICE_LEVERS.filter((l) => !l.interventions?.length);
    expect(others.length).toBeGreaterThan(0);
    for (const l of others) expect(optionLabel(en, l), l.label ?? undefined).toBeNull();
  });

  it.each(["en", ...OTHERS] as const)("in %s, writes no option longer than LONGEST_OPTION, with a share of 100 % and days of three digits", (locale) => {
    const o = catalogueFor(locale).suggestions.options;
    const longest = Math.max(...[o.campaign(100, 365, 730), o.closeSchools(365), o.cutContacts(100, 365), o.cutCommunityContacts(100, 365), o.masks(100, 365), o.careful].map(width));
    expect(longest).toBeLessThanOrEqual(LONGEST_OPTION);
  });

  it.each(OTHERS)("writes each as a whole sentence of its own in %s, with the service's numbers", (locale) => {
    const t = catalogueFor(locale);
    for (const l of LEVERS) {
      const label = optionLabel(t, l)!;
      expect(label).toBeTruthy();
      expect(numbers(label), label).toEqual(numbers(l.label!));
      for (const word of ["rerun", "Vaccinate", "schools", "masks", "careful", "day"]) expect(label, label).not.toContain(word);
    }
    // one sentence for each kind: none is another's
    expect(new Set(LEVERS.map((l) => optionLabel(t, l))).size).toBe(new Set(LEVERS.map((l) => l.label)).size);
  });

  it("writes nothing for an option it cannot rebuild: two interventions, an unknown kind or setting, a missing day or share", () => {
    expect(optionLabel(en, { ...CAMPAIGN, interventions: [campaign, campaign] })).toBeNull();
    expect(optionLabel(en, { ...CAMPAIGN, interventions: [] })).toBeNull();
    expect(optionLabel(en, { ...CAMPAIGN, interventions: undefined })).toBeNull();
    expect(optionLabel(en, lever("Isolate cases and rerun", [{ type: "isolation", start_day: 3 }]))).toBeNull();
    expect(optionLabel(en, lever("Vaccinate at birth and rerun", [{ ...campaign, kind: "routine" }]))).toBeNull();
    expect(optionLabel(en, lever("Close workplaces and rerun", [{ type: "contact_reduction", layer: "work", scale: 0.5, start_day: 3, end_day: 9 }]))).toBeNull();
    expect(optionLabel(en, lever("Close schools partly and rerun", [{ type: "contact_reduction", layer: "school", scale: 0.5, start_day: 3, end_day: 9 }]))).toBeNull();
    for (const key of ["start_day", "end_day", "coverage"]) expect(optionLabel(en, { ...CAMPAIGN, interventions: [{ ...campaign, [key]: undefined }] }), key).toBeNull();
    expect(optionLabel(en, { ...CAMPAIGN, interventions: [{ ...campaign, coverage: "70%" }] })).toBeNull();
  });
});

describe("the Try next buttons in the page's language", () => {
  it.each(OTHERS)("in %s, shows and sends the page's sentence for each option it can rebuild, and says it is not English", (locale) => {
    const t = catalogueFor(locale);
    for (const [, diagnostic] of WHAT_IF_PAYLOADS) {
      const shown = tryNextLabels(t, payload(diagnostic.levers));
      expect(shown).toEqual(diagnostic.levers.slice(0, TRY_NEXT_MAX).map((l) => ({ label: optionLabel(t, l), english: false })));
    }
  });

  it.each(OTHERS)("in %s, keeps the service's English, marked so, for an option whose English it would not rebuild letter for letter", (locale) => {
    const t = catalogueFor(locale);
    const unknown = lever("Isolate cases and rerun", [{ type: "isolation", start_day: 3 }]);
    const changed = { ...CAMPAIGN, label: "Vaccinate 70% of everyone from day 23 to day 53 and rerun" };
    const two = { ...CAMPAIGN, label: "Vaccinate twice and rerun", interventions: [campaign, campaign] };
    const undated = { ...CAMPAIGN, label: "Vaccinate 70% in a campaign and rerun", interventions: [{ ...campaign, start_day: undefined }] };
    expect(tryNextLabels(t, payload([unknown, changed, CAMPAIGN]))).toEqual([
      { label: "Isolate cases and rerun", english: true },
      { label: changed.label, english: true },
      { label: optionLabel(t, CAMPAIGN), english: false },
    ]);
    expect(tryNextLabels(t, payload([two, undated]))).toEqual([
      { label: "Vaccinate twice and rerun", english: true },
      { label: "Vaccinate 70% in a campaign and rerun", english: true },
    ]);
  });

  it("on an English page, shows the service's label as it is, rebuilt or not", () => {
    for (const [, diagnostic] of WHAT_IF_PAYLOADS) {
      expect(tryNextLabels(en, payload(diagnostic.levers))).toEqual(diagnostic.levers.slice(0, TRY_NEXT_MAX).map((l) => ({ label: l.label, english: false })));
    }
    const unknown = lever("Isolate cases and rerun", [{ type: "isolation", start_day: 3 }]);
    expect(tryNextLabels(en, payload([unknown]))).toEqual([{ label: "Isolate cases and rerun", english: false }]);
  });

  it.each(["en", ...OTHERS] as const)("in %s, offers three at most, none after a warning, and each once", (locale) => {
    const t = catalogueFor(locale);
    const levers = WHAT_IF_PAYLOADS[0][1].levers;
    const shown = tryNextLabels(t, payload([levers[0], levers[0], { ...levers[1], label: `  ${levers[1].label}  ` }, levers[2], levers[3]]));
    expect(shown.map((option) => option.label)).toEqual(levers.slice(0, 3).map((l) => (locale === "en" ? l.label : optionLabel(t, l))));
    expect(tryNextLabels(t, payload(levers, "warning"))).toEqual([]);
    expect(tryNextLabels(t, { kind: "run" } as unknown as RunPayload)).toEqual([]);
  });
});
