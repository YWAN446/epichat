import type { PanelSection } from "../../../enums";
import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

// The Dashboard's frame: its two tabs, the line at the top of This conversation, the six sections' titles, the empty
// Activity and Report sections, the report's own lines; and the downloads, there and in the conversation. The sections'
// contents are areas of their own.
export const dashboard = {
  tabs: {
    details: "This conversation",
    profile: "Profile",
  },
  intro: "What this conversation has set up and produced: the scenario, its data, every run, and the report.",
  sections: {
    scenario: "Scenario",
    data: "Data",
    parameters: "Parameters",
    runs: "Runs",
    report: "Report",
    activity: "Activity",
  } satisfies Record<Exclude<PanelSection, "profile">, string>,
  /** The button under a long list once it is open in full. */
  showFewer: "Show fewer",
  activityEmpty: "Each step the assistant takes is listed here as it works.",
  report: {
    empty: "Ask the assistant for a report and it appears here, with downloads.",
    /** Under the report's title: its version, how many sections, and the words the assistant wrote in it. */
    facts: (version: number, sections: number, words: number) =>
      `Version ${version} · ${commaInt(sections)} ${plural("en", sections, { one: "section", other: "sections" })} · about ${words} ${plural("en", words, { one: "word", other: "words" })} of narrative`,
    /** The same for a report written mostly in Chinese, whose narrative is counted in characters (wordCount). */
    factsInCharacters: (version: number, sections: number, count: number) =>
      `Version ${version} · ${commaInt(sections)} ${plural("en", sections, { one: "section", other: "sections" })} · about ${commaInt(count)} ${plural("en", count, { one: "character", other: "characters" })} of narrative`,
    /** In bold at the start of `ready`. */
    readyLabel: "Report ready:",
    /** `ready` is readyLabel; `title` is the report's own, in the language it was written in. */
    ready: (ready: string, title: string, version: number) => `${ready} ${title}, version ${version}`,
    /** Not shown: the name of the box with `ready`. */
    lineLabel: "Report",
  },
  /** The report's formats are names (Markdown, HTML, Word, PDF) and stay as they are. */
  downloads: {
    open: "Open",
    starsimCode: "Download Starsim code",
    starsimCodeBusy: "Starsim code…",
    starsimCodeAbout: "A Python script that runs this simulation again in Starsim.",
    /** When the server gave no reason of its own. */
    failed: "The download failed. Please try again.",
  },
};
