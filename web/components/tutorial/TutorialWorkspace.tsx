"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { chipsFor } from "@/lib/client/drafts";
import { layoutStore, useColumn, useLayout, type Side } from "@/lib/client/layout";
import { track } from "@/lib/client/track";
import { tryNextKey } from "@/lib/client/tryNext";
import { lastRecap, lastStage, lastSuggestions } from "@/lib/client/turn";
import type { TutorialEntry } from "@/lib/enums";
import type { ProfileFields } from "@/lib/profile/schema";
import { INITIAL, advance, completedStep, currentPart, skip, skipPart, type TutorialState } from "@/lib/tutorial/machine";
import type { Recording } from "@/lib/tutorial/recording";
import { clearProgress, loadProgress, progressShape, saveProgress } from "@/lib/tutorial/session";
import { dashboardWidth } from "@/lib/tutorial/spotlight";
import { DASHBOARD_TARGETS, cardText, isLook, pressText, shownPart, stepsFor, type TutorialAction } from "@/lib/tutorial/steps";
import { ChatHeader } from "../ChatHeader";
import { Composer } from "../Composer";
import { DetailsPanel } from "../panel/DetailsPanel";
import { PanelTabs } from "../panel/PanelTabs";
import { PracticeReport } from "../panel/ReportSection";
import { RecapBar } from "../RecapBar";
import { useSessionId } from "../SessionProvider";
import { StageStrip } from "../StageStrip";
import { Suggestions } from "../Suggestions";
import { Turn } from "../Turn";
import { Welcome } from "../Welcome";
import { WorkspaceShell } from "../WorkspaceShell";
import type { Locale } from "@/lib/i18n/locales";
import { ProfileSummary } from "./ProfileSummary";
import { Spotlight } from "./Spotlight";
import type { StepCardProps } from "./StepCard";

type Props = {
  recording: Recording;
  profile: ProfileFields;
  /** The participant has seen the tutorial before: this run-through is logged as a replay. */
  replay: boolean;
  entry: TutorialEntry;
  contactEmail: string;
  /** The languages of the top bar's menu: none on the tutorial's page, which stays English until its own stage. */
  languages: Locale[];
  /** A line above the top bar, in the page's language: that the tutorial is in English for now. */
  notice?: ReactNode;
};

/** How long a recorded answer takes to appear after the participant's message. */
const ANSWER_MS = 900;
const NOTHING = () => {};

/**
 * The tutorial's practice run: the chat workspace, built from its own components, playing the recording one step at
 * a time. Nothing here sends a message, saves a conversation or starts a run; the only requests are the counts of
 * steps done and skipped.
 */
export function TutorialWorkspace({ recording, profile, replay, entry, contactEmail, languages, notice }: Props) {
  const router = useRouter();
  const texts = useTexts();
  const t = texts.tutorial;
  const sessionId = useSessionId() ?? undefined;
  const layout = useLayout();
  const leftColumn = useColumn("left");
  const rightColumn = useColumn("right");
  const narrow = !rightColumn;
  // The steps of this recording: one more card in step 4 for each question it holds before the run.
  const steps = useMemo(() => stepsFor(recording.press.questions?.length ?? 0), [recording]);
  // The page and its recording are English until each language has its own; the progress names the recording it was made with.
  const shape = progressShape("en", recording);

  const [state, setState] = useState<TutorialState>(INITIAL);
  /** Turns whose answer has appeared; the newest shown turn waits a moment for its answer. */
  const [answered, setAnswered] = useState(0);
  const [drawer, setDrawer] = useState(false);
  /** The Dashboard's width as dragged here; the tutorial's own, never saved to the chat's layout. */
  const [dragged, setDragged] = useState<number | null>(null);
  const isReplay = useRef(replay);
  const skippedInStep = useRef(false);
  const booted = useRef(false);
  const column = useRef<HTMLElement>(null);
  const inputBox = useRef<HTMLTextAreaElement>(null);

  // A reload resumes where the participant was; otherwise this is a start, and it is counted once.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const saved = loadProgress(steps, shape);
    if (!saved) {
      track({ kind: "tutorial_started", sessionId, replay: isReplay.current, entry });
      // Saved from the first card on, so a reload there is not counted as a second start.
      saveProgress(INITIAL, isReplay.current, shape);
      return;
    }
    isReplay.current = saved.replay;
    queueMicrotask(() => {
      setState(saved.state);
      setAnswered(saved.state.turnsShown);
    });
  }, [entry, sessionId, steps, shape]);

  // The recorded answer follows the message after a moment, or at once when the browser asks for less motion.
  useEffect(() => {
    if (answered >= state.turnsShown) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setAnswered(state.turnsShown), still ? 0 : ANSWER_MS);
    return () => window.clearTimeout(timer);
  }, [answered, state.turnsShown]);

  useEffect(() => {
    const element = column.current;
    if (element && state.turnsShown > 0) element.scrollTo({ top: element.scrollHeight });
  }, [state.turnsShown, answered]);

  const appearing = answered < state.turnsShown;
  const shown = useMemo(() => recording.turns.slice(0, state.turnsShown), [recording, state.turnsShown]);
  const settled = useMemo(() => recording.turns.slice(0, Math.min(answered, state.turnsShown)), [recording, answered, state.turnsShown]);
  const artifacts = useMemo(() => deriveArtifacts(settled), [settled]);
  // A tour card whose column is folded behind its button points at the button.
  const part = shownPart(currentPart(steps, state, narrow), { listFolded: !(leftColumn && layout.left.open) && !drawer, dashboardFolded: narrow && !state.sheetOpen });
  /** The chip the card asks for: a press on any other does nothing. */
  const pressing = part.press !== undefined ? pressText(recording, part.press) : undefined;

  function leave() {
    clearProgress();
    // The chat never sends anyone who arrives from here back in.
    router.push("/chat?from=tutorial");
  }

  function settle(next: TutorialState, how: "done" | "skipped") {
    if (next === state) return;
    if (how === "skipped") skippedInStep.current = true;
    const step = completedStep(steps, state, next);
    if (step !== null) {
      track({ kind: "tutorial_step", sessionId, replay: isReplay.current, step, how: skippedInStep.current ? "skipped" : "done" });
      skippedInStep.current = false;
    }
    setState(next);
    // A list opened from the tour's ☰ card would cover the next card's target.
    setDrawer(false);
    if (next.finished) {
      track({ kind: "tutorial_finished", sessionId, replay: isReplay.current });
      leave();
    } else saveProgress(next, isReplay.current, shape);
  }

  /** Something the participant pressed; ignored unless it is what the current card asks for, or while an answer is appearing. */
  function did(action: TutorialAction) {
    if (!appearing) settle(advance(steps, state, action, narrow), "done");
  }
  function skipStep() {
    if (!appearing) settle(skip(steps, state, narrow), "skipped");
  }
  /** A card whose target is not on the screen gives way to the next card. */
  function skipCard() {
    if (!appearing) settle(skipPart(steps, state, narrow), "skipped");
  }
  function end() {
    track({ kind: "tutorial_ended", sessionId, replay: isReplay.current, step: state.step });
    leave();
  }

  const said = cardText(texts, part.text);
  const card: StepCardProps = appearing
    ? // The next card waits for the answer: its target may not be there yet, and a press would be lost.
      { step: state.step, text: t.answering, onEnd: end }
    : state.step === 0 && state.part === 0
      ? { step: 0, text: said, onEnd: end, endLabel: t.buttons.skipTutorial, primary: { label: t.buttons.start, onPress: () => did({ type: "start" }) } }
      : part.completes.type === "finish"
        ? { step: state.step, text: said, onEnd: end, primary: { label: t.buttons.ownConversation, onPress: () => did({ type: "finish" }) } }
        : isLook(part)
          ? // A look only waits for Next, so it has no Skip step.
            { step: state.step, text: said, onEnd: end, primary: { label: t.buttons.next, onPress: () => did({ type: "next" }) } }
          : { step: state.step, text: said, onSkip: skipStep, onEnd: end };

  const stage = lastStage(settled);
  const chips = appearing || state.turnsShown === 0 ? { items: [], source: "draft" as const } : chipsFor(texts, stage, lastSuggestions(settled));
  const tryNext = { key: tryNextKey(settled, appearing), onPick: (label: string) => label === recording.press.option && did({ type: "option" }) };
  const composer = <Composer value="" onChange={NOTHING} onSubmit={(event) => event.preventDefault()} onKeyDown={NOTHING} disabled maxLength={1} inputRef={inputBox} placeholder={t.placeholder} large={state.turnsShown === 0} />;

  return (
    <>
      <WorkspaceShell
        header={
          <>
            {notice}
            <ChatHeader
              busy={false}
              onShare={NOTHING}
              canShare={false}
              onMenu={() => (leftColumn ? layoutStore.toggle("left") : setDrawer((open) => !open))}
              onDashboard={() => did({ type: "dashboard" })}
              menuOpen={leftColumn ? layout.left.open : drawer}
              dashboardOpen={rightColumn || state.sheetOpen}
              unseen={false}
              languages={languages}
            />
          </>
        }
        sidebar={
          <div className="p-3">
            <p className="rounded-lg bg-accent-wash px-3 py-2 text-sm font-medium text-ink">{t.list.title}</p>
            <p className="mt-2 px-1 text-xs text-ink-faint">{t.list.note}</p>
          </div>
        }
        panel={
          <PanelTabs
            tab={state.tab}
            onTab={(tab) => did({ type: "tab", tab })}
            details={
              <DetailsPanel
                artifacts={artifacts}
                onSectionOpen={NOTHING}
                onChartView={(view) => did({ type: "view", view })}
                onReferencesOpen={NOTHING}
                onUseReference={NOTHING}
                busy
                onExport={NOTHING}
                preferredFormat={profile.reportFormat}
                practice={{
                  open: state.open,
                  onToggle: (section, open) => did({ type: "section", section, open }),
                  view: state.view,
                  report: artifacts.report ? <PracticeReport title={recording.report.title} subtitle={recording.report.subtitle} /> : <p className="text-ink-faint">{t.noReportYet}</p>,
                }}
              />
            }
            profile={<ProfileSummary profile={profile} />}
          />
        }
        drawerOpen={drawer}
        sheetOpen={narrow && state.sheetOpen}
        onClose={() => setDrawer(false)}
        columnRef={column}
        // The Dashboard is what the tutorial is about: its column stays open here even if it was collapsed in the chat.
        // It is also wider here than in the chat: the tutorial shows a lot in it.
        layout={{ left: layout.left, right: { open: true, width: dashboardWidth(layout.right.width, dragged) } }}
        onResize={(side: Side, width: number) => (side === "right" ? setDragged(width) : layoutStore.resize(side, width))}
      >
        {state.turnsShown === 0 ? (
          <div className="mx-auto flex w-full max-w-[46rem] flex-1 flex-col px-4 py-6">
            <Welcome disabled={false} contactEmail={contactEmail} error={null} target={recording.press.example} onPick={(text) => text === recording.press.example && did({ type: "example" })}>
              {composer}
            </Welcome>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-[46rem] flex-1 flex-col px-4 py-6">
            {shown.map((turn, index) =>
              // The answer fades in when it arrives (the practice Turn's own class), the participant's message does not.
              index < answered ? (
                <Turn key={turn.id} turn={turn} status={null} tryNext={tryNext} optionTarget={recording.press.option} practice answerTarget={index === answered - 1} />
              ) : (
                <Turn key={turn.id} turn={{ ...turn, blocks: [] }} status={texts.common.working} practice />
              ),
            )}
          </div>
        )}

        {state.turnsShown > 0 && (
          <footer className="sticky bottom-0 border-t border-line bg-paper/95 backdrop-blur-sm">
            <div className="mx-auto max-w-[46rem] px-4 pt-2.5">
              <RecapBar items={lastRecap(settled)} />
              <StageStrip stage={stage} />
              <Suggestions items={chips.items} source={chips.source} disabled={false} target={part.target === "reply" ? pressing : undefined} onPick={(reply) => reply === pressing && did({ type: "reply" })} />
            </div>
            {composer}
          </footer>
        )}
      </WorkspaceShell>
      {!state.finished &&
        (appearing ? (
          // The conversation stays lit while the answer arrives, and its look card follows in the same place.
          <Spotlight key="answering" target="column-conversation" card={card} onMissing={skipCard} mode="look" beside="column-conversation" />
        ) : (
          <Spotlight key={`${state.step}.${state.part}.${part.target}`} target={part.target} card={card} onMissing={skipCard} mode={isLook(part) ? "look" : "press"} beside={DASHBOARD_TARGETS.has(part.target) ? "column-dashboard" : part.target === "answer" ? "column-conversation" : undefined} />
        ))}
    </>
  );
}
