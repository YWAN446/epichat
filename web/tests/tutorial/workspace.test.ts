import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import { Turn } from "@/components/Turn";
import { Welcome } from "@/components/Welcome";
import { EnTexts } from "@/components/i18n/EnTexts";
import { TutorialWorkspace } from "@/components/tutorial/TutorialWorkspace";
import { tryNextKey } from "@/lib/client/tryNext";
import { englishIn } from "@/lib/i18n/textLanguage";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { INITIAL, advance } from "@/lib/tutorial/machine";
import { loadRecording } from "@/lib/tutorial/recording";
import { KEY, clearProgress, loadProgress, progressShape, saveProgress } from "@/lib/tutorial/session";
import { STEPS, stepsFor, type Step, type TutorialAction } from "@/lib/tutorial/steps";
import { elementsOf, treeOf, type Shape } from "../helpers/elements";
import { inLanguage } from "../helpers/i18n";

const read = (file: string) => readFileSync(file, "utf8");
const FILES = [
  "components/tutorial/TutorialWorkspace.tsx", "components/tutorial/Spotlight.tsx", "components/tutorial/StepCard.tsx", "components/tutorial/ProfileSummary.tsx",
  "app/tutorial/page.tsx", "app/tutorial/report/route.ts", "lib/tutorial/machine.ts", "lib/tutorial/steps.ts", "lib/tutorial/session.ts", "lib/tutorial/recording.ts", "lib/tutorial/spotlight.ts",
];

describe("the practice page", () => {
  it("cannot reach the assistant, the simulation, or anything that saves", () => {
    for (const file of FILES) {
      for (const route of ["/api/chat", "/api/feedback", "/api/shares", "/api/profile", "/api/runs", "/api/reports", "/api/conversations", "/api/memories"]) expect(read(file)).not.toContain(route);
    }
    const workspace = read("components/tutorial/TutorialWorkspace.tsx");
    expect(workspace).not.toMatch(/\bfetch\(/);
    for (const gone of ["<ShareDialog", "<AccountMenu", "<ConversationList", "<ProfilePanel"]) expect(workspace).not.toContain(gone);
  });

  it("opens on the start card over the normal start page, with typing off", () => {
    const html = renderToStaticMarkup(createElement(TutorialWorkspace, { recording: loadRecording()!, profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: "", languages: ["en"] }));
    for (const piece of [
      "A 5-minute practice run.", "Nothing here is sent or saved.", ">Start<", "Skip the tutorial",
      "Which infectious disease scenario would you like to explore today?", "Practice run", 'aria-label="Dashboard"', "This conversation",
      'placeholder="Typing is off in the practice run."', 'data-tutorial="example"',
      'data-tutorial="column-list"', 'data-tutorial="column-conversation"', 'data-tutorial="column-dashboard"', "--column:480px",
    ]) expect(html).toContain(piece);
    for (const gone of [">Share<", "Sign out", 'aria-expanded="true" aria-controls="panel-'] ) expect(html).not.toContain(gone);
  });

  it("keeps its card out of sight until it knows where it goes (final review: no flash at the corner)", () => {
    const html = renderToStaticMarkup(createElement(TutorialWorkspace, { recording: loadRecording()!, profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: "", languages: ["en"] }));
    expect(html).toMatch(/role="dialog"[^>]*visibility:hidden/);
  });

  it("is built from the workspace's own components and the machine", () => {
    const source = read("components/tutorial/TutorialWorkspace.tsx");
    for (const piece of [
      "<WorkspaceShell", "<ChatHeader", "<Welcome", "<Turn", "<Suggestions", "<StageStrip", "<RecapBar", "<Composer", "<PanelTabs", "<DetailsPanel", "<ProfileSummary", "<PracticeReport", "<Spotlight",
      "practice=", "advance(steps, ", "skip(steps, ", "skipPart(steps, ", "completedStep(steps, ", "currentPart(steps, ", "saveProgress(", "loadProgress(steps, shape)", "clearProgress(",
      'kind: "tutorial_started"', 'kind: "tutorial_step"', 'kind: "tutorial_finished"', 'kind: "tutorial_ended"', "prefers-reduced-motion", "placeholder={t.placeholder}", 'useColumn("right")', 'router.push("/chat?from=tutorial")', "saveProgress(INITIAL, isReplay.current, shape)", "stepsFor(recording.press.questions?.length ?? 0)", 'progressShape("en", recording)', "pressText(recording, part.press)", "text: t.answering", "cardText(texts, part.text)",
    ]) expect(source).toContain(piece);
  });
});

describe("the practice page on a page in another language (multi-language stage 3)", () => {
  // as app/tutorial/page.tsx builds it: the page's language outside, the English texts inside, marked English
  const asThePage = (locale: "es" | "fr" | "zh") => (node: ReactNode) => inLanguage(locale)(createElement(EnTexts, null, createElement("div", { ...englishIn(locale), className: "contents" }, node)));
  const target = (name: string) => (shape: Shape) => shape.type === "button" && shape.props["data-tutorial"] === name;

  it("gives the practice page the English texts, which the recording's buttons are", () => {
    expect(read("app/tutorial/page.tsx")).toContain('<EnTexts>{locale === "en" ? workspace : <div {...englishIn(locale)} className="contents">{workspace}</div>}</EnTexts>');
  });

  it.each(["es", "fr", "zh"] as const)("in %s, finds the recording's own example and option where the steps ask for them, each sending the recording's message", (locale) => {
    const recording = loadRecording()!;
    const wrap = asThePage(locale);
    // the first press: the example, on the practice page's start
    const start = treeOf(createElement(TutorialWorkspace, { recording, profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: "", languages: [locale] }), wrap);
    expect(elementsOf(start, target("example")).map((button) => button.children)).toEqual([recording.press.example]);
    // pressed, it sends the recording's message
    const sent: string[] = [];
    const welcome = treeOf(createElement(Welcome, { disabled: false, contactEmail: "", error: null, target: recording.press.example, onPick: (text: string) => sent.push(text) } as unknown as Parameters<typeof Welcome>[0], "COMPOSER"), wrap);
    for (const button of elementsOf(welcome, target("example"))) (button.props.onClick as () => void)();
    // the option under the first run, as the practice page offers it once that run's answer has appeared
    const turns = recording.turns.slice(0, 3);
    const tryNext = { key: tryNextKey(turns, false), onPick: (label: string) => sent.push(label) };
    const run = treeOf(createElement(Turn, { turn: turns[2], status: null, tryNext, optionTarget: recording.press.option, practice: true }), wrap);
    const option = elementsOf(run, target("option"));
    expect(option.map((button) => button.children)).toEqual([recording.press.option]);
    for (const button of option) (button.props.onClick as () => void)();
    expect(sent).toEqual([recording.press.example, recording.press.option]);
    // the replies in between and after are the assistant's, which no page translates
    expect(recording.turns.flatMap((turn) => turn.blocks).filter((block) => block.kind === "suggestions").flatMap((block) => block.items)).toEqual(expect.arrayContaining([recording.press.dataReply, recording.press.runReply, recording.press.reportReply]));
  });
});

describe("the practice page's pacing (polish spec)", () => {
  it("lights the conversation while an answer arrives, fades the answer in, and keeps its Dashboard width to itself", () => {
    const source = read("components/tutorial/TutorialWorkspace.tsx");
    for (const piece of ['key="answering" target="column-conversation"', "answerTarget={index === answered - 1}", "shownPart(currentPart(steps, state, narrow)", "isLook(part)", "dashboardWidth(layout.right.width, dragged)", 'side === "right" ? setDragged(width)', "beside={", "setDrawer(false)"]) expect(source).toContain(piece);
    expect(source).not.toContain('className="tutorial-appear"'); // on the answer alone, so the participant's own message does not blink
    expect(source).not.toContain('target="centre"');
  });

  it("drops progress saved by the earlier set of cards, and by the version before a recording could hold questions", () => {
    expect(KEY).toBe("epichat.tutorial.3");
  });
});

describe("the tutorial's progress in the browser tab", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubStorage(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    return store;
  }

  /** The state on arriving at a step's part of `steps`, every earlier part done. */
  const at = (steps: Step[], step: number, part = 0) => {
    const walk: TutorialAction[] = steps.flatMap((s) => s.parts.map((p) => p.completes)).slice(0, steps.slice(0, step).reduce((sum, s) => sum + s.parts.length, 0) + part);
    return walk.reduce((state, action) => advance(steps, state, action, false), INITIAL);
  };

  it("round-trips the state and whether this is a replay, and clears", () => {
    const store = stubStorage();
    const state = advance(STEPS, advance(STEPS, INITIAL, { type: "start" }, false), { type: "example" }, false);
    saveProgress(state, true, "en:0");
    expect(store.has(KEY)).toBe(true);
    expect(loadProgress(STEPS, "en:0")).toEqual({ state, replay: true });
    clearProgress();
    expect(loadProgress(STEPS, "en:0")).toBeNull();
  });

  it("names the recording it was saved under by its language and its number of questions", () => {
    const recording = loadRecording()!;
    expect(progressShape("en", recording)).toBe("en:0");
    expect(progressShape("es", { ...recording, press: { ...recording.press, questions: ["Assume none of them is immune"] } })).toBe("es:1");
    expect(progressShape("fr", { ...recording, press: { ...recording.press, questions: [] } })).toBe("fr:0");
  });

  it("saved under another recording, comes back at the first card of its step, with the turns that step starts with", () => {
    stubStorage();
    const es = stepsFor(1);
    const saved = at(STEPS, 6, 1); // the option pressed: four turns of the English recording
    saveProgress(saved, false, "en:0");
    expect(loadProgress(STEPS, "en:0")).toEqual({ state: saved, replay: false });
    const loaded = loadProgress(es, "es:1");
    expect(loaded).toEqual({ state: { ...saved, part: 0, turnsShown: 4 }, replay: false });
    expect(loaded!.state).toEqual(at(es, 6));
    // and back: a step with a question, under a recording with none
    saveProgress(at(es, 4, 1), true, "es:1");
    expect(loadProgress(STEPS, "en:0")).toEqual({ state: at(STEPS, 4), replay: true });
    // the same language with another number of questions is another recording too
    saveProgress(at(es, 8, 1), true, "es:1");
    expect(loadProgress(stepsFor(2), "es:2")).toEqual({ state: { ...at(es, 8, 1), part: 0, turnsShown: 6 }, replay: true });
  });

  it("gives nothing for a stored value that is not a state", () => {
    for (const value of ["", "not json", "{}", JSON.stringify({ state: { step: 99 }, replay: false, shape: "en:0" }), JSON.stringify({ state: INITIAL, replay: "yes", shape: "en:0" }), JSON.stringify({ state: { step: 99 }, replay: false, shape: "es:1" })]) {
      stubStorage({ [KEY]: value });
      expect(loadProgress(STEPS, "en:0")).toBeNull();
    }
  });

  it("survives a browser whose storage throws, or has none", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } });
    expect(loadProgress(STEPS, "en:0")).toBeNull();
    expect(() => saveProgress(INITIAL, false, "en:0")).not.toThrow();
    expect(() => clearProgress()).not.toThrow();
    vi.stubGlobal("sessionStorage", undefined);
    expect(loadProgress(STEPS, "en:0")).toBeNull();
    expect(() => saveProgress(INITIAL, false, "en:0")).not.toThrow();
  });
});
