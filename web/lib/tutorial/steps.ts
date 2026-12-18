/**
 * The first-use tutorial's steps (tutorial spec, "The steps"; polish spec): which card each shows (its text, a key of the
 * catalogue's tutorial cards), what it points at, and what completes it. A press part is completed by the participant's own action on the target; a look part
 * highlights what just changed and waits for Next.
 */
import type { DetailsSection } from "@/components/panel/DetailsPanel";
import type { PanelTab } from "@/components/panel/PanelTabs";
import type { ChartView } from "@/lib/client/chart";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { Recording } from "./recording";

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

/** A card's text: a key of the catalogue's tutorial cards, read in the page's language by cardText. */
export type CardText = keyof Catalogue["tutorial"]["cards"];

/** Which of the recording's chip texts a part presses: one of its named presses, or the reply to one of its questions (counted from 0). */
export type Press = "example" | "dataReply" | "runReply" | "option" | "reportReply" | { question: number };

export type Part = {
  target: Target;
  text: CardText;
  /** The action that completes the part. */
  completes: TutorialAction;
  /** Turns of the recording on show once the part is complete; absent: unchanged. */
  showTurns?: number;
  /** Which of the recording's chip texts this part presses. */
  press?: Press;
  /** The tour: what the card points at and says while that column is folded behind its button. */
  folded?: { column: "list" | "dashboard"; target: Target; text: CardText };
};

export type Step = { number: number; parts: Part[] };

const open = (section: DetailsSection): TutorialAction => ({ type: "section", section, open: true });
const look = (target: Target, text: CardText): Part => ({ target, text, completes: { type: "next" } });

/** A look highlights something and waits for Next; every other part waits for the participant's own press. */
export function isLook(part: Part): boolean {
  return part.completes.type === "next";
}

/** The steps of a recording with no question before the run. */
const BASE: Step[] = [
  {
    number: 0,
    parts: [
      { target: "centre", text: "start", completes: { type: "start" } },
      { ...look("column-list", "list"), folded: { column: "list", target: "menu-button", text: "listFolded" } },
      look("column-conversation", "conversation"),
      { ...look("column-dashboard", "dashboard"), folded: { column: "dashboard", target: "dashboard-button", text: "dashboardFolded" } },
    ],
  },
  {
    number: 1,
    parts: [
      { target: "example", text: "example", completes: { type: "example" }, showTurns: 1, press: "example" },
      look("answer", "proposal"),
    ],
  },
  {
    number: 2,
    parts: [
      { target: "panel-scenario", text: "openScenario", completes: open("scenario") },
      look("panel-scenario-section", "scenario"),
    ],
  },
  {
    number: 3,
    parts: [
      { target: "reply", text: "dataReply", completes: { type: "reply" }, showTurns: 2, press: "dataReply" },
      look("answer", "dataFetched"),
      { target: "panel-data", text: "openData", completes: open("data") },
      look("panel-data-section", "data"),
    ],
  },
  {
    number: 4,
    parts: [
      { target: "reply", text: "runReply", completes: { type: "reply" }, showTurns: 3, press: "runReply" },
      look("answer", "runDone"),
      { target: "panel-runs", text: "openRuns", completes: open("runs") },
      look("panel-runs-section", "runs"),
    ],
  },
  {
    number: 5,
    parts: [
      { target: "view-incidence", text: "incidence", completes: { type: "view", view: "incidence" } },
      look("chart", "chart"),
    ],
  },
  {
    number: 6,
    parts: [
      { target: "option", text: "option", completes: { type: "option" }, showTurns: 4, press: "option" },
      look("panel-runs-section", "bothRuns"),
    ],
  },
  {
    number: 7,
    parts: [
      { target: "panel-parameters", text: "openParameters", completes: open("parameters") },
      look("panel-parameters-section", "parameters"),
    ],
  },
  {
    number: 8,
    parts: [
      { target: "reply", text: "reportReply", completes: { type: "reply" }, showTurns: 5, press: "reportReply" },
      look("answer", "reportWritten"),
      { target: "panel-report", text: "openReport", completes: open("report") },
      look("practice-report", "downloads"),
    ],
  },
  {
    number: 9,
    parts: [
      { target: "tab-profile", text: "openProfile", completes: { type: "tab", tab: "profile" } },
      look("panel-profile", "profile"),
    ],
  },
  {
    number: 10,
    parts: [{ target: "centre", text: "finish", completes: { type: "finish" } }],
  },
];

/** The step whose first press is the reply that runs: a recording's questions are answered at its start. */
const RUN_STEP = 4;

/**
 * The steps for a recording with `questions` replies between the data and the run: at the start of step 4, one press
 * per question, each showing its turn; every turn after them shows that many turns later. The steps keep their
 * numbers, so the step events do not change.
 */
export function stepsFor(questions: number): Step[] {
  const question = (i: number): Part => ({ target: "reply", text: "question", completes: { type: "reply" }, showTurns: 3 + i, press: { question: i } });
  return BASE.map((step) => {
    if (step.number < RUN_STEP) return step;
    const parts = step.parts.map((part) => (part.showTurns === undefined ? part : { ...part, showTurns: part.showTurns + questions }));
    return { ...step, parts: step.number === RUN_STEP ? [...Array.from({ length: questions }, (_, i) => question(i)), ...parts] : parts };
  });
}

/** The steps of a recording with no question before the run, as the English one is. */
export const STEPS: Step[] = stepsFor(0);

/** The chip text a part presses, from the recording it plays. */
export function pressText(recording: Recording, press: Press): string {
  return typeof press === "string" ? recording.press[press] : (recording.press.questions?.[press.question] ?? "");
}

/** The targets that live in the Dashboard, hidden behind its button below 1024 px. */
export const DASHBOARD_TARGETS: ReadonlySet<Target> = new Set<Target>([
  "panel-scenario", "panel-scenario-section", "panel-data", "panel-data-section", "panel-parameters", "panel-parameters-section", "panel-runs", "panel-runs-section",
  "panel-report", "practice-report", "view-incidence", "chart", "tab-profile", "panel-profile",
]);

type Cards = Catalogue["tutorial"]["cards"];
/** The cards that name a part of the screen, each with that part's label from the same catalogue, in the order the entry takes them. */
type Labels = { [K in CardText as Cards[K] extends string ? never : K]: (t: Catalogue) => Cards[K] extends (...args: infer A) => string ? A : never };

/**
 * Where each card that names a part of the screen finds its label: the entry the screen itself shows it by, so that a card
 * names a button by the words on the button, in every language and after a reader changes the label.
 */
export const CARD_LABELS: Labels = {
  dashboard: (t) => [t.header.dashboard, t.dashboard.tabs.profile],
  dashboardFolded: (t) => [t.header.dashboard, t.dashboard.tabs.profile],
  openScenario: (t) => [t.header.dashboard, t.dashboard.sections.scenario],
  openData: (t) => [t.dashboard.sections.data],
  openRuns: (t) => [t.header.dashboard, t.dashboard.sections.runs],
  incidence: (t) => [t.charts.views.incidence],
  openParameters: (t) => [t.dashboard.sections.parameters],
  openReport: (t) => [t.header.dashboard, t.dashboard.sections.report],
  downloads: (t) => [t.tutorial.buttons.next],
  openProfile: (t) => [t.dashboard.tabs.profile],
  finish: (t) => [t.header.dashboard],
  openDashboard: (t) => [t.header.dashboard],
};

/** A card's text in the language of `t`, with the labels of the parts of the screen it names. */
export function cardText(t: Catalogue, key: CardText): string {
  const entry: string | ((...labels: string[]) => string) = t.tutorial.cards[key];
  return typeof entry === "string" ? entry : entry(...CARD_LABELS[key as keyof Labels](t));
}

/** What the practice report route answers for a format it does not have: in English, as the tutorial's page is for now. */
export const PRACTICE_REPORT_NOT_FOUND = { code: "not_found", message: en.tutorial.reportNotFound };

/** The part as the card shows it: a tour card whose column is folded away points at the button that opens it. */
export function shownPart(part: Part, columns: { listFolded: boolean; dashboardFolded: boolean }): Part {
  const folded = part.folded;
  if (!folded) return part;
  const hidden = folded.column === "list" ? columns.listFolded : columns.dashboardFolded;
  return hidden ? { ...part, target: folded.target, text: folded.text } : part;
}
