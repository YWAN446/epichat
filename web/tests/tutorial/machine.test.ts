import { describe, expect, it } from "vitest";

import { en } from "@/lib/i18n/catalogue/en";
import { INITIAL, advance, completedStep, currentPart, restore, restoreAtStepStart, skip, skipPart, type TutorialState } from "@/lib/tutorial/machine";
import { DASHBOARD_TARGETS, STEPS, cardText, isLook, shownPart, stepsFor, type Part, type Step, type TutorialAction } from "@/lib/tutorial/steps";

/** The completing action of every part of `steps`, in order. */
const walkOf = (steps: Step[]): TutorialAction[] => steps.flatMap((step) => step.parts.map((part) => part.completes));
const WALK = walkOf(STEPS);
const runIn = (steps: Step[], actions: TutorialAction[], narrow = false): TutorialState => actions.reduce((state, action) => advance(steps, state, action, narrow), INITIAL);
const run = (actions: TutorialAction[], narrow = false) => runIn(STEPS, actions, narrow);
/** How many parts of `steps` come before a step's part. */
const beforeIn = (steps: Step[], step: number, part = 0) => steps.slice(0, step).reduce((sum, s) => sum + s.parts.length, 0) + part;
const before = (step: number, part = 0) => beforeIn(STEPS, step, part);
/** The state on arriving at a step's part, every earlier part done. */
const atIn = (steps: Step[], step: number, part = 0, narrow = false) => runIn(steps, walkOf(steps).slice(0, beforeIn(steps, step, part)), narrow);
const at = (step: number, part = 0, narrow = false) => atIn(STEPS, step, part, narrow);
const openSection = (section: "scenario" | "data"): TutorialAction => ({ type: "section", section, open: true });

/**
 * What pressing the target of the card sends, as the practice screen sends it: a section's button asks for the
 * opposite of what the section shows (Section's onToggle), every other target sends the card's own action.
 */
const pressing = (state: TutorialState, part: Part): TutorialAction =>
  part.completes.type === "section" ? { type: "section", section: part.completes.section, open: !state.open[part.completes.section] } : part.completes;

/** Pressing what each card points at, from `state` to the next step: where it ends, the steps completed on the way, and whether a press did nothing. */
function pressThroughStep(steps: Step[], state: TutorialState, narrow = false) {
  const completed: number[] = [];
  let now = state;
  for (let i = 0; i < 30 && now.step === state.step && !now.finished; i++) {
    const next = advance(steps, now, pressing(now, currentPart(steps, now, narrow)), narrow);
    if (next === now) return { state: now, completed, stuck: true };
    const step = completedStep(steps, now, next);
    if (step !== null) completed.push(step);
    now = next;
  }
  return { state: now, completed, stuck: false };
}

describe("the tutorial's steps", () => {
  it("are numbered 0 to 10: a tour of the screen first, then a look after every press (polish spec)", () => {
    expect(STEPS.map((s) => s.number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(STEPS.map((s) => s.parts.map((p) => p.target))).toEqual([
      ["centre", "column-list", "column-conversation", "column-dashboard"],
      ["example", "answer"],
      ["panel-scenario", "panel-scenario-section"],
      ["reply", "answer", "panel-data", "panel-data-section"],
      ["reply", "answer", "panel-runs", "panel-runs-section"],
      ["view-incidence", "chart"],
      ["option", "panel-runs-section"],
      ["panel-parameters", "panel-parameters-section"],
      ["reply", "answer", "panel-report", "practice-report"],
      ["tab-profile", "panel-profile"],
      ["centre"],
    ]);
    expect(cardText(en, STEPS[0].parts[0].text)).toContain("A 5-minute practice run.");
    expect(cardText(en, STEPS[0].parts[0].text)).toContain("Nothing here is sent or saved.");
    expect(STEPS.flatMap((s) => s.parts).map((p) => p.press).filter(Boolean)).toEqual(["example", "dataReply", "runReply", "option", "reportReply"]);
  });

  it("follow every press with a look that waits for Next", () => {
    for (const step of STEPS.slice(1, 10)) {
      step.parts.forEach((part, index) => {
        if (isLook(part)) return;
        expect(step.parts[index + 1], `step ${step.number} part ${index}`).toBeDefined();
        expect(isLook(step.parts[index + 1])).toBe(true);
      });
    }
    expect(STEPS[0].parts.slice(1).every(isLook)).toBe(true);
    for (const target of ["panel-scenario-section", "panel-data-section", "panel-runs-section", "panel-parameters-section", "chart", "panel-profile", "practice-report"] as const) expect(DASHBOARD_TARGETS.has(target)).toBe(true);
    for (const target of ["answer", "column-list", "column-conversation", "column-dashboard"] as const) expect(DASHBOARD_TARGETS.has(target)).toBe(false);
  });

  it("point the tour at the button that opens a column that is folded away", () => {
    const [, list, conversation, dashboard] = STEPS[0].parts;
    const open = { listFolded: false, dashboardFolded: false };
    expect(shownPart(list, open)).toBe(list);
    expect(shownPart(list, { ...open, listFolded: true })).toMatchObject({ target: "menu-button", completes: { type: "next" } });
    expect(cardText(en, shownPart(list, { ...open, listFolded: true }).text)).toMatch(/^Behind this button: /);
    expect(shownPart(dashboard, { ...open, dashboardFolded: true })).toMatchObject({ target: "dashboard-button", completes: { type: "next" } });
    expect(cardText(en, shownPart(dashboard, { ...open, dashboardFolded: true }).text)).toMatch(/^Behind this button: /);
    expect(shownPart(conversation, { listFolded: true, dashboardFolded: true })).toBe(conversation);
  });
});

describe("the tutorial's steps for a recording with questions before the run", () => {
  it("are today's for a recording with none, part for part", () => {
    expect(stepsFor(0)).toEqual(STEPS);
    expect(STEPS.flatMap((s) => s.parts).filter((p) => p.press !== undefined)).toEqual([
      { target: "example", text: "example", completes: { type: "example" }, showTurns: 1, press: "example" },
      { target: "reply", text: "dataReply", completes: { type: "reply" }, showTurns: 2, press: "dataReply" },
      { target: "reply", text: "runReply", completes: { type: "reply" }, showTurns: 3, press: "runReply" },
      { target: "option", text: "option", completes: { type: "option" }, showTurns: 4, press: "option" },
      { target: "reply", text: "reportReply", completes: { type: "reply" }, showTurns: 5, press: "reportReply" },
    ]);
  });

  it("press each question's reply at the start of step 4, and show every later turn that many turns later", () => {
    const steps = stepsFor(2);
    expect(steps.map((s) => s.number)).toEqual(STEPS.map((s) => s.number));
    expect(steps[4].parts.slice(0, 2)).toEqual([
      { target: "reply", text: "question", completes: { type: "reply" }, showTurns: 3, press: { question: 0 } },
      { target: "reply", text: "question", completes: { type: "reply" }, showTurns: 4, press: { question: 1 } },
    ]);
    const raised = (n: number) => STEPS[n].parts.map((p) => (n >= 4 && p.showTurns !== undefined ? { ...p, showTurns: p.showTurns + 2 } : p));
    for (const step of steps) expect(step.parts.slice(step.number === 4 ? 2 : 0), `step ${step.number}`).toEqual(raised(step.number));
    expect(steps.flatMap((s) => s.parts).map((p) => p.showTurns).filter((n) => n !== undefined)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(steps.flatMap((s) => s.parts).map((p) => p.press).filter((p) => p !== undefined)).toEqual(["example", "dataReply", { question: 0 }, { question: 1 }, "runReply", "option", "reportReply"]);
    expect(stepsFor(1)[4].parts.map((p) => p.text)).toEqual(["question", ...STEPS[4].parts.map((p) => p.text)]);
  });

  it("walk from start to finish by doing every part, each step completed once", () => {
    for (const questions of [1, 2]) {
      const steps = stepsFor(questions);
      let state = INITIAL;
      const completed: number[] = [];
      for (const action of walkOf(steps)) {
        const next = advance(steps, state, action, false);
        expect(next).not.toBe(state);
        const step = completedStep(steps, state, next);
        if (step !== null) completed.push(step);
        state = next;
      }
      expect(state.finished).toBe(true);
      expect(completed).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(state.turnsShown).toBe(5 + questions);
      expect({ ...state, turnsShown: 5 }).toEqual(run(WALK));
    }
  });

  it("Skip step on step 4 passes every question and the run", () => {
    for (const questions of [1, 2]) {
      const steps = stepsFor(questions);
      const start = atIn(steps, 4);
      expect(start.turnsShown).toBe(2);
      const skipped = skip(steps, start, false);
      expect(skipped).toEqual(atIn(steps, 5));
      expect(skipped).toMatchObject({ step: 5, part: 0, turnsShown: 3 + questions, open: { runs: true } });
      expect(completedStep(steps, start, skipped)).toBe(4);
      expect(skip(steps, atIn(steps, 4, 1), false)).toEqual(atIn(steps, 5)); // after the first question too
      // a narrow screen: the Dashboard button is pressed for the participant on the way
      let narrow = INITIAL;
      for (let i = 0; i < 20 && narrow.step < 4; i++) narrow = skip(steps, narrow, true);
      expect(narrow).toMatchObject({ step: 4, part: 0, turnsShown: 2 });
      expect(skip(steps, narrow, true)).toMatchObject({ step: 5, part: 0, turnsShown: 3 + questions, open: { runs: true } });
    }
  });

  it("read a state saved while another recording played at the first card of its step, with the turns shown before that step", () => {
    const es = stepsFor(1);
    // step 6 of the English recording: three turns at its first card, four once the option is pressed; the run is the fourth turn of a recording with a question
    for (const part of [0, 1]) {
      const saved = JSON.parse(JSON.stringify(at(6, part))) as TutorialState;
      expect(saved.turnsShown).toBe(3 + part);
      expect(restoreAtStepStart(es, saved)).toEqual({ ...saved, part: 0, turnsShown: 4 });
      expect(restoreAtStepStart(es, saved)).toEqual(atIn(es, 6));
    }
    // the other way: in the middle of two questions, back to a recording with none
    const twice = atIn(stepsFor(2), 4, 2);
    expect(twice.turnsShown).toBe(4);
    expect(restoreAtStepStart(STEPS, twice)).toEqual(at(4));
    // as saved: the sections, the view, the tab
    const later = { ...at(9, 1), view: "deaths" as const };
    expect(restoreAtStepStart(es, later)).toEqual({ ...later, part: 0, turnsShown: 6 });
    const saved = at(6, 1);
    const bad: unknown[] = [null, "x", {}, { ...saved, step: 11 }, { ...saved, open: { scenario: "yes" } }, { ...saved, view: "everything" }, { ...saved, tab: "elsewhere" }, { ...saved, finished: "no" }];
    for (const value of bad) expect(restoreAtStepStart(es, value)).toBeNull();
  });

  it("keep the Dashboard's sheet as saved where the step starts in the Dashboard, and close it where the step starts in the conversation", () => {
    let state = INITIAL;
    // on a narrow screen, the look at a Dashboard section with the sheet open (its Dashboard button pressed)
    const narrowAt = (step: number, part: number) => {
      for (let i = 0; i < 200 && !(state.step === step && state.part === part && state.sheetOpen); i++) state = skipPart(STEPS, state, true);
      return state;
    };
    const runsLook = narrowAt(6, 1);
    expect(runsLook.sheetOpen).toBe(true);
    expect(restoreAtStepStart(stepsFor(1), runsLook)).toMatchObject({ step: 6, part: 0, sheetOpen: false }); // the option is in the conversation
    const parametersLook = narrowAt(7, 1);
    expect(parametersLook.sheetOpen).toBe(true);
    expect(restoreAtStepStart(stepsFor(1), parametersLook)).toMatchObject({ step: 7, part: 0, sheetOpen: true, open: { parameters: false } });
  });

  it("let the cards of a step read back under another recording be done by pressing what they point at: the sections the step opens are closed again", () => {
    // the five steps that open a section, each read back from the look after that press, both ways between a recording with no question and one with one
    const SECTION_STEPS = [[2, "scenario"], [3, "data"], [4, "runs"], [7, "parameters"], [8, "report"]] as const;
    for (const [from, to] of [[STEPS, stepsFor(1)], [stepsFor(1), STEPS]]) {
      for (const [step, section] of SECTION_STEPS) {
        const part = from[step].parts.findIndex((p) => p.completes.type === "section") + 1;
        const saved = atIn(from, step, part);
        expect(saved.open[section], `step ${step}`).toBe(true);
        const restored = restoreAtStepStart(to, saved)!;
        expect(restored).toMatchObject({ step, part: 0 });
        expect(restored.open).toEqual({ ...saved.open, [section]: false }); // the sections earlier steps opened stay open
        const done = pressThroughStep(to, restored);
        expect(done.stuck, `step ${step}`).toBe(false);
        expect(done.completed).toEqual([step]);
        expect(done.state).toEqual(atIn(to, step + 1));
      }
    }
  });

  it("on a narrow screen too, with the Dashboard button pressed where a section is behind it", () => {
    for (const [step, section] of [[2, "scenario"], [3, "data"], [4, "runs"], [7, "parameters"], [8, "report"]] as const) {
      let saved = INITIAL;
      const part = STEPS[step].parts.findIndex((p) => p.completes.type === "section") + 1;
      for (let i = 0; i < 200 && !(saved.step === step && saved.part === part && saved.sheetOpen); i++) saved = skipPart(STEPS, saved, true);
      expect(saved).toMatchObject({ step, part, sheetOpen: true, open: { [section]: true } });
      const restored = restoreAtStepStart(stepsFor(1), saved)!;
      expect(restored.open[section]).toBe(false);
      const done = pressThroughStep(stepsFor(1), restored, true);
      expect(done.stuck, `step ${step}`).toBe(false);
      expect(done.completed).toEqual([step]);
    }
  });

  it("keep the chart's view and the tab as saved, whose buttons send their press again", () => {
    const es = stepsFor(1);
    for (const [step, kept] of [[5, { view: "incidence" }], [9, { tab: "profile" }]] as const) {
      const saved = at(step, 1);
      expect(saved).toMatchObject(kept);
      const restored = restoreAtStepStart(es, saved)!;
      expect(restored).toMatchObject({ step, part: 0, ...kept });
      const done = pressThroughStep(es, restored);
      expect(done.stuck, `step ${step}`).toBe(false);
      expect(done.completed).toEqual([step]);
      expect(done.state).toEqual(atIn(es, step + 1));
    }
  });
});

describe("the tutorial's state machine", () => {
  it("starts with nothing shown and every section closed", () => {
    expect(INITIAL).toEqual({ step: 0, part: 0, turnsShown: 0, open: { scenario: false, data: false, parameters: false, runs: false, report: false, activity: false }, view: "infected", tab: "details", sheetOpen: false, finished: false });
  });

  it("walks from start to finish when every step is done", () => {
    const end = run(WALK);
    expect(end.finished).toBe(true);
    expect(end.step).toBe(10);
    expect(end.open).toEqual({ scenario: true, data: true, runs: true, parameters: true, report: true, activity: false });
    expect(end.view).toBe("incidence");
    expect(end.tab).toBe("profile");
    expect(end.turnsShown).toBe(5);
  });

  it("reaches the same end when every step is skipped", () => {
    let state = INITIAL;
    for (let i = 0; i < 80 && !state.finished; i++) state = skip(STEPS, state, false);
    expect(state).toEqual(run(WALK));
  });

  it("reaches the end on a narrow screen too, by doing or by skipping", () => {
    let state = INITIAL;
    for (let i = 0; i < 120 && !state.finished; i++) state = skip(STEPS, state, true);
    expect(state.finished).toBe(true);
    expect({ ...state, sheetOpen: false }).toEqual({ ...run(WALK), sheetOpen: false });
  });

  it("shows more of the recording only as steps complete, never less", () => {
    expect(at(1).turnsShown).toBe(0);
    expect(at(1, 1).turnsShown).toBe(1);
    expect(at(3).turnsShown).toBe(1);
    expect(at(3, 1).turnsShown).toBe(2);
    expect(at(4, 1).turnsShown).toBe(3);
    expect(at(6, 1).turnsShown).toBe(4);
    expect(at(8, 1).turnsShown).toBe(5);
    const shown = WALK.map((_, i) => run(WALK.slice(0, i + 1)).turnsShown);
    expect([...shown].sort((a, b) => a - b)).toEqual(shown);
  });

  it("lands on the look after a press that was done", () => {
    const atScenario = at(2);
    const done = advance(STEPS, atScenario, openSection("scenario"), false);
    expect(done).toMatchObject({ step: 2, part: 1 });
    expect(currentPart(STEPS, done, false)).toMatchObject({ target: "panel-scenario-section", completes: { type: "next" } });
    expect(skipPart(STEPS, atScenario, false)).toEqual(done); // a target that is missing gives up one card only
    expect(advance(STEPS, done, { type: "next" }, false)).toMatchObject({ step: 3, part: 0 });
  });

  it("Skip step goes straight to the next step, with everything the step would have shown", () => {
    expect(skip(STEPS, at(2), false)).toEqual(at(3));
    expect(skip(STEPS, at(3), false)).toEqual(at(4)); // both presses of the step and their looks
    expect(skip(STEPS, at(3, 2), false)).toEqual(at(4));
    expect(skip(STEPS, at(9), false)).toMatchObject({ step: 10, part: 0, tab: "profile", finished: false });
    // A narrow screen: the Dashboard button is pressed for the participant too, and the sheet is closed for the next reply.
    const narrowThree = skip(STEPS, at(2, 0, true), true);
    expect(narrowThree).toEqual(at(3));
    expect(skip(STEPS, narrowThree, true)).toEqual(at(4));
    expect(skip(STEPS, at(3), false)).toMatchObject({ turnsShown: 2, open: { scenario: true, data: true } });
    const end = run(WALK);
    expect(skip(STEPS, end, false)).toBe(end);
  });

  it("ignores a press that is not the current step's action", () => {
    const atData = at(3, 2); // open Data
    expect(currentPart(STEPS, atData, false).target).toBe("panel-data");
    const strays: TutorialAction[] = [{ type: "reply" }, { type: "example" }, { type: "section", section: "runs", open: true }, { type: "section", section: "data", open: false }, { type: "view", view: "deaths" }, { type: "start" }, { type: "dashboard" }, { type: "next" }, { type: "finish" }];
    for (const stray of strays) expect(advance(STEPS, atData, stray, false)).toBe(atData);
    const done = advance(STEPS, atData, openSection("data"), false);
    expect(done).toMatchObject({ step: 3, part: 3 });
    expect(advance(STEPS, done, openSection("data"), false)).toBe(done); // a double press
    const end = run(WALK);
    expect(advance(STEPS, end, { type: "finish" }, false)).toBe(end);
  });

  it("on a narrow screen asks for the Dashboard button first, and closes the sheet for the conversation", () => {
    const atScenario = at(2, 0, true);
    expect(currentPart(STEPS, atScenario, true)).toMatchObject({ target: "dashboard-button", text: "openDashboard" });
    expect(cardText(en, currentPart(STEPS, atScenario, true).text)).toBe("Press Dashboard to open it.");
    expect(currentPart(STEPS, atScenario, false).target).toBe("panel-scenario"); // the window was widened: no extra part
    expect(advance(STEPS, atScenario, openSection("scenario"), true)).toBe(atScenario); // the section is behind the sheet
    const opened = advance(STEPS, atScenario, { type: "dashboard" }, true);
    expect(opened.sheetOpen).toBe(true);
    expect(opened.step).toBe(2);
    expect(currentPart(STEPS, opened, true).target).toBe("panel-scenario");
    const looking = advance(STEPS, opened, openSection("scenario"), true);
    expect(looking.sheetOpen).toBe(true); // the look is at the section, still in the sheet
    expect(currentPart(STEPS, looking, true).target).toBe("panel-scenario-section");
    const atReply = advance(STEPS, looking, { type: "next" }, true);
    expect(atReply.sheetOpen).toBe(false); // step 3 starts with a reply, in the conversation
    expect(currentPart(STEPS, atReply, true).target).toBe("reply");
    const atAnswer = advance(STEPS, atReply, { type: "reply" }, true);
    expect(currentPart(STEPS, atAnswer, true).target).toBe("answer");
    const atData = advance(STEPS, atAnswer, { type: "next" }, true);
    expect(currentPart(STEPS, atData, true).target).toBe("dashboard-button"); // Data is behind the button again
  });

  it("during the tour never asks a narrow screen to open the Dashboard", () => {
    for (const part of [1, 2, 3]) expect(currentPart(STEPS, at(0, part, true), true).target).not.toBe("dashboard-button");
  });

  it("when the window narrows in the middle of a Dashboard step, asks for the Dashboard button", () => {
    const wide = at(3, 2);
    expect(currentPart(STEPS, wide, false).target).toBe("panel-data");
    expect(currentPart(STEPS, wide, true).target).toBe("dashboard-button");
  });

  it("names the step that was just completed, once per step", () => {
    const start = at(4);
    let state = start;
    for (let part = 0; part < STEPS[4].parts.length - 1; part++) {
      const next = advance(STEPS, state, WALK[before(4, part)], false);
      expect(completedStep(STEPS, state, next)).toBeNull();
      state = next;
    }
    expect(completedStep(STEPS, state, advance(STEPS, state, { type: "next" }, false))).toBe(4);
    expect(completedStep(STEPS, INITIAL, advance(STEPS, INITIAL, { type: "start" }, false))).toBeNull(); // the tour is still part of step 0
    const tourEnd = at(0, 3);
    expect(completedStep(STEPS, tourEnd, advance(STEPS, tourEnd, { type: "next" }, false))).toBe(0);
    const last = at(10);
    expect(completedStep(STEPS, last, advance(STEPS, last, { type: "finish" }, false))).toBe(10);
    expect(completedStep(STEPS, start, start)).toBeNull();
  });

  it("restores a saved state and refuses anything else", () => {
    const state = at(4);
    expect(restore(STEPS, JSON.parse(JSON.stringify(state)))).toEqual(state);
    const bad: unknown[] = [null, "x", {}, { ...state, step: 11 }, { ...state, step: 2, part: 5 }, { ...state, open: { scenario: "yes" } }, { ...state, view: "everything" }, { ...state, turnsShown: -1 }, { ...state, turnsShown: 99 }, { ...state, tab: "elsewhere" }];
    for (const value of bad) expect(restore(STEPS, value)).toBeNull();
  });
});
