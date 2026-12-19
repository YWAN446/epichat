import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import { Turn } from "@/components/Turn";
import { Welcome } from "@/components/Welcome";
import { EnTexts } from "@/components/i18n/EnTexts";
import { TutorialWorkspace } from "@/components/tutorial/TutorialWorkspace";
import { draftsOf } from "@/lib/client/drafts";
import { tryNextKey } from "@/lib/client/tryNext";
import { introQuestions } from "@/lib/client/welcome";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { HTML_LANG, type Locale } from "@/lib/i18n/locales";
import { EMPTY_PROFILE } from "@/lib/profile/schema";
import { INITIAL, advance, currentPart } from "@/lib/tutorial/machine";
import { loadRecording, type Recording } from "@/lib/tutorial/recording";
import { KEY, clearProgress, loadProgress, progressShape, saveProgress } from "@/lib/tutorial/session";
import { STEPS, cardText, pressText, stepsFor, type Step, type TutorialAction } from "@/lib/tutorial/steps";
import { elementsOf, treeOf, type Shape } from "../helpers/elements";
import { escaped, inLanguage, textsWithLang } from "../helpers/i18n";
import { recordedIn } from "../helpers/recordings";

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
    const html = renderToStaticMarkup(createElement(TutorialWorkspace, { recording: loadRecording()!, spoken: "en", profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: "", languages: ["en"] }));
    for (const piece of [
      "A 5-minute practice run.", "Nothing here is sent or saved.", ">Start<", "Skip the tutorial",
      "Which infectious disease scenario would you like to explore today?", "Practice run", 'aria-label="Dashboard"', "This conversation",
      'placeholder="Typing is off in the practice run."', 'data-tutorial="example"',
      'data-tutorial="column-list"', 'data-tutorial="column-conversation"', 'data-tutorial="column-dashboard"', "--column:480px",
    ]) expect(html).toContain(piece);
    for (const gone of [">Share<", "Sign out", 'aria-expanded="true" aria-controls="panel-'] ) expect(html).not.toContain(gone);
  });

  it("keeps its card out of sight until it knows where it goes (final review: no flash at the corner)", () => {
    const html = renderToStaticMarkup(createElement(TutorialWorkspace, { recording: loadRecording()!, spoken: "en", profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: "", languages: ["en"] }));
    expect(html).toMatch(/role="dialog"[^>]*visibility:hidden/);
  });

  it("is built from the workspace's own components and the machine", () => {
    const source = read("components/tutorial/TutorialWorkspace.tsx");
    for (const piece of [
      "<WorkspaceShell", "<ChatHeader", "<Welcome", "<Turn", "<Suggestions", "<StageStrip", "<RecapBar", "<Composer", "<PanelTabs", "<DetailsPanel", "<ProfileSummary", "<PracticeReport", "<Spotlight",
      "practice=", "advance(steps, ", "skip(steps, ", "skipPart(steps, ", "completedStep(steps, ", "currentPart(steps, ", "saveProgress(", "loadProgress(steps, shape)", "clearProgress(",
      'kind: "tutorial_started"', 'kind: "tutorial_step"', 'kind: "tutorial_finished"', 'kind: "tutorial_ended"', "prefers-reduced-motion", "placeholder={t.placeholder}", 'useColumn("right")', 'router.push("/chat?from=tutorial")', "saveProgress(INITIAL, isReplay.current, shape)", "stepsFor(recording.press.questions?.length ?? 0)", "progressShape(spoken, recording)", "pressText(recording, part.press)", "text: t.answering", "cardText(texts, part.text)",
    ]) expect(source).toContain(piece);
  });
});

describe("the practice page in the page's language, its conversation in the recording's (stage 5)", () => {
  const english = () => loadRecording()!;
  /** The workspace as app/tutorial/page.tsx renders it on a page in `page`, playing `recording`, recorded in `spoken`: with no language menu. */
  const render = (page: Locale, recording: Recording, spoken: Locale) =>
    renderToStaticMarkup(inLanguage(page)(createElement(TutorialWorkspace, { recording, spoken, profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: "team@example.org", languages: [] })));
  /** The language each text is shown in: the lang of the nearest element that gives one, or null for the page's. */
  const langsOf = (html: string, text: string) => textsWithLang(html).filter((shown) => shown.text.trim() === text).map((shown) => shown.lang);
  const LINE_CLASS = "border-b border-line bg-paper-2 px-4 py-1.5 text-center text-xs text-ink-soft";
  const target = (name: string) => (shape: Shape) => shape.type === "button" && shape.props["data-tutorial"] === name;

  it.each(["es", "fr", "zh"] as const)("in %s with the English recording: the cards, the top bar, the list column and the Dashboard in the page's language, the conversation English and marked so, and a line that says so", (locale) => {
    const t = catalogueFor(locale);
    const recording = english();
    const html = render(locale, recording, "en");
    // the page's language: the first card and its buttons, the list column, the Dashboard's sections, and the line
    for (const text of [cardText(t, "start"), t.tutorial.buttons.start, t.tutorial.buttons.skipTutorial, t.tutorial.list.title, t.tutorial.list.note, t.tutorial.conversationInEnglish, t.dashboard.sections.scenario, t.dashboard.sections.runs]) {
      expect(langsOf(html, text), text).not.toEqual([]);
      expect(new Set(langsOf(html, text)), text).toEqual(new Set([null]));
    }
    // the top bar: its buttons named in the page's language, and no language menu (the dimming covers the top bar for the whole tutorial)
    for (const label of [t.header.conversations, t.header.dashboard]) expect(html).toContain(`aria-label="${escaped(label)}"`);
    expect(html).not.toContain("<select");
    expect(html).not.toContain(`aria-label="${escaped(t.languageMenu.label)}"`);
    // the line, above the top bar, in the element and classes the line had before
    const line = `<p class="${LINE_CLASS}">${escaped(t.tutorial.conversationInEnglish)}</p>`;
    expect(html).toContain(line);
    expect(html.indexOf(line)).toBeLessThan(html.indexOf("<header"));
    // the conversation column: the English welcome, its examples among them the one the first card presses, inside one element marked English
    expect(html.split('<div lang="en" class="contents">')).toHaveLength(2);
    for (const text of [en.chat.welcome.heading, ...introQuestions(en), ...draftsOf(en).understand]) expect(new Set(langsOf(html, text)), text).toEqual(new Set(["en"]));
    const first = currentPart(STEPS, { ...INITIAL, step: 1 }, false);
    expect(draftsOf(en).understand).toContain(pressText(recording, first.press!));
    expect(html).toMatch(new RegExp(`data-tutorial="example"[^>]*>${escaped(recording.press.example)}<`));
    // the message box inside it keeps the page's words, marked with the page's language
    const box = `<div lang="${HTML_LANG[locale]}" class="contents">`;
    expect(html.indexOf(box)).toBeGreaterThan(html.indexOf('<div lang="en" class="contents">'));
    const inBox = html.slice(html.indexOf(box), html.indexOf("</form>", html.indexOf(box)));
    expect(inBox).toMatch(new RegExp(`^${box}<div[^>]*><form[^>]*>`));
    for (const piece of [`placeholder="${escaped(t.tutorial.placeholder)}"`, `aria-label="${escaped(t.chat.composer.label)}"`, `>${escaped(t.chat.composer.send)}<`]) expect(inBox).toContain(piece);
  });

  it("on an English page: no line and nothing marked; the screen is the one recorded in screen-tutorial-first-step.html (tests/i18n/englishUnchanged.test.ts)", () => {
    const html = render("en", english(), "en");
    expect(html).not.toMatch(/\slang="/);
    expect(html).not.toContain(en.tutorial.conversationInEnglish);
  });

  it("in es with a Spanish recording: no line and nothing marked, the Spanish welcome with the recording's own example as the target", () => {
    const es = catalogueFor("es");
    const spanish = recordedIn("es", english());
    const html = render("es", spanish, "es");
    expect(html).not.toMatch(/\slang="/);
    expect(html).not.toContain(es.tutorial.conversationInEnglish);
    for (const text of [es.chat.welcome.heading, ...draftsOf(es).understand]) expect(html).toContain(`>${escaped(text)}<`);
    expect(draftsOf(es).understand).toContain(spanish.press.example);
    expect(html).toMatch(new RegExp(`data-tutorial="example"[^>]*>${escaped(spanish.press.example)}<`));
    expect(html).toContain(`placeholder="${escaped(es.tutorial.placeholder)}"`);
  });

  it.each(["es", "fr", "zh"] as const)("in %s, the English conversation's example and option each send the recording's message", (locale) => {
    const recording = english();
    // the conversation column as the workspace draws it: English's texts inside the page's
    const wrap = (node: ReactNode) => inLanguage(locale)(createElement(EnTexts, null, node));
    const sent: string[] = [];
    const welcome = treeOf(createElement(Welcome, { disabled: false, contactEmail: "", error: null, target: recording.press.example, onPick: (text: string) => sent.push(text) } as unknown as Parameters<typeof Welcome>[0], "COMPOSER"), wrap);
    const example = elementsOf(welcome, target("example"));
    expect(example.map((button) => button.children)).toEqual([recording.press.example]);
    for (const button of example) (button.props.onClick as () => void)();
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

  it("draws the conversation column with the recording's texts, the rest and the message box with the page's", () => {
    const source = read("components/tutorial/TutorialWorkspace.tsx");
    for (const piece of [
      "<Texts locale={spoken}>", "{...storedIn(page.locale, spoken)}", "<TextsContext value={page}>", "lang={HTML_LANG[page.locale]}",
      "chipsFor(texts, stage, lastSuggestions(settled))", "status={texts.common.working}", "language={spoken}", "{elsewhere && <p",
    ]) expect(source).toContain(piece);
    // the chips are computed inside the column, with its texts: the workspace's own texts are the page's
    expect(source.indexOf("chipsFor(")).toBeGreaterThan(source.indexOf("function PracticeConversation("));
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

  it("after a change of language, comes back on the same card where the two languages play the same recording, else at the first card of its step", () => {
    stubStorage();
    const english = loadRecording()!;
    const spanish = recordedIn("es", english);
    const saved = at(STEPS, 6, 1);
    saveProgress(saved, false, progressShape("en", english));
    // a page in French plays English's: the same recording, the same card
    expect(loadProgress(STEPS, progressShape("en", english))).toEqual({ state: saved, replay: false });
    // a page in Spanish with a recording of its own: another recording, the step's first card with the turns it starts with
    const steps = stepsFor(spanish.press.questions?.length ?? 0);
    expect(progressShape("es", spanish)).not.toBe(progressShape("en", english));
    expect(loadProgress(steps, progressShape("es", spanish))).toEqual({ state: { ...saved, part: 0, turnsShown: 3 }, replay: false });
    // and back to English from Spanish's, during the look at the practice report: the step's own section closed again
    const looking = at(steps, 8, 3);
    expect(looking.open.report).toBe(true);
    saveProgress(looking, true, progressShape("es", spanish));
    expect(loadProgress(STEPS, progressShape("en", english))).toEqual({ state: { ...looking, part: 0, turnsShown: 4, open: { ...looking.open, report: false } }, replay: true });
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
