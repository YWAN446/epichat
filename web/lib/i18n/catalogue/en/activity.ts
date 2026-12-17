import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";

/** Each tool's name, after its icon (lib/client/toolLine.ts): the Python chat's labels. Its keys are the tools EpiChat names. */
const tools = {
  configure_simulation: "Configured simulation",
  lookup_disease: "Disease database",
  fetch_demographics: "UN WPP demographics",
  fetch_health_system: "World Bank health system",
  fetch_vaccination_coverage: "Vaccination coverage",
  run_simulation: "Simulation",
  write_report: "Report",
  remember: "Memory",
  describe_parameters: "Parameter list",
  web_search: "Web search",
  web_fetch: "Read page",
};

// The steps the assistant takes in a reply: the tools' names, what the line above the reply says while a tool runs, the
// line that sums a reply's steps up, and how long a step took. A tool not named here shows its own name.
export const activity = {
  tools,
  /** The line above a reply while it is written. */
  status: {
    thinking: "Thinking…",
    tools: {
      configure_simulation: "Configuring the simulation…",
      lookup_disease: "Looking up disease parameters…",
      fetch_demographics: "Fetching UN demographics…",
      fetch_health_system: "Fetching World Bank health-system data…",
      fetch_vaccination_coverage: "Fetching vaccination coverage…",
      run_simulation: "Running the simulation — this usually takes 1–2 minutes…",
      write_report: "Writing the report…",
      remember: "Remembering…",
      describe_parameters: "Listing the parameters…",
      web_search: "Searching the web…",
      web_fetch: "Reading the page…",
    } satisfies Record<keyof typeof tools, string>,
    /** A tool not named in `tools`, by its own name. */
    unknownTool: (name: string) => `Running ${name}…`,
  },
  /** The pieces of the line that sums a reply's steps up, each whole; the page joins them with " · ". */
  summary: {
    /** `tool` is the tool's name (tools), or its own; the page puts ⚠ before it. */
    failed: (tool: string) => `${tool} failed`,
    lookedUp: (disease: string) => `Looked up ${disease}`,
    lookedUpDisease: "Looked up the disease",
    newScenario: "Started a new scenario",
    configured: "Configured the simulation",
    fetched: (n: number) => `Fetched ${commaInt(n)} data ${plural("en", n, { one: "source", other: "sources" })}`,
    /** One search; searched for two or more in a row. */
    searchedOnce: "Searched the web",
    searched: (n: number) => `Searched the web (${commaInt(n)})`,
    read: (n: number) => `Read ${commaInt(n)} ${plural("en", n, { one: "page", other: "pages" })}`,
    askedBeforeRunning: "Asked before running",
    ran: "Ran the simulation",
    /** `duration` is seconds or minutes. */
    ranIn: (duration: string) => `Ran the simulation, ${duration}`,
    wroteReport: "Wrote the report",
    wroteVersion: (version: number) => `Wrote the report, version ${version}`,
    remembered: "Remembered",
    rememberedThis: (text: string) => `Remembered: ${text}`,
    // English has written "parameters" for every count, one included (a narrow listing can hold one): unchanged here.
    listed: (n: number) => `Listed ${commaInt(n)} parameters`,
  },
  /** How long a step took: under a minute in whole seconds, above in minutes with one decimal (lib/client/activity.ts). */
  seconds: (n: number) => `${commaInt(n)} s`,
  minutes: (n: number) => `${fmtValue(n)} min`,
};
