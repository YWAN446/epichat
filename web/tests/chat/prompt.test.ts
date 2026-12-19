import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { SYSTEM_PROMPT, firstUserMessage, languageBlock, systemBlocks, translatedOnScreen } from "@/lib/chat/prompt";
import { draftsOf } from "@/lib/client/drafts";
import { parameterLabel } from "@/lib/client/format";
import { introQuestions } from "@/lib/client/welcome";
import { PARAMETERS } from "@/lib/disease/db";
import { catalogueFor, type Catalogue } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { fr } from "@/lib/i18n/catalogue/fr";
import { zh } from "@/lib/i18n/catalogue/zh";
import { ENGLISH_NAMES, LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n/locales";
import { TOOLS } from "@/lib/tools";
import { RECORDED } from "@/lib/tutorial/recorded";
import promptFile from "@/data/system_prompt.json";

describe("system prompt", () => {
  it("calls the right-hand panel the Dashboard and names its tabs (round-1 UI cleanup)", () => {
    expect(SYSTEM_PROMPT).toContain("shown in the Dashboard beside the conversation");
    expect(SYSTEM_PROMPT).toContain('"This conversation" tab');
    expect(SYSTEM_PROMPT).toContain("point to the Dashboard's chart views");
    expect(SYSTEM_PROMPT).toContain('Call it the Dashboard when you point the participant to it; the profile lives in its "Profile" tab.');
    expect(SYSTEM_PROMPT).not.toMatch(/\bin a panel\b|the panel's/);
  });

  it("starts with the Python agent's prompt verbatim and adds the four sections", () => {
    expect(SYSTEM_PROMPT.startsWith((promptFile as { system: string }).system)).toBe(true);
    for (const heading of ["## About EpiChat", "## Decisions recap", "## Suggested replies", "## The interface", "## Report", "## Repairs", "## Limits on spread", "## Interventions", "## Contact networks"]) expect(SYSTEM_PROMPT).toContain(heading);
    for (const phrase of ["disease.rel_sus_cv", "behavior_response", "herd immunity threshold", "off by default", "lever: disease.rel_sus_cv", "behavior_response_min_factor"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT.indexOf("## Limits on spread")).toBeLessThan(SYSTEM_PROMPT.indexOf("## Interventions"));
    // review of phase A: a run that ends far below the threshold has not finished; one rule for a known attack rate
    for (const phrase of ["in the long run", "has not finished", "use the lever of Limits on spread"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).not.toContain("because it relaxes it cannot take the total far below");
    for (const phrase of ["close on every network", "Covasim"]) expect(SYSTEM_PROMPT).toContain(phrase);
    // Starsim 4: the run reports its solver and Starsim's own R0; no pilot, no measured R0
    for (const phrase of ["stats.solver", "stats.r0_model", "has no replicates", "exact for an ODE run"]) expect(SYSTEM_PROMPT).toContain(phrase);
    for (const phrase of ["pilot", "measured R0", "r0_calibration", "r0_measured", "calibrate_r0", "0 to 60"]) expect(SYSTEM_PROMPT).not.toContain(phrase);
    // the seed default of 2026-10-14: 0.05% of the agents, seed_count below 10,000 agents
    for (const phrase of ["0.05% of the population", "pass a seed_count worth at least five agents"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).not.toContain("expected at a high R0 with the default seeding");
    for (const phrase of ["schools closed", "illustrative assumption", "fitted", "remove_interventions", "stats.fit"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT.indexOf("## Interventions")).toBeLessThan(SYSTEM_PROMPT.indexOf("## Contact networks"));
    expect(SYSTEM_PROMPT).toContain("Create a report");
    expect(SYSTEM_PROMPT).toContain("Do not paste the report into the conversation");
    expect(SYSTEM_PROMPT.indexOf("## About EpiChat")).toBeLessThan(SYSTEM_PROMPT.indexOf("## Decisions recap"));
    for (const phrase of ["Starsim", "World Population Prospects", "WHO/UNICEF estimates", "Data360", "not forecasts", "What is EpiChat"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).toMatch(/\b1[0-9] diseases\b/);
    expect(SYSTEM_PROMPT).toMatch(/\b[1-9]\d{2} cited estimates\b/);
    expect(SYSTEM_PROMPT).not.toContain("## Cards");
    expect(SYSTEM_PROMPT.indexOf("```recap")).toBeLessThan(SYSTEM_PROMPT.indexOf("```next"));
    expect(SYSTEM_PROMPT).toContain("three to eight lines");
    expect(SYSTEM_PROMPT).toContain("Dashboard beside the conversation");
    expect(SYSTEM_PROMPT).toContain("in the Dashboard");
    expect(SYSTEM_PROMPT).not.toContain("Details panel");
  });

  it("answers the welcome's four questions with what EpiChat does today (manual testing, 2026-12-09)", () => {
    const about = SYSTEM_PROMPT.slice(SYSTEM_PROMPT.indexOf("## About EpiChat"), SYSTEM_PROMPT.indexOf("## The participant"));
    // one paragraph per question, so an answer is the one asked for
    for (const opening of ["- What EpiChat is:", "- What it can do,", "- The data it uses:", "- How a simulation works:"]) expect(about).toContain(opening);
    expect(about).toContain("not all four at once");
    // what was added since the section was written: calibration, the library model, testing, routine vaccination, the views, the diagram, the downloads
    for (const phrase of ["reported cases or deaths over time", "95% interval", "Starsim's own COVID-19 model", "rounds of testing", "routine vaccination at an age",
      "the reproduction number over time", "results by age group", "a diagram of the model", "Markdown, HTML, Word and PDF", "a disease outside it"]) expect(about).toContain(phrase);
    // every source of data, by name
    for (const source of ["World Population Prospects", "WHO/UNICEF estimates", "Data360", "Prem et al.", "WorldPop", "its population and ages from the US Census Bureau", "National Immunization Survey-Child", "Household Size and Composition", "MEmilio", "illustrative assumption"]) expect(about).toContain(source);
    // (review) no more than the app does: the interval can be left out, and a default is not called an assumption
    for (const phrase of ["where the counts allow one", "a default or an illustrative assumption", "read-only link", "variation between people in susceptibility"]) expect(about).toContain(phrase);
    // both ways of running, not agents alone
    for (const phrase of ["A compartmental model follows the average of the whole population", "A run as agents simulates individual people", "not forecasts"]) expect(about).toContain(phrase);
  });

  it("knows the views the Dashboard draws and points to the ones a run has (manual testing, 2026-12-09)", () => {
    const ui = SYSTEM_PROMPT.slice(SYSTEM_PROMPT.indexOf("## The interface"), SYSTEM_PROMPT.indexOf("## Report"));
    // by the names the Dashboard's buttons carry: a renamed view fails here until the instructions follow
    for (const view of [...Object.values(en.charts.views).filter((label) => label !== "Currently infected"), en.charts.modelDiagram, ...Object.values(en.charts.compareViews)]) expect(ui).toContain(view);
    for (const phrase of ["run_simulation's chart_views", "never point to a view the run does not have", "which charts or visualizations EpiChat has", "do not quote a value read from a view"]) expect(ui).toContain(phrase);
    // what a view does not do (review): no log scale for Rt or the stacked compartments, at most 20 replicate curves, the compare views that need a condition
    for (const phrase of ["not Rt, not the stacked compartments", "up to 20 of the replicates", "only when the runs allow them", "same model, population and length, both finished"]) expect(ui).toContain(phrase);
    expect(ui).not.toContain("Every chart");
    expect(ui).not.toContain("Fit to the counts");
    expect(SYSTEM_PROMPT).toContain("point to the Rt view when chart_views has it");
    expect(SYSTEM_PROMPT).not.toContain("which the run does not report");
  });

  it("reads the band of a fitted compartmental run for what it is (2026-12-09)", () => {
    for (const phrase of ["when the result carries posterior", "posterior.n draws", "posterior.level% of those runs", "every other value is held fixed", "it is not a forecast interval",
      "so its ends are approximate", "posterior.held names it", "A fitted run without posterior has no band", "A run as agents at a fitted R0 has no such range"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT.indexOf("when the result carries posterior")).toBeGreaterThan(SYSTEM_PROMPT.indexOf("Mention a band only when band_shown is true"));
  });

  it("names the fit before the first run, once, without a question (manual testing, 2026-12-09)", () => {
    for (const phrase of ["A user cannot ask for a fit they do not know exists", "before the first run of a conversation", "It is a sentence, not a question", "Say it once in a conversation",
      "In the message that offers to run", "say it instead in your interpretation of the first run",
      "for a library disease (it takes neither)", "counts over time are a calibration, one known number a fit"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT.indexOf("A user cannot ask for a fit")).toBeGreaterThan(SYSTEM_PROMPT.indexOf("can have R0 fitted to them: configure_simulation's calibration field"));
  });

  it("tells the assistant how to use the About block and the remember tool, between About EpiChat and the recap", () => {
    expect(SYSTEM_PROMPT.indexOf("## About EpiChat")).toBeLessThan(SYSTEM_PROMPT.indexOf("## The participant"));
    expect(SYSTEM_PROMPT.indexOf("## The participant")).toBeLessThan(SYSTEM_PROMPT.indexOf("## Decisions recap"));
    for (const phrase of ["About this participant", "never use a name", "one in ten", "sensitivity runs", "quotable", "preferred format first", "replaces", "third person"]) {
      expect(SYSTEM_PROMPT).toContain(phrase);
    }
  });

  it("asks which mode to run, recommending agents, with the rule's reasons", () => {
    for (const phrase of ["Run as agents (recommended)", "Run as a compartmental model", "new_reasons", "Rerun as agents", "required", "stats.solver", "never say \"ODE\""]) {
      expect(SYSTEM_PROMPT).toContain(phrase);
    }
    expect(SYSTEM_PROMPT).not.toContain("agent-based");
    expect(SYSTEM_PROMPT).not.toContain("unless something in it needs agents");
  });

  it("keeps the phrases the Python tests pin", () => {
    for (const phrase of ["under_review", "no_source", "estimates_only", "estimate_range", "estimate_extremes", "illustrative assumption", "not a forecast", "web_search", "web_fetch", "medical advice"]) {
      expect(SYSTEM_PROMPT).toContain(phrase);
    }
    expect(/transmissib|virulen/.test(SYSTEM_PROMPT)).toBe(true);
    for (const tool of TOOLS) expect(SYSTEM_PROMPT).toContain(tool.name);
  });

  it("tells the assistant to use describe_parameters, the advanced patch, and the diagnostics' options", () => {
    expect(SYSTEM_PROMPT.indexOf("## Repairs")).toBeLessThan(SYSTEM_PROMPT.indexOf("## Parameters"));
    expect(SYSTEM_PROMPT.indexOf("## Parameters")).toBeLessThan(SYSTEM_PROMPT.indexOf("## After a run"));
    // follow-up spec 7.3 and 12: the order of offers after a run, levers that carry entries and labels, well_mixed on every network
    for (const phrase of ["what_if", "by the lever's label", "through the interventions field as they are", "A warning diagnostic fired", "Offer no intervention then",
      "only the depletion of susceptibles limits the epidemic", "contact and transmission reductions", "never tell the user to press"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).not.toContain("## Diagnostics and options");
    // review of phase C: the listing is by network now, and the prompt says so
    expect(SYSTEM_PROMPT).toContain("every parameter of the current model and contact network");
    expect(SYSTEM_PROMPT).toContain("change network.network_type first");
    // follow-up spec 9.2 and 9.3: a chosen reference goes through the tool, which reads the value itself
    for (const phrase of ['reference N for <parameter>', "use_reference {disease", "as a check", "what the estimate measured", "a chosen literature reference", "R0 moved"]) expect(SYSTEM_PROMPT).toContain(phrase);
    // review of phase B: a slot for the other info levers, the fitted baseline, and only the dated entries start on the anchor day
    for (const phrase of ["give one of those replies to its first lever", "ends the fit and keeps the fitted value", "the dated ones start the day 1%"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).not.toContain("offers the hybrid network as that structure");
    for (const phrase of [
      "call describe_parameters rather than answering from memory",
      "Never say a parameter cannot be changed",
      "advanced patch by path",
      "at most three options",
      "keeps the configuration as it is",
      "what it changes, the suggested value, and its basis",
      "before interpreting the new run",
      "apply the lever's whole patch",
      "under 18, 18 to 64, and 65 and over",
      "follow the world's population",
    ]) {
      expect(SYSTEM_PROMPT).toContain(phrase);
    }
  });

  it("is deterministic, dateless, and long enough to cache", () => {
    expect(SYSTEM_PROMPT).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    expect(SYSTEM_PROMPT.length).toBeGreaterThan(5000);
    expect(systemBlocks("en", ["en"])).toEqual([{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral", ttl: "1h" } }]);   // round-1 spec 9
  });

  it("puts the date on the first line of the first user message, and the About block between the date and the text", () => {
    expect(firstUserMessage("2026-10-08", "Model measles in Kenya")).toBe("Today's date: 2026-10-08.\n\nModel measles in Kenya");
    expect(firstUserMessage("2026-10-08", "Model measles in Kenya", null)).toBe("Today's date: 2026-10-08.\n\nModel measles in Kenya");
    expect(firstUserMessage("2026-10-08", "Hi", "About this participant: x")).toBe("Today's date: 2026-10-08.\n\nAbout this participant: x\n\nHi");
  });
});

describe("the round-1 rules (spec 2026-11-21)", () => {
  it("prompt carries the round-1 rules", () => {
    for (const phrase of [
      "EpiChat cannot run code, notebooks or other models",
      "an area within it (a county, state or city) with its own population",
      "set it with configure_simulation's area",
      "find its population with web_search",
      "Never promise an area figure without setting it",
      "stats.delivered",
      "only from run_size",
      "Initial cases, treatment capacity and a peak-size target are in people",
      "Mention a band only when band_shown is true",
      "its headline numbers are the medians over the replicates that took off",
      "Initial cases fewer than one agent stands for",
      "Do not run, even when the same message asked to",
      "accept_one_agent_seed true",
      "Name runs by the Runs section's numbers, never letters",
      "5,000,000 agent-years",
      "Example County, Kenya: population 2 million (user's figure)",
    ]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).not.toContain("Population 2 million (user's choice)");
  });
});

describe("disease scope (2026-12-04)", () => {
  it("asks about past immunity before the first run, except when told to run on defaults (test run, 2026-12-11)", () => {
    // the same measles request ran at once in one conversation and waited for an answer in five others; influenza likewise
    expect(SYSTEM_PROMPT).toContain("ask once, before the first run, what share of people 40 and over is already immune");
    for (const phrase of ["when the user has told you to use the defaults and run without questions", "do not hold the run for this question", "Run with nobody immune from past infection, open the reply by saying so",
      "Without such an instruction the rules above stand: ask first whenever they say to ask.", "The exception above holds here too", "open the reply by saying that the people 40 and over start susceptible"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT.indexOf("One exception, so that the same request")).toBeLessThan(SYSTEM_PROMPT.indexOf("The exception above holds here too"));
  });

  it("translates isolation of cases one way, as an isolation entry (test run and its retest, 2026-12-11)", () => {
    // the same request became a treatment in one conversation and weekly tests of 40% of everyone in another; beside a treatment it still did
    for (const phrase of ['Isolation of cases is an isolation entry: "isolate 40% of the infectious" (or "of cases") is {type: isolation, coverage: 0.4}',
      "left out it is 0", "Nobody is cured by it: the isolated recover or die as other cases do", "the share is reached over the illness and not on one day",
      "Quote the people isolated from stats.delivered (isolation_N)", "is one treatment entry and one isolation entry in the same call", "never ask the user to choose between them",
      "Never turn a share of the infectious into a testing entry", "Use a testing entry only when the user describes rounds of tests of the population",
      "unlike the people of an isolation entry they count as cured, so none of them dies", "solver.reasons then carries case_measure",
      '"Tested and isolated" said of a share of the infectious or of cases is the isolation entry', "Contact tracing and quarantine of contacts are not modelled."]) expect(SYSTEM_PROMPT).toContain(phrase);
    for (const gone of ["Isolation of cases has no entry of its own", "the scenario holds one treatment entry", "isolation of positives are not modelled", "its treated positives are then the people isolated"]) expect(SYSTEM_PROMPT).not.toContain(gone);
    expect(SYSTEM_PROMPT).toContain("(vaccine, treatment, testing, isolation, seasonality, contact_reduction, transmission_reduction, behavior_response)");
  });

  it("reads a treatment that shortens the infectious period one way (retest, 2026-12-11)", () => {
    // "halves the infectious period" was a 50% chance of cure in one conversation and a sure cure in another
    for (const phrase of ["A treatment said to shorten the infectious period: the entry has no setting for how much", 'is efficacy 1 with coverage the share treated: never efficacy 0.5 for it',
      "efficacy is twice the share cut, at most 1", "a cut of more than half cannot be set",
      // review: at a coverage near 1 the pace treats people almost at once, and an assumed delay would make it agents
      "Pass delay_days 0 with it unless the user gives a delay", "Above a coverage of 0.8 this no longer holds", "say that the run overstates such a treatment"]) expect(SYSTEM_PROMPT).toContain(phrase);
  });

  it("writes nothing before a tool call but a full sentence to the participant (retest, 2026-12-11)", () => {
    // two replies opened with a planning fragment ("Campaign alongside, so fetch the coverage too."), shown as a paragraph of its own
    for (const phrase of ["Anything you write before a tool call is shown to the participant", "it is part of the reply, not a note to yourself", "never a fragment of your own planning"]) expect(SYSTEM_PROMPT).toContain(phrase);
  });

  it("does not leave a comparison at a run that died out by chance (retest, 2026-12-11)", () => {
    // 25 initial cases were 5 agents, and the run with isolation died out at 45 infections
    for (const phrase of ["also pass n_agents 100,000, which the tool lowers to the population where that is smaller", "the initial cases are then dozens of agents and not a handful",
      "A comparison run that may have died out by chance", "One such run cannot tell chance from the measure", "In the same turn, once",
      // review: raising the agents again does nothing once they are at the population or at 100,000, and both runs need the same agents
      "when a population is set and the agents are below both the population and 100,000, do as in the rule above with n_agents 100,000", "so that both runs have the same agents",
      "Otherwise set run.n_replicates to 10 and run the measure again",
      // review: with a measure from the first days no replicate is counted as died out (diagnostics._r0_reference), so "0 of 10 died out" would be untrue
      "With a measure in place from the first days none is counted and the median is over all ten: never say then that none died out",
      "If the outbreak stays small again, that is what the measure does",
      // review: the rule for warning diagnostics said to offer options first
      "offer no options first (this comes before the rule for warning diagnostics)", "The one exception is the early_fadeout of a comparison run, which is run again first"]) expect(SYSTEM_PROMPT).toContain(phrase);
    const bullets = SYSTEM_PROMPT.split("\n");
    const change = bullets.find((line) => line.startsWith("- A change that needs agents after a compartmental run")) ?? "";
    expect(change).toContain("When a run's compare carries mode_changed");          // with the rule it belongs to, not at the end of the next one
    expect(change).toContain("are below both the population and 100,000, also pass n_agents 100,000");
  });

  it("reruns the baseline as agents when a change needs agents after a compartmental run (test run, 2026-12-11)", () => {
    for (const phrase of ["when a configure_simulation result carries solver.baseline_was_compartmental", "the scenario's last run was compartmental and the scenario now needs agents",
      "which is the baseline as agents; then put the change back and run_simulation again", "so that the two runs differ by the change alone", "When a run's compare carries mode_changed",
      "If nothing else changed (the baseline run again as agents), the difference is what the mode does", "never give stats_delta as the effect of the change",
      "or a treatment or an isolation with a delay)", "When the reasons include dated_measure or case_measure, do not say the two modes give the same result"]) expect(SYSTEM_PROMPT).toContain(phrase);
  });

  it("never picks a country for a place that has none (test run, 2026-12-11)", () => {
    // a city of a million with no country got the United States' ages and contacts in one conversation, the defaults in two others
    for (const phrase of ["A place with no country", "never pick a country for it", "with a country the user did not name, and pass no country_iso3",
      "keeps EpiChat's default ages and contacts, which are no country's", "A place whose country is plain from its name"]) expect(SYSTEM_PROMPT).toContain(phrase);
  });

  it("declines a disease that is not infectious and states a model note", () => {
    expect(SYSTEM_PROMPT).toContain("Decline to set up or run a disease that is not infectious");
    expect(SYSTEM_PROMPT).toContain("When lookup_disease returns model_note");
  });
  it("reads the peak of a run as agents as Starsim 4.0.0 gives it, and a comparison across versions as one", () => {
    for (const phrase of ["with a latent period it comes about a day late and up to a tenth higher, without one several days late",
      "When compare carries starsim_changed", "a run as agents peaks two to five days earlier on the new one"]) expect(SYSTEM_PROMPT).toContain(phrase);
    expect(SYSTEM_PROMPT).not.toContain("r0_differs");                              // Starsim 4.0.0 runs a fixed period of part days as set
    expect(SYSTEM_PROMPT).not.toContain("the peak comes a few days late and lower");
  });
});

const OTHERS = LOCALES.filter((locale) => locale !== "en");
/** The block in a language, as a researcher gets it: every language offered. */
const told = (locale: Locale) => languageBlock(locale, LOCALES)!;

describe("the interface language block", () => {
  it("leaves the instructions untouched in English, to an account offered English only", () => {
    expect(systemBlocks("en", ["en"])).toEqual([{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral", ttl: "1h" } }]);
    expect(languageBlock("en", ["en"])).toBeNull();
    // the recording of what English said before the other languages (tests/i18n/englishUnchanged.test.ts): the prompt cache depends on every byte
    const recording = readFileSync(new URL("../fixtures/english/system.txt", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    expect(systemBlocks("en", ["en"]).map((block) => block.text).join("\n\n")).toBe(recording);
  });

  it("adds the language after the cached instructions, never inside them", () => {
    const blocks = systemBlocks("es", LOCALES);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual(systemBlocks("en", ["en"])[0]);
    expect(blocks[1]).toEqual({ type: "text", text: told("es") });
    expect(told("es")).toContain("shown in Spanish (Español)");
    expect(told("zh")).toContain("shown in Simplified Chinese (简体中文)");
    expect(told("fr")).toContain("12,345.6");
    for (const locale of LOCALES) expect(told(locale)).not.toMatch(/[{}\r]|undefined/);
  });

  it.each(OTHERS)("names the parts of the screen as the person sees them, from the catalogue (%s)", (locale) => {
    const t = catalogueFor(locale);
    const block = told(locale);
    const is = (english: string, shown: string) => `"${english}" is "${shown}"`;
    const pairs = <K extends string>(english: Record<K, string>, shown: Record<K, string>) => (Object.keys(english) as K[]).map((key) => is(english[key], shown[key]));
    expect(block).toContain("These instructions and the tool results name the parts of the screen in English. The person sees the names below: use those when you name a part of the screen.");
    for (const name of [
      is(en.header.dashboard, t.header.dashboard),
      ...pairs(en.dashboard.tabs, t.dashboard.tabs),
      ...pairs(en.dashboard.sections, t.dashboard.sections),
      ...pairs(en.chat.stages, t.chat.stages),
      ...pairs(en.charts.views, t.charts.views),
      is(en.charts.modelDiagram, t.charts.modelDiagram),
      is(en.dashboard.downloads.starsimCode, t.dashboard.downloads.starsimCode),
      is(en.data.references.use, t.data.references.use),
      // named in the instructions besides the brief's list: the comparison's buttons, the share button, the account menu's study item
      ...pairs(en.charts.compareViews, t.charts.compareViews),
      is(en.header.share, t.header.share),
      is(en.sidebar.account.usabilityStudy, t.sidebar.account.usabilityStudy),
    ]) expect(block).toContain(name);
  });

  it.each(OTHERS)("answers a message the app wrote in the conversation's language, and knows it in the page's language and in English (%s)", (locale) => {
    const block = told(locale);
    // review: a Spanish person who starts from an example draft sends the app's sentence, not their own
    expect(block).toContain(`A message that is one of these word for word, in either language (in a first message, the text after the date and the About block), is the app's, and so are a lever's label from under a run and the messages of "${en.data.references.use}" and of attached counts, in the forms below and in those these instructions give. Anything else is the person's own writing and shows their language; in a message with counts, the person's own words, when there are any, decide.`);
    expect(block).toContain(`A message the app wrote, or one that shows no language (numbers alone, a pasted table), is answered in the language of the conversation so far, or in ${ENGLISH_NAMES[locale]} when it opens the conversation.`);
  });

  it.each(OTHERS)("quotes, word for word, every message the welcome and the stage drafts send in the language, and their English (%s)", (locale) => {
    const t = catalogueFor(locale);
    const opening = `- The app's buttons send these messages in ${ENGLISH_NAMES[locale]}: `;
    const between = ". A conversation may hold them in English, from a page in English or from before: ";
    const line = told(locale).split("\n").find((text) => text.startsWith(opening)) ?? "";
    const quoted = (text: string) => [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    // the welcome's questions and examples, and the drafts chipsFor shows above the box when the assistant suggested nothing
    const messages = (c: Catalogue) => [...introQuestions(c), ...Object.values(draftsOf(c)).flat()];
    expect(line).toContain(between);
    expect(quoted(line.slice(opening.length, line.indexOf(between)))).toEqual(messages(t));
    expect(quoted(line.slice(line.indexOf(between) + between.length, line.indexOf(". A message that is one of these")))).toEqual(messages(en));
  });

  it.each(OTHERS)("gives each other message the app writes in the language beside its English form, both made by the catalogue (%s)", (locale) => {
    const t = catalogueFor(locale);
    const block = told(locale);
    // the numbers are examples, the same in both; a word in angle brackets is what the message holds there
    const forms = (c: Catalogue) => {
      const { reference: r, counts: n, options: o } = c.suggestions;
      return [
        r.use("<disease>", 3, "<parameter>", "<value>", "<paper>"), r.useWithoutDisease(3, "<parameter>", "<value>", "<paper>"),
        n.fromFile("<name>", 12), n.fromPicture("<name>", 12), n.column(2), n.span("<first>", "<last>"), n.line(n.column(2), "4, 9"), n.gaps, n.odd,
        o.campaign(70, 23, 53), o.closeSchools(23), o.cutContacts(30, 23), o.cutCommunityContacts(30, 23), o.masks(20, 23), o.careful,
      ];
    };
    expect(block).toContain(`- The app writes these messages in ${ENGLISH_NAMES[locale]} where these instructions give their English form, which follows each in brackets; a number is an example, and a word in angle brackets stands for what the message holds there:`);
    const english = forms(en);
    forms(t).forEach((shown, index) => expect(block).toContain(`\n  - ${shown} [in English: ${english[index]}]`));
    expect(english[0]).toBe("Use <disease> reference 3 for <parameter>: <value> (<paper>).");
    expect(english.at(-1)).toBe("Let people become careful as cases rise and rerun");
    // a column's line, as the message holds it: in French with a no-break space before its colon
    expect(english).toContain("column 2: 4, 9");
    if (locale === "fr") expect(block).toContain("\n  - colonne 2\u00a0: 4, 9 [in English: column 2: 4, 9]");
    // a lever's label in the language is the lever with the same numbers; one the page cannot write comes as the tool result has it
    expect(block).toContain(`Each means what its English form means: an option under a run in ${ENGLISH_NAMES[locale]} is the what_if lever of the latest run with the same kind and numbers, whose English label the tool result gives. An option the page cannot write in ${ENGLISH_NAMES[locale]} comes as that English label.`);
  });

  it.each(OTHERS)("passes use_reference the database's names, whatever the language of the message (%s)", (locale) => {
    const t = catalogueFor(locale);
    const block = told(locale);
    expect(block).toContain(`- For a message of "${t.data.references.use}" in ${ENGLISH_NAMES[locale]}, call configure_simulation with use_reference as these instructions say, with the database's names: the disease's key (measles), and the parameter's name, which the message gives as the page does: `);
    for (const parameter of PARAMETERS) expect(block).toContain(`"${parameterLabel(t, parameter)}" is ${parameter}`);
  });

  it("calls the tutorial English only for a language with no recording of its own", () => {
    const rest = "the citations of the sources, and the literature's titles, notes and populations; the technical detail of a failure or a repair (CONFIG ERROR, FETCH ERROR, SIMULATION ERROR); and the website, with the terms and the privacy notice. Where you name one, quote its English words exactly, and say what they mean in the language of your reply.";
    const line = (recorded: boolean) => translatedOnScreen("Spanish", recorded).find((l) => l.startsWith("- Still in English"));
    expect(line(false)).toBe(`- Still in English on the screen: the tutorial's practice conversation; ${rest}`);
    expect(line(true)).toBe(`- Still in English on the screen: ${rest}`);
    expect(line(true)).not.toContain("tutorial");
  });

  it.each(OTHERS)("says what is still English on the screen, and quotes it as it reads there (%s)", (locale) => {
    const block = told(locale);
    // review: the Data section heads each source in the page's language; only its citation is English. The tutorial's
    // practice conversation is English where the language has no recording of its own (RECORDED; both forms above).
    const tutorial = RECORDED.includes(locale) ? "" : "the tutorial's practice conversation; ";
    expect(block).toContain(`- Still in English on the screen: ${tutorial}the citations of the sources, and the literature's titles, notes and populations; the technical detail of a failure or a repair (CONFIG ERROR, FETCH ERROR, SIMULATION ERROR); and the website, with the terms and the privacy notice. Where you name one, quote its English words exactly, and say what they mean in the language of your reply.`);
    const line = block.split("\n").find((text) => text.startsWith("- Still in English on the screen: ")) ?? "";
    if (RECORDED.includes(locale)) expect(line).not.toContain("tutorial");
    else expect(line).toContain("the tutorial's practice conversation");
    // stage 3 translated the welcome's suggestions, the options under a run, a fit's notes and the warnings: no line calls them English
    for (const translated of ["the welcome's suggestions", "Name or quote those in English", "a fit's notes, the warnings", "fit's notes, the warnings and the sources", "the sources, with"]) expect(block).not.toContain(translated);
    // review: the English instructions forbid pointing to the options under a run; the line must not invite it
    expect(block).not.toContain("To point to one");
  });

  it.each(OTHERS)("tells what a note or a warning says in the language of the reply, without quoting its English as the screen's words (%s)", (locale) => {
    // Task 4 and Task 5: the person reads the same warning in their language, with the same numbers; the assistant reads its English
    expect(told(locale)).toContain(`- The app's notes and warnings are shown in ${ENGLISH_NAMES[locale]}, with the numbers of the tool result. You read them in English: say what one says in your own words, in the language of your reply, and never quote its English as the words on the screen.`);
    // review: a fit's notes follow the page, and the model cannot act on the language a stored note was written in
    expect(told(locale)).not.toContain("keeps that language");
  });

  it.each(OTHERS)("writes the names of diseases and countries in the language of the reply, and gives the tools the key, the name or the ISO3 code (%s)", (locale) => {
    // configureSimulation keeps a disease outside the database as it was passed, and the Dashboard shows it so
    expect(told(locale)).toContain(`- The database's diseases and the countries are named in ${ENGLISH_NAMES[locale]} on the Dashboard: write names in the language of your reply, and pass the tools a database disease's key (measles), a disease outside the database as the person named it, and the country's ISO3 code (KEN).`);
  });

  it.each(OTHERS)("names the Dashboard button's short form where a phone shows it (%s)", (locale) => {
    const t = catalogueFor(locale);
    // the Dashboard's line (the menu's line has its globe on a phone too)
    const line = told(locale).split("\n").find((text) => text.startsWith("- The Dashboard: ")) ?? "";
    const dashboard = `"${en.header.dashboard}" is "${t.header.dashboard}"`;
    if (t.header.dashboardShort === t.header.dashboard) expect(line.startsWith(`- The Dashboard: ${dashboard}. Its tabs: `)).toBe(true);
    else expect(line).toContain(`${dashboard}, "${t.header.dashboardShort}" on a phone.`);
  });

  it.each(OTHERS)("writes a report in the page's language, its title and decisions too, and names a run as the pages do in a reply and in a report (%s)", (locale) => {
    const block = told(locale);
    const language = ENGLISH_NAMES[locale];
    // stage 4: the report follows the page (lib/report/compose.ts), and its check of run numbers reads the page's word (namedRuns)
    expect(block).toContain(`- Write a report in ${language}, every section of it, its title and the decisions, also when the conversation is in another language: its headings, tables and figures are in ${language}. This replaces "Write in the user's language." under "## Report".`);
    expect(SYSTEM_PROMPT.slice(SYSTEM_PROMPT.indexOf("\n## Report\n"), SYSTEM_PROMPT.indexOf("\n## Repairs\n"))).toContain("Write in the user's language.");
    expect(block).toContain(`- Name a run as the pages do, in a reply and in a report: "${catalogueFor(locale).common.run(3)}".`);
    // stage 2's two lines are gone: no report in English, no sentence saying so, no "Run 3" in a report
    for (const old of ["in English for now", "Write a report in English", "the report is in English", "In a report, in any language", '"Run 3"']) expect(block).not.toContain(old);
  });

  it.each(OTHERS)("knows the app's messages in the app's other languages, from a page shown in one of them earlier (%s)", (locale) => {
    const others = LOCALES.filter((code) => code !== "en" && code !== locale).map((code) => LOCALE_NAMES[code]);
    expect(others).toHaveLength(2);
    expect(told(locale)).toContain(`\n- A conversation may also hold the app's messages in ${others.join(" or ")}, from a page shown in that language earlier; such a message is the app's too, and means what the same message means in ${ENGLISH_NAMES[locale]}.\n`);
    // with the lines on the app's messages, before what to do with one of "Use this value"
    const lines = told(locale).split("\n");
    const at = lines.findIndex((line) => line.startsWith("- A conversation may also hold the app's messages"));
    expect(lines[at - 1].startsWith("  Each means what its English form means")).toBe(true);
    expect(lines[at + 1].startsWith("- For a message of ")).toBe(true);
  });

  it("tells an English page with the menu what Task 1 recorded, and nothing of the report or the other languages' messages", () => {
    const recording = readFileSync(new URL("../fixtures/english/report-words.txt", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    const marker = `== systemBlocks("en", ${JSON.stringify(LOCALES)}): an English page with the language menu (lib/chat/prompt.ts)\n`;
    const recorded = recording.slice(recording.indexOf(marker)).split('-- block 2 of 2, {"type":"text"}:\n')[1].split("\n\n==")[0];
    expect(languageBlock("en", LOCALES)).toBe(recorded);
    expect(systemBlocks("en", LOCALES)).toEqual([systemBlocks("en", ["en"])[0], { type: "text", text: recorded }]);
  });

  it("says which part is meant where two parts of the screen have the same name in a language", () => {
    const named = <K extends string>(part: string, english: Record<K, string>, shown: Record<K, string>) => (Object.keys(english) as K[]).map((key) => ({ part: `${part} "${english[key]}"`, shown: shown[key] }));
    let found = 0;
    for (const locale of OTHERS) {
      const t = catalogueFor(locale);
      const parts = [
        ...named("the Dashboard's section", en.dashboard.sections, t.dashboard.sections),
        ...named("the stage", en.chat.stages, t.chat.stages),
        ...named("a run's view", en.charts.views, t.charts.views),
        ...named("the comparison's view", en.charts.compareViews, t.charts.compareViews),
      ];
      const line = told(locale).split("\n").find((text) => text.startsWith("- One name for two parts: ")) ?? "";
      for (const { part, shown } of parts) {
        if (parts.filter((other) => other.shown === shown).length < 2) continue;
        found++;
        expect(line, `${locale}: "${shown}"`).toContain(`"${shown}" is `);
        expect(line).toContain(part);
      }
      expect(line === "" || line.endsWith(" Say which one you mean.")).toBe(true);
    }
    // today: "Currently infected" in every language, and Chinese "报告" for the Report stage and section
    expect(found).toBeGreaterThan(0);
    expect(told("zh")).toContain(`"${zh.dashboard.sections.report}" is the Dashboard's section "Report" and the stage "Report"`);
  });

  it("names the French Dashboard button's short form, which differs from its name", () => {
    expect(fr.header.dashboardShort).not.toBe(fr.header.dashboard);
    expect(told("fr")).toContain(`"${fr.header.dashboardShort}" on a phone`);
  });
});

describe("the language menu, told to the assistant where the person has one", () => {
  /** What the block says of the menu: where it is, what it shows and lists, and what a choice does. */
  const menu = (shown: string, name: string, listed: string) =>
    `The language menu is in the top bar: it shows the pages' language, "${shown}" (a globe on a phone); its name, for a screen reader, is "${name}". It lists ${listed}. Choosing one reloads the page and keeps the message being written.`;
  /** Said on an English page only, which has no line of its own on the language of the answers. */
  const answers = "It changes the pages, not the language of your answers, which follow the language the person writes in.";
  const ALL = "English, Español, Français, 简体中文";

  it("tells an English page where the menu is and what it lists, that it does not change the answers' language, and nothing else", () => {
    const block = languageBlock("en", LOCALES);
    expect(block).toBe(["# Interface language", `${menu("English", "Language", ALL)} ${answers}`].join("\n"));
    const blocks = systemBlocks("en", LOCALES);
    expect(blocks).toEqual([systemBlocks("en", ["en"])[0], { type: "text", text: block }]);
    expect(blocks[1].cache_control).toBeUndefined();
  });

  it.each(OTHERS)("tells a page in %s too, with the menu's own name in it, after the page's language", (locale) => {
    const t = catalogueFor(locale);
    const block = told(locale);
    expect(block.split("\n").slice(0, 3)).toEqual([
      "# Interface language",
      `The person's EpiChat pages are shown in ${ENGLISH_NAMES[locale]} (${LOCALE_NAMES[locale]}).`,
      menu(LOCALE_NAMES[locale], t.languageMenu.label, ALL),
    ]);
    expect(t.languageMenu.label).not.toBe(en.languageMenu.label);
    // review: the block's own answer line says it; the menu's line does not repeat it
    expect(block).not.toContain(answers);
    expect(block).toContain("- Answer in the language the person writes in, as always;");
  });

  it("lists only the languages offered, by their own names", () => {
    expect(languageBlock("en", ["en", "fr"])).toContain("It lists English, Français. ");
    expect(told("zh")).toContain(`It lists ${ALL}. `);
    expect(languageBlock("zh", ["en", "zh"])).toContain("It lists English, 简体中文. ");
  });

  it("says nothing of a menu where there is none: one language", () => {
    expect(languageBlock("en", ["en"])).toBeNull();
    for (const locale of OTHERS) {
      const block = languageBlock(locale, [locale])!;
      expect(block).not.toContain("The language menu");
      expect(block).toBe(told(locale).replace(`\n${menu(LOCALE_NAMES[locale], catalogueFor(locale).languageMenu.label, ALL)}`, ""));
    }
  });
});
