import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

const rows = (n: number) => `${commaInt(n)} ${plural("en", n, { one: "row", other: "rows" })}`;

// What EpiChat's own buttons send in the person's name: a button reads the very text it sends, in the page's language. The
// assistant is told each of these beside its English form (lib/chat/prompt.ts languageBlock): keep the two in step, and keep
// the numbers as they are, which it matches with what the tools gave.
export const suggestions = {
  /** The four questions under the welcome's message box; the assistant answers each from what it is told about EpiChat. */
  introQuestions: {
    what: "What is EpiChat?",
    can: "What can EpiChat do?",
    how: "How does a simulation work?",
    data: "What data does it use?",
  },
  /** Messages a person can send with one press: at each stage, above the message box when the assistant suggested nothing; the first stage's are also the welcome's examples. */
  drafts: {
    understand: {
      measles: "Model a measles outbreak in Kenya",
      influenza: "Simulate influenza in Brazil with 60% vaccine coverage",
      dengue: "What is the R0 of dengue?",
    },
    configure: {
      fetch: "Yes, fetch the data",
      population: "Use a population of 2 million",
      campaign: "Add a vaccination campaign at 80% coverage",
    },
    ground: {
      run: "Run it",
      sources: "Which data sources were used?",
      contacts: "Lower the contact rate by 20%",
    },
    interpret: {
      hospitals: "What does the peak mean for hospitals?",
      compare: "Compare with 90% vaccine coverage",
      report: "Create a report",
    },
    report: {
      shorten: "Shorten the summary",
      another: "Run another scenario to compare",
      restart: "Start a new scenario",
    },
  },
  /**
   * The options under the latest run (epichat/sim/diagnostics.py _what_if), rebuilt from the intervention each one adds. English is
   * the service's own label, letter for letter: an option whose label is not this, the page shows as the service wrote it.
   * `percent` is a share from 0 to 100; a day is the run's, from its start.
   */
  options: {
    campaign: (percent: number, start: number, end: number) => `Vaccinate ${commaInt(percent)}% in a campaign from day ${start} to day ${end} and rerun`,
    closeSchools: (start: number) => `Close schools from day ${start} for six weeks and rerun`,
    cutContacts: (percent: number, start: number) => `Cut contacts by ${commaInt(percent)}% from day ${start} for eight weeks and rerun`,
    /** On a network with settings (households, schools, workplaces, community): the community's contacts only. */
    cutCommunityContacts: (percent: number, start: number) => `Cut community contacts by ${commaInt(percent)}% from day ${start} for eight weeks and rerun`,
    masks: (percent: number, start: number) => `Add masks (${commaInt(percent)}% less transmission) from day ${start} for 90 days and rerun`,
    careful: "Let people become careful as cases rise and rerun",
  },
  /**
   * What "Use this value" sends. `disease` is the name of the disease whose list it is, as a sentence writes it; `index` the
   * estimate's number in the list; `parameter` the parameter's name, `value` the estimate in its unit; `paper` the study's title
   * as published and its year.
   */
  reference: {
    use: (disease: string, index: number, parameter: string, value: string, paper: string) => `Use ${disease} reference ${index} for ${parameter}: ${value} (${paper}).`,
    useWithoutDisease: (index: number, parameter: string, value: string, paper: string) => `Use reference ${index} for ${parameter}: ${value} (${paper}).`,
  },
  /**
   * The lines that attached counts add to the message: a heading, then a line for each column ("cases: 4, 9", "week: 1 to 12"),
   * then a note for each kind of cell that is not a plain number. `name` is the file's or the picture's name.
   */
  counts: {
    fromFile: (name: string, n: number) => `Counts from the file "${name}" (${rows(n)}):`,
    fromPicture: (name: string, n: number) => `Counts read from the picture "${name}" (${rows(n)}):`,
    /** The name in fromFile of a file without one. */
    unnamedFile: "file",
    /** The name in fromPicture of a picture without one (some pasted ones). */
    unnamedPicture: "picture",
    /** A column the table gives no name, by its place. */
    column: (n: number) => `column ${n}`,
    /** A column of labels (dates, weeks, a place) by its first and last value. */
    span: (first: string, last: string) => `${first} to ${last}`,
    /** A column's line: its name (or column), then its values or span. */
    line: (name: string, values: string) => `${name}: ${values}`,
    gaps: '("?" is an empty cell.)',
    odd: "(A cell that is not a plain number is written as it stands.)",
  },
};
