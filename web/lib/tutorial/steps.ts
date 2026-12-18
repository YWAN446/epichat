/**
 * The first-use tutorial's steps (tutorial spec, "The steps"; polish spec): what each card says, what it points at,
 * and what completes it. A press part is completed by the participant's own action on the target; a look part
 * highlights what just changed and waits for Next.
 */
import type { DetailsSection } from "@/components/panel/DetailsPanel";
import type { PanelTab } from "@/components/panel/PanelTabs";
import type { ChartView } from "@/lib/client/chart";

/** Something the participant did on the practice screen. */
export type TutorialAction =
  | { type: "start" }
  | { type: "example" }
  | { type: "reply" }
  | { type: "option" }
  | { type: "section"; section: DetailsSection; open: boolean }
  | { type: "view"; view: ChartView }
  | { type: "tab"; tab: PanelTab }
  | { type: "dashboard" }
  | { type: "next" }
  | { type: "finish" };

/** What a card points at: a `data-tutorial` value, an element's own id, or nothing (a card in the middle of the screen). */
export type Target =
  | "centre"
  | "example"
  | "reply"
  | "option"
  | "answer"
  | "menu-button"
  | "dashboard-button"
  | "column-list"
  | "column-conversation"
  | "column-dashboard"
  | "tab-profile"
  | "panel-profile"
  | "panel-scenario"
  | "panel-scenario-section"
  | "panel-data"
  | "panel-data-section"
  | "panel-parameters"
  | "panel-parameters-section"
  | "panel-runs"
  | "panel-runs-section"
  | "panel-report"
  | "practice-report"
  | "view-incidence"
  | "chart";

export type Part = {
  target: Target;
  text: string;
  /** The action that completes the part. */
  completes: TutorialAction;
  /** Turns of the recording on show once the part is complete; absent: unchanged. */
  showTurns?: number;
  /** Which of the recording's chip texts this part presses. */
  press?: "example" | "dataReply" | "runReply" | "option" | "reportReply";
  /** The tour: what the card points at and says while that column is folded behind its button. */
  folded?: { column: "list" | "dashboard"; target: Target; text: string };
};

export type Step = { number: number; parts: Part[] };

const open = (section: DetailsSection): TutorialAction => ({ type: "section", section, open: true });
const look = (target: Target, text: string): Part => ({ target, text, completes: { type: "next" } });

/** A look highlights something and waits for Next; every other part waits for the participant's own press. */
export function isLook(part: Part): boolean {
  return part.completes.type === "next";
}

const LIST_TEXT = "Your conversations are listed here. Each one keeps its own scenario, runs and report.";
const DASHBOARD_TEXT = "The Dashboard keeps the record of this conversation: the scenario, its data, every run and the report. Profile holds your own settings.";
const behind = (text: string) => `Behind this button: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;

export const STEPS: Step[] = [
  {
    number: 0,
    parts: [
      { target: "centre", text: "A 5-minute practice run. You'll set up a small outbreak, run it, and find the results. Nothing here is sent or saved.", completes: { type: "start" } },
      { ...look("column-list", LIST_TEXT), folded: { column: "list", target: "menu-button", text: behind(LIST_TEXT) } },
      look("column-conversation", "This is where you talk to the assistant: ask in plain words, or press a suggested reply."),
      { ...look("column-dashboard", DASHBOARD_TEXT), folded: { column: "dashboard", target: "dashboard-button", text: behind(DASHBOARD_TEXT) } },
    ],
  },
  {
    number: 1,
    parts: [
      { target: "example", text: "Start by asking. Examples like this one are a quick way in; later you can type anything.", completes: { type: "example" }, showTurns: 1, press: "example" },
      look("answer", "The assistant proposes a setup and asks before going on. Suggested replies are below the answer."),
    ],
  },
  {
    number: 2,
    parts: [
      { target: "panel-scenario", text: "The conversation is where you ask; the Dashboard keeps the record. Open Scenario to see the setup the assistant just proposed.", completes: open("scenario") },
      look("panel-scenario-section", "The setup so far: disease, place, and what will be simulated."),
    ],
  },
  {
    number: 3,
    parts: [
      { target: "reply", text: "The assistant asks before it looks anything up. Press this reply to fetch real data for Kenya.", completes: { type: "reply" }, showTurns: 2, press: "dataReply" },
      look("answer", "The assistant fetched the data and says what it found."),
      { target: "panel-data", text: "Every number has a source. Open Data to see where the population, birth rate and vaccine coverage came from.", completes: open("data") },
      look("panel-data-section", "Each figure with its source and year."),
    ],
  },
  {
    number: 4,
    parts: [
      { target: "reply", text: "Suggested replies save typing. Press this one to run the simulation.", completes: { type: "reply" }, showTurns: 3, press: "runReply" },
      look("answer", "The run is done. The answer gives the headline numbers."),
      { target: "panel-runs", text: "The run is in the Dashboard too. Open Runs.", completes: open("runs") },
      look("panel-runs-section", "Each run's key numbers, and a chart of the outbreak."),
    ],
  },
  {
    number: 5,
    parts: [
      { target: "view-incidence", text: "The same run, seen another way. Switch the chart to Incidence.", completes: { type: "view", view: "incidence" } },
      look("chart", "New cases per day. The other buttons show the same run in other ways."),
    ],
  },
  {
    number: 6,
    parts: [
      { target: "option", text: "Try a what-if. This adds a vaccination campaign and runs again.", completes: { type: "option" }, showTurns: 4, press: "option" },
      look("panel-runs-section", "Both runs are here now, one above the other, so you can compare them."),
    ],
  },
  {
    number: 7,
    parts: [
      { target: "panel-parameters", text: "Open Parameters to see the exact values the runs used.", completes: open("parameters") },
      look("panel-parameters-section", "The exact values the runs used are here, with where each came from."),
    ],
  },
  {
    number: 8,
    parts: [
      { target: "reply", text: "Ask for a report when you're done.", completes: { type: "reply" }, showTurns: 5, press: "reportReply" },
      look("answer", "The assistant wrote the report."),
      { target: "panel-report", text: "Your report and its downloads live in the Dashboard. Open Report.", completes: open("report") },
      look("practice-report", "Open the practice report as HTML or Markdown if you like, then press Next."),
    ],
  },
  {
    number: 9,
    parts: [
      { target: "tab-profile", text: "Your profile shapes how the assistant answers. Open Profile.", completes: { type: "tab", tab: "profile" } },
      look("panel-profile", "Your answers from sign-up. Change them here and the assistant adapts."),
    ],
  },
  {
    number: 10,
    parts: [{ target: "centre", text: "That's the tour. The Dashboard will fill in as you go.", completes: { type: "finish" } }],
  },
];

/** The targets that live in the Dashboard, hidden behind its button below 1024 px. */
export const DASHBOARD_TARGETS: ReadonlySet<Target> = new Set<Target>([
  "panel-scenario", "panel-scenario-section", "panel-data", "panel-data-section", "panel-parameters", "panel-parameters-section", "panel-runs", "panel-runs-section",
  "panel-report", "practice-report", "view-incidence", "chart", "tab-profile", "panel-profile",
]);

/** What the practice report route answers for a format it does not have. */
export const PRACTICE_REPORT_NOT_FOUND = { code: "not_found", message: "The practice report is available as HTML or Markdown." };

export const OPEN_DASHBOARD_TEXT = "Press Dashboard to open it.";

/** The part as the card shows it: a tour card whose column is folded away points at the button that opens it. */
export function shownPart(part: Part, columns: { listFolded: boolean; dashboardFolded: boolean }): Part {
  const folded = part.folded;
  if (!folded) return part;
  const hidden = folded.column === "list" ? columns.listFolded : columns.dashboardFolded;
  return hidden ? { ...part, target: folded.target, text: folded.text } : part;
}
