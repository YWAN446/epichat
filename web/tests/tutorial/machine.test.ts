import { describe, expect, it } from "vitest";

import { en } from "@/lib/i18n/catalogue/en";
import { INITIAL, advance, completedStep, currentPart, restore, skip, skipPart, type TutorialState } from "@/lib/tutorial/machine";
import { DASHBOARD_TARGETS, STEPS, cardText, isLook, shownPart, type TutorialAction } from "@/lib/tutorial/steps";

/** The completing action of every part, in order. */
const WALK: TutorialAction[] = STEPS.flatMap((step) => step.parts.map((part) => part.completes));
const run = (actions: TutorialAction[], narrow = false): TutorialState => actions.reduce((state, action) => advance(state, action, narrow), INITIAL);
/** How many parts come before a step's part. */
const before = (step: number, part = 0) => STEPS.slice(0, step).reduce((sum, s) => sum + s.parts.length, 0) + part;
/** The state on arriving at a step's part, every earlier part done. */
const at = (step: number, part = 0, narrow = false) => run(WALK.slice(0, before(step, part)), narrow);
const openSection = (section: "scenario" | "data"): TutorialAction => ({ type: "section", section, open: true });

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
    for (let i = 0; i < 80 && !state.finished; i++) state = skip(state, false);
    expect(state).toEqual(run(WALK));
  });

  it("reaches the end on a narrow screen too, by doing or by skipping", () => {
    let state = INITIAL;
    for (let i = 0; i < 120 && !state.finished; i++) state = skip(state, true);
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
    const done = advance(atScenario, openSection("scenario"), false);
    expect(done).toMatchObject({ step: 2, part: 1 });
    expect(currentPart(done, false)).toMatchObject({ target: "panel-scenario-section", completes: { type: "next" } });
    expect(skipPart(atScenario, false)).toEqual(done); // a target that is missing gives up one card only
    expect(advance(done, { type: "next" }, false)).toMatchObject({ step: 3, part: 0 });
  });

  it("Skip step goes straight to the next step, with everything the step would have shown", () => {
    expect(skip(at(2), false)).toEqual(at(3));
    expect(skip(at(3), false)).toEqual(at(4)); // both presses of the step and their looks
    expect(skip(at(3, 2), false)).toEqual(at(4));
    expect(skip(at(9), false)).toMatchObject({ step: 10, part: 0, tab: "profile", finished: false });
    // A narrow screen: the Dashboard button is pressed for the participant too, and the sheet is closed for the next reply.
    const narrowThree = skip(at(2, 0, true), true);
    expect(narrowThree).toEqual(at(3));
    expect(skip(narrowThree, true)).toEqual(at(4));
    expect(skip(at(3), false)).toMatchObject({ turnsShown: 2, open: { scenario: true, data: true } });
    const end = run(WALK);
    expect(skip(end, false)).toBe(end);
  });

  it("ignores a press that is not the current step's action", () => {
    const atData = at(3, 2); // open Data
    expect(currentPart(atData, false).target).toBe("panel-data");
    const strays: TutorialAction[] = [{ type: "reply" }, { type: "example" }, { type: "section", section: "runs", open: true }, { type: "section", section: "data", open: false }, { type: "view", view: "deaths" }, { type: "start" }, { type: "dashboard" }, { type: "next" }, { type: "finish" }];
    for (const stray of strays) expect(advance(atData, stray, false)).toBe(atData);
    const done = advance(atData, openSection("data"), false);
    expect(done).toMatchObject({ step: 3, part: 3 });
    expect(advance(done, openSection("data"), false)).toBe(done); // a double press
    const end = run(WALK);
    expect(advance(end, { type: "finish" }, false)).toBe(end);
  });

  it("on a narrow screen asks for the Dashboard button first, and closes the sheet for the conversation", () => {
    const atScenario = at(2, 0, true);
    expect(currentPart(atScenario, true)).toMatchObject({ target: "dashboard-button", text: "openDashboard" });
    expect(cardText(en, currentPart(atScenario, true).text)).toBe("Press Dashboard to open it.");
    expect(currentPart(atScenario, false).target).toBe("panel-scenario"); // the window was widened: no extra part
    expect(advance(atScenario, openSection("scenario"), true)).toBe(atScenario); // the section is behind the sheet
    const opened = advance(atScenario, { type: "dashboard" }, true);
    expect(opened.sheetOpen).toBe(true);
    expect(opened.step).toBe(2);
    expect(currentPart(opened, true).target).toBe("panel-scenario");
    const looking = advance(opened, openSection("scenario"), true);
    expect(looking.sheetOpen).toBe(true); // the look is at the section, still in the sheet
    expect(currentPart(looking, true).target).toBe("panel-scenario-section");
    const atReply = advance(looking, { type: "next" }, true);
    expect(atReply.sheetOpen).toBe(false); // step 3 starts with a reply, in the conversation
    expect(currentPart(atReply, true).target).toBe("reply");
    const atAnswer = advance(atReply, { type: "reply" }, true);
    expect(currentPart(atAnswer, true).target).toBe("answer");
    const atData = advance(atAnswer, { type: "next" }, true);
    expect(currentPart(atData, true).target).toBe("dashboard-button"); // Data is behind the button again
  });

  it("during the tour never asks a narrow screen to open the Dashboard", () => {
    for (const part of [1, 2, 3]) expect(currentPart(at(0, part, true), true).target).not.toBe("dashboard-button");
  });

  it("when the window narrows in the middle of a Dashboard step, asks for the Dashboard button", () => {
    const wide = at(3, 2);
    expect(currentPart(wide, false).target).toBe("panel-data");
    expect(currentPart(wide, true).target).toBe("dashboard-button");
  });

  it("names the step that was just completed, once per step", () => {
    const start = at(4);
    let state = start;
    for (let part = 0; part < STEPS[4].parts.length - 1; part++) {
      const next = advance(state, WALK[before(4, part)], false);
      expect(completedStep(state, next)).toBeNull();
      state = next;
    }
    expect(completedStep(state, advance(state, { type: "next" }, false))).toBe(4);
    expect(completedStep(INITIAL, advance(INITIAL, { type: "start" }, false))).toBeNull(); // the tour is still part of step 0
    const tourEnd = at(0, 3);
    expect(completedStep(tourEnd, advance(tourEnd, { type: "next" }, false))).toBe(0);
    const last = at(10);
    expect(completedStep(last, advance(last, { type: "finish" }, false))).toBe(10);
    expect(completedStep(start, start)).toBeNull();
  });

  it("restores a saved state and refuses anything else", () => {
    const state = at(4);
    expect(restore(JSON.parse(JSON.stringify(state)))).toEqual(state);
    const bad: unknown[] = [null, "x", {}, { ...state, step: 11 }, { ...state, step: 2, part: 5 }, { ...state, open: { scenario: "yes" } }, { ...state, view: "everything" }, { ...state, turnsShown: -1 }, { ...state, turnsShown: 99 }, { ...state, tab: "elsewhere" }];
    for (const value of bad) expect(restore(value)).toBeNull();
  });
});
