"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { ChatStreamEvent } from "@/lib/chat/events";
import type { Locale } from "@/lib/i18n/locales";
import { deriveArtifacts } from "@/lib/client/artifacts";
import type { ChartView } from "@/lib/client/chart";
import { summaryFor } from "@/lib/client/conversations";
import { chipsFor, type ChipSource } from "@/lib/client/drafts";
import { dropDraft, keepDraft, restoreDraft } from "@/lib/client/draftText";
import { layoutStore, useColumn, useLayout, type Side } from "@/lib/client/layout";
import type { ShareState } from "@/lib/client/share";
import { keepFollowing } from "@/lib/client/scroll";
import { readEvents } from "@/lib/client/sse";
import { pageOpenedIn, reloadHolds, reloadIfStale, reloadLeaving, watchReturns } from "@/lib/client/staleTab";
import { track } from "@/lib/client/track";
import { tryNextKey } from "@/lib/client/tryNext";
import { ownProblem, problemAsItCame, type Problem } from "@/lib/client/problem";
import { STOP_WAIT_MS, applyEvent, lastRecap, lastStage, lastSuggestions, startTurn, statusText, type TurnProgress } from "@/lib/client/turn";
import type { ConversationSummary } from "@/lib/db/conversations";
import { attachCounts, attachedNote, kindOf } from "@/lib/client/attachCounts";
import { withCounts } from "@/lib/counts/table";
import type { ExportFormat, PanelSection } from "@/lib/enums";
import type { DiseaseOption } from "@/lib/profile/options";
import type { ProfileFields } from "@/lib/profile/schema";
import { AccountMenu } from "./AccountMenu";
import { useLocale, useTexts } from "./i18n/TextsContext";
import { useEnglish } from "./i18n/useEnglish";
import { ChatHeader } from "./ChatHeader";
import { Composer } from "./Composer";
import { ConversationList } from "./ConversationList";
import { menuChoices } from "./LanguageMenu";
import { DetailsPanel } from "./panel/DetailsPanel";
import { PanelTabs, type PanelTab } from "./panel/PanelTabs";
import { ProfilePanel } from "./panel/ProfilePanel";
import { RecapBar } from "./RecapBar";
import { OwnRunsProvider } from "./RunCode";
import { useSessionId } from "./SessionProvider";
import { ShareDialog } from "./ShareDialog";
import { StageStrip } from "./StageStrip";
import { Suggestions } from "./Suggestions";
import { Turn, type DisplayTurn } from "./Turn";
import { HoldReloadContext } from "./useHoldReload";
import { Welcome } from "./Welcome";
import { WorkspaceShell } from "./WorkspaceShell";

export type { DisplayTurn };

type Props = {
  email: string;
  /** The account's opaque id (participant.user.id, never the email): the message kept across a reload comes back to it only. */
  accountId: string;
  conversations: ConversationSummary[];
  /** The conversation being resumed, or null for a new one. */
  initial: { id: string; title: string; turns: DisplayTurn[] } | null;
  maxMessageChars: number;
  contactEmail: string;
  /** The project website, for the account menu's Homepage item. */
  websiteUrl: string;
  /** The conversation's active share, read by the server, or null. */
  initialShare: ShareState | null;
  /** The participant's profile, read by the server; the Profile tab edits it. */
  initialProfile: ProfileFields;
  /** The database's diseases for the tab's suggestion list. */
  diseases: DiseaseOption[];
  /** The one-time offer of the first-use tutorial on the start page, for a participant who has conversations but has never seen it. */
  tutorialOffer: boolean;
  /** A researcher's account: the account menu links to the researcher view. */
  researcher?: boolean;
  /** The languages this account is offered. */
  languages: Locale[];
};

/** Under the message box: a Stop that did not get through, a reply stopped before it did anything, or what attached counts added. */
type BoxNote = { kind: "stop_failed" | "stopped" | "attached"; text: string };

/** The workspace: the list and the account menu on the left, the conversation and its bottom stack in the middle, the dashboard on the right. Owns the conversation state. */
export function Chat({ email, accountId, conversations: initialConversations, initial, maxMessageChars, contactEmail, websiteUrl, initialShare, initialProfile, diseases, tutorialOffer, researcher, languages }: Props) {
  const [offered, setOffered] = useState(tutorialOffer);
  const router = useRouter();
  const texts = useTexts();
  const t = texts.chat;
  const page = useLocale();
  const english = useEnglish();
  const sessionId = useSessionId();
  const [conversationId, setConversationId] = useState<string | null>(initial?.id ?? null);
  const [conversations, setConversations] = useState(initialConversations);
  const [turns, setTurns] = useState<DisplayTurn[]>(initial?.turns ?? []);
  const [live, setLive] = useState<{ userText: string; progress: TurnProgress } | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState<Problem | null>(null);
  /** Stop was pressed: the server has been asked to stop the reply, which then ends as any reply does, with what was kept. */
  const [stopping, setStopping] = useState(false);
  const stopAsked = useRef(false);
  /** The id of the reply in progress, once the stream has named it: what a request to stop names. */
  const liveTurn = useRef<string | null>(null);
  /** Runs out when a reply that was asked to stop does not end: the page then lets go of it (chat.reply.stopSlow). */
  const stopWait = useRef<{ timer: ReturnType<typeof setTimeout> | null; ranOut: boolean }>({ timer: null, ranOut: false });
  /** Counts attached from a file or a picture: whether a picture is being read, and what the last one added. */
  const [attaching, setAttaching] = useState(false);
  const [readingPicture, setReadingPicture] = useState(false);
  const [attachNote, setAttachNote] = useState<BoxNote | null>(null);
  /** A reload has started (the language menu, or this tab following another): nothing new starts until the page is gone. */
  const reloadStarted = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const leavingPage = useRef<ReturnType<typeof reloadLeaving> | null>(null);
  /** The paperclip was pressed and its file dialog has not answered yet: the automatic reload waits (lib/client/staleTab.ts). */
  const picking = useRef(false);
  const onPicking = useCallback((open: boolean) => {
    picking.current = open;
  }, []);
  /** Parts of the Profile tab with unsaved input: the automatic reload waits for them, the menu asks first (components/useHoldReload.ts). */
  const [holds] = useState(reloadHolds);
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [share, setShare] = useState<ShareState | null>(initialShare);
  const [shareOpen, setShareOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>("details");
  const [profile, setProfile] = useState<ProfileFields>(initialProfile);
  const layout = useLayout();
  const leftColumn = useColumn("left");
  const rightColumn = useColumn("right");
  const [unseen, setUnseen] = useState(false);
  const inputBox = useRef<HTMLTextAreaElement>(null);
  const column = useRef<HTMLElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const following = useRef(true);
  const resumedReported = useRef(false);

  useEffect(() => () => inFlight.current?.abort(), []);

  // A reload cuts a reply, and a picture being read (a paid call): the language menu waits, and so does a stale tab's reload.
  const busy = live !== null || attaching;
  /** Nothing new may start: a reply is running, or the page is leaving for a reload. */
  const locked = live !== null || leaving;
  const openedWith = initial?.id ?? null;

  /**
   * The old page lives on until the new one arrives: what is pressed meanwhile is not done (its text is in the box after the
   * reload, to send again), and the message being written is kept when the page goes (lib/client/draftText.ts).
   */
  function startLeaving() {
    if (reloadStarted.current) return;
    reloadStarted.current = true;
    setLeaving(true);
    leavingPage.current?.start();
  }
  const keepAtExit = useEffectEvent(() => keepDraft({ conversation: conversationId, account: accountId }, inputBox.current?.value ?? input));
  useEffect(() => {
    const page = reloadLeaving(window, {
      keep: () => keepAtExit(),
      drop: () => dropDraft(),
      stay: () => {
        reloadStarted.current = false;
        setLeaving(false);
      },
    });
    leavingPage.current = page;
    return () => {
      page.stop();
      leavingPage.current = null;
    };
  }, []);

  // After mounting, so the server's markup matches: the kept message, with anything typed before the page came to life.
  useEffect(() => {
    pageOpenedIn(page);
    restoreDraft({ conversation: openedWith, account: accountId }, inputBox.current, setInput);
  }, [page, openedWith, accountId]);

  /** The menu, used while the Profile tab holds unsaved input, asks first; the message being written is kept either way. */
  const mayReload = () => !holds.held() || window.confirm(texts.languageMenu.unsavedProfile);

  // The language changed in another tab: this one follows when it comes back, unless something is in progress or unsaved; a
  // click or a chosen file that brought it back acts first. Not where there is no menu (one language).
  const onReturn = useEffectEvent(() => {
    reloadIfStale(
      { cookies: document.cookie, page, offered: languages, busy: busy || picking.current || reloadStarted.current || holds.held() },
      { beforeReload: startLeaving, reload: () => window.location.reload() },
    );
  });
  useEffect(() => {
    if (menuChoices(languages, page) === null) return;
    return watchReturns(window, document, () => onReturn(), { back: () => void (picking.current = false) });
  }, [languages, page]);

  useEffect(() => {
    if (!initial || !sessionId || resumedReported.current) return;
    resumedReported.current = true;
    track({ kind: "conversation_resumed", sessionId, conversationId: initial.id });
  }, [initial, sessionId]);

  // Follow the reply inside the middle column; the page itself never scrolls.
  useEffect(() => {
    const element = column.current;
    if (!element) return;
    let previousTop = element.scrollTop;
    const onScroll = () => {
      following.current = keepFollowing(following.current, previousTop, element);
      previousTop = element.scrollTop;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const element = column.current;
    if (element && following.current && (live || turns.length > 0)) element.scrollTo({ top: element.scrollHeight });
  }, [turns, live, error]);

  const artifacts = useMemo(() => deriveArtifacts(live ? [...turns, { id: "live", blocks: live.progress.blocks }] : turns), [turns, live]);
  const artifactCount = artifacts.runs.length + artifacts.data.length + (artifacts.config ? 1 : 0) + (artifacts.report ? 1 : 0);
  const seen = useRef(artifactCount);
  // From 1024 px the Dashboard is a column that may be collapsed; below that it is the sheet.
  const panelVisible = rightColumn ? layout.right.open : sheet;
  useEffect(() => {
    if (artifactCount > seen.current && !panelVisible) setUnseen(true);
    seen.current = artifactCount;
  }, [artifactCount, panelVisible]);

  const stage = live?.progress.stage ?? lastStage(turns);
  const empty = turns.length === 0 && !live;
  const chips = live || empty ? { items: [], source: "draft" as ChipSource } : chipsFor(stage, lastSuggestions(turns));
  const recap = lastRecap(turns);
  // Follow-up spec 7.4: what_if's replies as buttons under the latest run; none while a reply streams or the page is leaving.
  const tryNext = { key: tryNextKey(turns, locked), onPick: (label: string) => void send(label, "option") };
  const session = sessionId ?? undefined;

  function panelOpened() {
    setUnseen(false);
    if (conversationId) track({ kind: "scenario_panel_opened", sessionId: session, conversationId });
  }
  function onMenu() {
    if (leftColumn) layoutStore.toggle("left");
    else setDrawer((open) => !open);
  }
  function onDashboard() {
    if (rightColumn) {
      const opening = !layout.right.open;
      layoutStore.toggle("right");
      if (opening) panelOpened();
    } else if (sheet) {
      setSheet(false);
    } else {
      setSheet(true);
      panelOpened();
    }
  }
  /** The account menu's Profile item: the Dashboard's Profile tab, with the column shown when it is collapsed. */
  function openProfile() {
    setTab("profile");
    onSectionOpen("profile");
    if (rightColumn) {
      // Between 1024 and 1280 px the account menu sits in the list's drawer, which would cover the column.
      setDrawer(false);
      if (!layout.right.open) {
        layoutStore.toggle("right");
        panelOpened();
      }
    } else {
      setDrawer(false);
      if (!sheet) {
        setSheet(true);
        panelOpened();
      }
    }
  }
  function onSectionOpen(section: PanelSection) {
    if (conversationId) track({ kind: "scenario_panel_opened", sessionId: session, conversationId, section });
  }
  function onChartView(view: ChartView, turnId: string) {
    if (conversationId && turnId !== "live") track({ kind: "chart_view_changed", sessionId: session, conversationId, turnId, view });
  }
  function onActivityExpand(turnId: string) {
    if (conversationId && turnId !== "live") track({ kind: "card_expanded", sessionId: session, conversationId, turnId, card: "activity" });
  }
  function onReferencesOpen() {
    const turnId = turns.at(-1)?.id;
    if (conversationId && turnId) track({ kind: "card_expanded", sessionId: session, conversationId, turnId, card: "references" });
  }
  function onExport(format: ExportFormat) {
    if (conversationId) track({ kind: "export", sessionId: session, conversationId, format });
  }
  function onRecapExpand() {
    const turnId = turns.at(-1)?.id;
    if (conversationId && turnId) track({ kind: "card_expanded", sessionId: session, conversationId, turnId, card: "recap" });
  }

  /** Send what is in the message box, or a chip the participant pressed (with where it came from). */
  async function send(text: string, source?: ChipSource) {
    const userText = text.trim();
    // not while a picture is being read: its counts would land in the box after the message had gone
    if (!userText || live || attaching || reloadStarted.current) return;
    if (userText.length > maxMessageChars) {
      setError(ownProblem(t.composer.tooLong(maxMessageChars)));
      return;
    }
    const suggested = source !== undefined;
    if (suggested && conversationId) {
      track({ kind: "suggestion_used", sessionId: session, conversationId, turnId: turns.at(-1)?.id, stage, source });
    }
    const startedWith = conversationId;
    let progress = startTurn();
    following.current = true;
    setError(null);
    if (!suggested) {
      setInput("");
      setAttachNote(null);
    }
    setLive({ userText, progress });
    const fail = (problem: Problem) => {
      setError(problem);
      if (!suggested) setInput(text);
    };
    const request = new AbortController();
    inFlight.current = request;
    /** The first turn opened the conversation: show its address and its row without reloading the page. */
    const opened = (id: string, turnId: string) => {
      setConversationId(id);
      setConversations((list) => [summaryFor(id, userText, new Date()), ...list]);
      window.history.replaceState(null, "", `/chat/${id}`);
      // A chip pressed on the welcome had no conversation to attach to; record it now that one exists.
      if (source !== undefined) track({ kind: "suggestion_used", sessionId: session, conversationId: id, turnId, stage, source });
    };
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: request.signal,
        body: JSON.stringify({ ...(startedWith ? { conversationId: startedWith } : {}), sessionId, text: userText }),
      });
      if (response.status === 401) {
        router.replace("/sign-in");
        return;
      }
      if (!response.ok || !response.body) {
        const problem = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
        // The consent text changed since this participant agreed: the form is the way forward, not a dead end.
        if (response.status === 403 && problem?.code === "consent_required") {
          router.replace("/consent");
          return;
        }
        // The questionnaire was never saved (an old tab): the profile page is the way forward.
        if (response.status === 403 && problem?.code === "profile_required") {
          router.replace("/profile");
          return;
        }
        fail(problem?.message ? problemAsItCame(problem.message) : ownProblem(t.reply.interrupted));
        return;
      }
      for await (const event of readEvents<ChatStreamEvent>(response.body)) {
        progress = applyEvent(progress, event);
        setLive({ userText, progress });
        if (event.type === "start") {
          liveTurn.current = event.turnId;
          // Stop was pressed before the reply had a name
          if (stopAsked.current) void askToStop(event.turnId);
        }
      }
      if (request.signal.aborted) {
        if (stopWait.current.ranOut) fail(ownProblem(t.reply.stopSlow));
        return;
      }
      if (progress.result?.ok) {
        const { turnId, conversationId: id, notice } = progress.result;
        setTurns((list) => [...list, { id: turnId, userText, blocks: progress.blocks, notice }]);
        if (!startedWith) opened(id, turnId);
      } else if (progress.result?.code === "stopped_nothing") {
        // stopped before anything was done: not a failure; a typed message goes back into the box
        if (!suggested) setInput(text);
        setAttachNote({ kind: "stopped", text: suggested ? t.reply.stoppedNothing : t.reply.backInTheBox(t.reply.stoppedNothing) });
      } else {
        fail(progress.result?.message ? problemAsItCame(progress.result.message) : ownProblem(t.reply.interrupted));
      }
    } catch {
      if (!request.signal.aborted) fail(ownProblem(t.reply.interrupted));
      else if (stopWait.current.ranOut) fail(ownProblem(t.reply.stopSlow));
    } finally {
      if (inFlight.current === request) inFlight.current = null;
      if (stopWait.current.timer) clearTimeout(stopWait.current.timer);
      stopWait.current = { timer: null, ranOut: false };
      // a note about a Stop that did not get through belongs to this reply only
      setAttachNote((note) => (note?.kind === "stop_failed" ? null : note));
      liveTurn.current = null;
      stopAsked.current = false;
      setStopping(false);
      setLive(null);
      inputBox.current?.focus();
    }
  }

  /**
   * Ask the server to stop the reply. The reply's own function hears of it within a second or two, stops, and ends the
   * stream as any reply ends: with what it had done kept and a notice under it, or with nothing when it had done nothing.
   */
  async function askToStop(turnId: string) {
    const asked = await fetch(`/api/turns/${turnId}/stop`, { method: "POST" }).then((response) => response.ok, () => false);
    if (liveTurn.current !== turnId) return;
    if (asked) {
      // The reply ends its own stream within seconds. If it does not (the connection stalled), the page lets go of it.
      stopWait.current.timer ??= setTimeout(() => {
        stopWait.current.ranOut = true;
        inFlight.current?.abort();
      }, STOP_WAIT_MS);
      return;
    }
    stopAsked.current = false;
    setStopping(false);
    setAttachNote({ kind: "stop_failed", text: t.reply.stopFailed });
  }

  /** Stop the reply in progress (the Stop button). Before the stream has named the reply, the request waits for the name. */
  function stop() {
    if (!live || stopAsked.current) return;
    stopAsked.current = true;
    setStopping(true);
    setAttachNote((note) => (note?.kind === "stop_failed" ? null : note));
    if (liveTurn.current) void askToStop(liveTurn.current);
  }

  /**
   * Start a new conversation. The first turn swaps the address to /chat/[id]
   * without a navigation, so a link back to /chat can land on this same
   * component instance with its state intact; reset it here before the link
   * navigates, rather than relying on a remount.
   */
  function startNew() {
    if (live) return;
    resetConversation();
  }

  /** Forget the conversation on screen: abort a reply in flight and clear every piece of its state. */
  function resetConversation() {
    inFlight.current?.abort();
    inFlight.current = null;
    following.current = true;
    setTurns([]);
    setConversationId(null);
    setError(null);
    setInput("");
    setAttachNote(null);
    setDrawer(false);
    setUnseen(false);
    setShare(null);
    setShareOpen(false);
  }

  /**
   * A conversation was deleted from the list. When it is the one on screen,
   * reset the state the same way New does: the first turn swapped the address
   * with replaceState, so a push to /chat can land on this same instance.
   */
  function onRemoved(id: string) {
    setConversations((list) => list.filter((item) => item.id !== id));
    if (id === conversationId) {
      resetConversation();
      router.push("/chat");
    }
  }

  /**
   * A file or a picture of counts (the owner, 2026-12-14): its numbers are added to the message box as text, under what is
   * typed, for the person to check and send. Nothing is sent to the assistant here.
   */
  async function attach(file: File) {
    if (attaching || live || reloadStarted.current) return;
    setError(null);
    setAttachNote(null);
    setAttaching(true);
    setReadingPicture(kindOf(file) === "picture");
    let attached: Awaited<ReturnType<typeof attachCounts>>;
    try {
      attached = await attachCounts(texts, file);
    } catch {
      attached = { ok: false, problem: ownProblem(file.name ? t.attach.fileUnreadable(file.name) : t.attach.unnamedFileUnreadable) };
    } finally {
      setAttaching(false);
      setReadingPicture(false);
    }
    if (!attached.ok) {
      setError(attached.problem);
      return;
    }
    // what is in the box now: the person may have typed while a picture was read
    const next = withCounts(texts, inputBox.current?.value ?? "", attached.text, maxMessageChars);
    if (!next.ok) {
      setError(ownProblem(next.message));
      return;
    }
    setInput(next.text);
    setAttachNote({ kind: "attached", text: attachedNote(texts, attached, file.name) });
    inputBox.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  }

  return (
    // the runs here are the reader's own: each offers its Starsim code (RunCode)
    <OwnRunsProvider value={true}>
    <WorkspaceShell
      header={
        <ChatHeader
          busy={busy || leaving}
          onShare={() => setShareOpen(true)}
          canShare={conversationId !== null && turns.length > 0}
          onMenu={onMenu}
          onDashboard={onDashboard}
          menuOpen={leftColumn ? layout.left.open : drawer}
          dashboardOpen={panelVisible}
          unseen={unseen}
          languages={languages}
          onBeforeReload={startLeaving}
          mayReload={mayReload}
        />
      }
      sidebar={
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ConversationList items={conversations} currentId={conversationId} busy={locked} onNew={startNew} onPick={() => setDrawer(false)} onRemoved={onRemoved} />
          </div>
          <AccountMenu email={email} contactEmail={contactEmail} websiteUrl={websiteUrl} onProfile={openProfile} researcher={researcher} />
        </div>
      }
      panel={
        <PanelTabs
          tab={tab}
          onTab={(next) => {
            setTab(next);
            if (next === "profile") onSectionOpen("profile");
          }}
          details={<DetailsPanel artifacts={artifacts} onSectionOpen={onSectionOpen} onChartView={onChartView} onReferencesOpen={onReferencesOpen} onUseReference={(message) => void send(message, "reference")} busy={locked} onExport={onExport} preferredFormat={profile.reportFormat} />}
          profile={
            <HoldReloadContext value={holds.hold}>
              <ProfilePanel profile={profile} diseases={diseases} memoryWrites={artifacts.memoryWrites} onProfileChange={setProfile} onSectionOpen={onSectionOpen} />
            </HoldReloadContext>
          }
        />
      }
      drawerOpen={drawer}
      sheetOpen={sheet}
      onClose={() => {
        setDrawer(false);
        setSheet(false);
      }}
      columnRef={column}
      layout={layout}
      onResize={(side: Side, width: number) => layoutStore.resize(side, width)}
    >
      {empty ? (
        <div className="mx-auto flex w-full max-w-[46rem] flex-1 flex-col px-4 py-6">
          <Welcome
            disabled={locked}
            contactEmail={contactEmail}
            error={error}
            onPick={(text, source) => void send(text, source)}
            offer={
              offered
                ? {
                    onTake: () => router.push("/tutorial?entry=offer"),
                    onDecline: () => {
                      track({ kind: "tutorial_offer_declined", sessionId: session });
                      setOffered(false);
                    },
                  }
                : undefined
            }
          >
            <Composer value={input} onChange={setInput} onSubmit={submit} onKeyDown={onKeyDown} disabled={locked} maxLength={maxMessageChars} inputRef={inputBox} large onAttach={(file) => void attach(file)} onPicking={onPicking} attaching={attaching} note={readingPicture ? t.attach.readingPicture : (attachNote?.text ?? null)} onStop={live ? stop : undefined} stopping={stopping} />
          </Welcome>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[46rem] flex-1 flex-col px-4 py-6">
          {turns.map((turn) => (
            <Turn key={turn.id} turn={turn} status={null} onActivityExpand={() => onActivityExpand(turn.id)} onExport={onExport} tryNext={tryNext} />
          ))}
          {live && <Turn turn={{ id: "live", userText: live.userText, blocks: live.progress.blocks, notice: null }} status={live.progress.status && statusText(texts, live.progress.status)} onExport={onExport} />}
        </div>
      )}

      {!empty && (
        <footer className="sticky bottom-0 border-t border-line bg-paper/95 backdrop-blur-sm">
          <div className="mx-auto max-w-[46rem] px-4 pt-2.5">
            {error && (
              <p role="alert" {...(error.english ? english : {})} className="mb-2.5 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink">
                {error.text}
              </p>
            )}
            <RecapBar items={recap} onExpand={onRecapExpand} />
            <StageStrip stage={stage} />
            <Suggestions items={chips.items} source={chips.source} disabled={locked} onPick={(reply) => void send(reply, chips.source)} />
          </div>
          <Composer value={input} onChange={setInput} onSubmit={submit} onKeyDown={onKeyDown} disabled={locked} maxLength={maxMessageChars} inputRef={inputBox} onAttach={(file) => void attach(file)} onPicking={onPicking} attaching={attaching} note={readingPicture ? t.attach.readingPicture : (attachNote?.text ?? null)} onStop={live ? stop : undefined} stopping={stopping} />
        </footer>
      )}
      {conversationId && <ShareDialog open={shareOpen} conversationId={conversationId} share={share} onChange={setShare} onClose={() => setShareOpen(false)} />}
    </WorkspaceShell>
    </OwnRunsProvider>
  );
}
