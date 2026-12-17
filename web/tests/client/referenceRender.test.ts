import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReferenceItems, ReferenceList } from "@/components/panel/ReferenceList";
import { diseaseNameInText } from "@/lib/client/format";
import { referenceDetail, referenceMessage, type ParameterReferences } from "@/lib/client/references";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { elementsOf, treeOf } from "../helpers/elements";
import { englishOf, englishShown, inLanguage, renderIn, sameAsEnglish, withoutKeptText } from "../helpers/i18n";

const param: ParameterReferences = {
  source: "https://pubmed.ncbi.nlm.nih.gov/28757186/",
  estimates: [
    { title: "A systematic review", value: 15, range: [12, 18], year: 2017 },
    { title: "A range only", range: [10, 20], year: 2010 },
    { title: "A second study", value: 14, year: 2019 },
  ],
};
const render = (props: Partial<Parameters<typeof ReferenceItems>[0]>) => renderToStaticMarkup(createElement(ReferenceItems, { param, parameter: "r0", ...props }));

describe("the reference list's Use this value button (follow-up spec 9.2)", () => {
  it("offers one button per estimate that has a single value, and keeps the list's numbering", () => {
    const html = render({ onUse: () => {} });
    expect(html.match(/Use this value/g)).toHaveLength(2);
    expect(html.match(/<li/g)).toHaveLength(3);                                              // the range-only estimate is still number 2
    const second = html.slice(html.indexOf("A range only"), html.indexOf("A second study"));
    expect(second).not.toContain("Use this value");
    expect(html).not.toContain('disabled=""');                                           // enabled: only the class names the disabled style
  });

  it("disables the buttons while a reply streams, and has none without a handler (the share page)", () => {
    expect(render({ onUse: () => {}, busy: true }).match(/disabled=""/g)).toHaveLength(2);
    expect(render({})).not.toContain("Use this value");
    expect(render({})).toContain("A systematic review");
  });
});

const OTHERS = ["es", "fr", "zh"] as const;
/**
 * A consensus source and five studies: one with its kind, country, population and notes, one a range alone, one a value alone,
 * one lifelong, and one with a special value and a kind of its own.
 */
const studies: ParameterReferences = {
  source: "https://pubmed.ncbi.nlm.nih.gov/28757186/",
  estimates: [
    { title: "The basic reproduction number (R0) of measles: a systematic review", value: 15, range: [12, 18], year: 2017, country: "Multiple countries", population: "General", source_type: "systematic_review", notes: "58 estimates", url: "https://pubmed.ncbi.nlm.nih.gov/28757186/" },
    { title: "A range only", range: [10, 20], year: 2010, source_type: "outbreak_investigation" },
    { title: "A second study", value: 14, year: 2019 },
    { title: "Lifelong immunity", special_value: "lifelong", year: 1999, country: "Faroe Islands" },
    { title: "Waning immunity", special_value: "Long-term (waning)", source_type: "new_kind_of_study" },
  ],
};
const items = (onUse?: (message: string) => void, disease = "Measles") => createElement(ReferenceItems, { param: studies, parameter: "r0", disease, onUse });
/** The test's own data, the same on every page: each with why. */
const SAMPLES: Record<string, string> = {
  "pubmed.ncbi.nlm.nih.gov": "the address of the consensus value's source, a link",
};

describe("the references in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, write the consensus source, each study's line and the buttons in the language; a study's title and notes stay as published, marked English", (locale) => {
    const t = catalogueFor(locale);
    const html = renderIn(locale, items(() => {}));
    const read = html.replaceAll("&#x27;", "'");
    expect(read).toContain(t.data.references.consensusFrom('<a href="https://pubmed.ncbi.nlm.nih.gov/28757186/" target="_blank" rel="noreferrer" class="underline underline-offset-2 hover:text-accent text-ink">pubmed.ncbi.nlm.nih.gov</a>'));
    expect(html.match(new RegExp(`>${t.data.references.use}</button>`, "g"))).toHaveLength(2);
    for (const ref of studies.estimates) {
      // the study's own words, each marked English, between the parts in the language
      const detail = referenceDetail(t, ref).map((part) => (part.english ? `<span lang="en">${part.text}</span>` : part.text)).join(" · ");
      expect(read).toContain(`<span class="block text-ink-faint">${detail}</span>`);
    }
    const kind = t.data.references.sourceTypes.systematic_review;
    const estimate = locale === "zh" ? "15（12–18）" : "15 (12–18)";
    expect(read).toContain(`<span class="block text-ink-faint">${estimate} · 2017 · <span lang="en">Multiple countries</span> · <span lang="en">General</span> · ${kind}</span>`);
    expect(read).toContain(`<span class="block text-ink-faint">${t.data.references.specialValues.lifelong} · 1999 · <span lang="en">Faroe Islands</span></span>`);
    expect(read).toContain('<span class="block text-ink-faint"><span lang="en">Long-term (waning)</span> · <span lang="en">new kind of study</span></span>');
    expect(html).toContain('<a href="https://pubmed.ncbi.nlm.nih.gov/28757186/" target="_blank" rel="noreferrer" class="underline underline-offset-2 hover:text-accent" lang="en">The basic reproduction number (R0) of measles: a systematic review</a>');
    expect(html).toContain('<span lang="en">A range only</span>');
    expect(html).toContain('<span lang="en" class="block text-ink-faint">58 estimates</span>');
    expect(englishShown(withoutKeptText(html), englishOf(locale, { data: en.data, quantities: en.quantities }))).toEqual([]);
    expect(sameAsEnglish(locale, renderIn("en", items(() => {})), html, SAMPLES), html).toEqual([]);
  });

  it.each(["en", ...OTHERS] as const)("in %s, a Use this value button sends the message in the page's language, the study's title as published (multi-language stage 3)", (locale) => {
    const t = catalogueFor(locale);
    // ReferenceList names the disease as a sentence of the page writes it
    const disease = diseaseNameInText(t, "measles", "Measles");
    const sent: string[] = [];
    const buttons = elementsOf(treeOf(items((message) => sent.push(message), disease), inLanguage(locale)), (shape) => shape.type === "button");
    expect(buttons).toHaveLength(2);
    for (const button of buttons) (button.props.onClick as () => void)();
    expect(sent).toEqual([referenceMessage(t, "r0", 1, studies.estimates[0], undefined, disease), referenceMessage(t, "r0", 3, studies.estimates[2], undefined, disease)]);
    expect(sent[0]).toBe(t.suggestions.reference.use(disease, 1, t.quantities.parameterLabels.r0, "15", "The basic reproduction number (R0) of measles: a systematic review, 2017"));
    if (locale === "en") expect(sent[0]).toBe("Use Measles reference 1 for R₀: 15 (The basic reproduction number (R0) of measles: a systematic review, 2017).");
  });

  it.each(["en", ...OTHERS] as const)("in %s, says the list is loading in the language", (locale) => {
    expect(renderIn(locale, createElement(ReferenceList, { diseaseKey: "measles", parameter: "r0" }))).toContain(`>${catalogueFor(locale).data.references.loading}</p>`);
  });

  it("marks nothing on an English page, so English markup does not change", () => {
    const html = renderIn("en", items(() => {}));
    expect(html).not.toContain("lang=");
    expect(html).toContain('<p class="text-ink-faint">Consensus value from <a href="https://pubmed.ncbi.nlm.nih.gov/28757186/"');
    expect(html).toContain("A range only<span");
    expect(html).toContain('<span class="block text-ink-faint">15 (12–18) · 2017 · Multiple countries · General · systematic review</span>');
    expect(html).toContain('<span class="block text-ink-faint">lifelong · 1999 · Faroe Islands</span>');
    expect(html).toContain('<span class="block text-ink-faint">Long-term (waning) · new kind of study</span>');
  });
});
