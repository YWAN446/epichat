/**
 * Where the tutorial is and what the practice screen shows. Pure: the page feeds it what the participant did, and the
 * steps of the recording it plays (stepsFor).
 */
import type { DetailsSection } from "@/components/panel/DetailsPanel";
import type { PanelTab } from "@/components/panel/PanelTabs";
import type { ChartView } from "@/lib/client/chart";
import { CHART_VIEWS } from "@/lib/enums";
import { DASHBOARD_TARGETS, type Part, type Step, type TutorialAction } from "./steps";

export type TutorialState = {
  step: number;
  part: number;
  /** How many turns of the recording are on show. */
  turnsShown: number;
  open: Record<DetailsSection, boolean>;
  view: ChartView;
  tab: PanelTab;
  /** Below 1024 px: the Dashboard's sheet is open. */
  sheetOpen: boolean;
  finished: boolean;
};

const SECTIONS: DetailsSection[] = ["scenario", "data", "parameters", "runs", "report", "activity"];

export const INITIAL: TutorialState = {
  step: 0,
  part: 0,
  turnsShown: 0,
  open: { scenario: false, data: false, parameters: false, runs: false, report: false, activity: false },
  view: "infected",
  tab: "details",
  sheetOpen: false,
  finished: false,
};

/** On a narrow screen a Dashboard target is behind the Dashboard button until the sheet is open. */
const OPEN_DASHBOARD: Part = { target: "dashboard-button", text: "openDashboard", completes: { type: "dashboard" } };

function ownPart(steps: Step[], state: TutorialState): Part {
  return steps[state.step].parts[state.part];
}

/** The most turns that the parts of `steps` show: all of them, or those before a step when `before` is given. */
function turnsShownBy(steps: Step[], before = steps.length): number {
  return Math.max(0, ...steps.slice(0, before).flatMap((step) => step.parts.map((part) => part.showTurns ?? 0)));
}

/** What the card shows now. */
export function currentPart(steps: Step[], state: TutorialState, narrow: boolean): Part {
  const part = ownPart(steps, state);
  return narrow && !state.sheetOpen && DASHBOARD_TARGETS.has(part.target) ? OPEN_DASHBOARD : part;
}

function same(a: TutorialAction, b: TutorialAction): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "section" && b.type === "section") return a.section === b.section && a.open === b.open;
  if (a.type === "view" && b.type === "view") return a.view === b.view;
  if (a.type === "tab" && b.type === "tab") return a.tab === b.tab;
  return true;
}

/** The state after something the participant did; the same object when it was not the current part's action. */
export function advance(steps: Step[], state: TutorialState, action: TutorialAction, narrow: boolean): TutorialState {
  if (state.finished) return state;
  const part = currentPart(steps, state, narrow);
  if (!same(action, part.completes)) return state;
  if (part === OPEN_DASHBOARD) return { ...state, sheetOpen: true };

  const next: TutorialState = { ...state };
  if (action.type === "section") next.open = { ...state.open, [action.section]: true };
  if (action.type === "view") next.view = action.view;
  if (action.type === "tab") next.tab = action.tab;
  if (part.showTurns !== undefined) next.turnsShown = Math.max(state.turnsShown, part.showTurns);

  if (state.part + 1 < steps[state.step].parts.length) next.part = state.part + 1;
  else if (state.step + 1 < steps.length) {
    next.step = state.step + 1;
    next.part = 0;
  } else next.finished = true;

  // The next card points at the conversation: the sheet would cover it.
  if (!DASHBOARD_TARGETS.has(ownPart(steps, next).target)) next.sheetOpen = false;
  return next;
}

/** The current card's own action, applied for the participant: for a card whose target is not on the screen. */
export function skipPart(steps: Step[], state: TutorialState, narrow: boolean): TutorialState {
  return advance(steps, state, currentPart(steps, state, narrow).completes, narrow);
}

/** Skip step: everything left in the step is applied for the participant, and the next step's first card follows. */
export function skip(steps: Step[], state: TutorialState, narrow: boolean): TutorialState {
  let next = state;
  // Each pass completes a part, or opens the Dashboard's sheet on a narrow screen: at most two passes per part.
  for (let pass = 0; pass <= 2 * steps[state.step].parts.length && next.step === state.step && !next.finished; pass++) next = skipPart(steps, next, narrow);
  return next;
}

/** The number of the step that a change just completed, for the log; null when the step is still going. */
export function completedStep(steps: Step[], before: TutorialState, after: TutorialState): number | null {
  if (after.step > before.step || (after.finished && !before.finished)) return steps[before.step].number;
  return null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isCount = (value: unknown, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;

/** A state read back from the browser's storage; null unless it is one this machine could have produced with `steps`. */
export function restore(steps: Step[], saved: unknown): TutorialState | null {
  if (!isRecord(saved) || !isRecord(saved.open)) return null;
  const { step, part, turnsShown, open, view, tab, sheetOpen, finished } = saved;
  if (!isCount(step, steps.length - 1) || !isCount(part, steps[step].parts.length - 1) || !isCount(turnsShown, turnsShownBy(steps))) return null;
  if (!SECTIONS.every((section) => typeof open[section] === "boolean")) return null;
  if (typeof view !== "string" || !(CHART_VIEWS as readonly string[]).includes(view)) return null;
  if (tab !== "details" && tab !== "profile") return null;
  if (typeof sheetOpen !== "boolean" || typeof finished !== "boolean") return null;
  return {
    step,
    part,
    turnsShown,
    open: Object.fromEntries(SECTIONS.map((section) => [section, open[section]])) as Record<DetailsSection, boolean>,
    view: view as ChartView,
    tab,
    sheetOpen,
    finished,
  };
}

/**
 * A state saved while another recording played (another language, or another number of questions), read back with
 * `steps`: at the first card of the same step, with the turns `steps` show before that step. The sections that step's
 * own cards open are closed again, so that its cards can open them: a section's button asks to close an open one,
 * which no card waits for. The other sections, the view, the tab and the sheet are as saved, but the sheet is closed
 * when that first card points at the conversation, as `advance` closes it. Null unless the rest is a state this
 * machine could have produced.
 */
export function restoreAtStepStart(steps: Step[], saved: unknown): TutorialState | null {
  if (!isRecord(saved) || !isCount(saved.step, steps.length - 1)) return null;
  const state = restore(steps, { ...saved, part: 0, turnsShown: turnsShownBy(steps, saved.step) });
  if (!state) return null;
  const opensHere = steps[state.step].parts.flatMap((part) => (part.completes.type === "section" ? [part.completes.section] : []));
  return {
    ...state,
    open: { ...state.open, ...Object.fromEntries(opensHere.map((section) => [section, false])) },
    sheetOpen: state.sheetOpen && DASHBOARD_TARGETS.has(ownPart(steps, state).target),
  };
}
