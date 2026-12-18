/** The tutorial's progress, kept for the browser tab so a reload resumes where the participant was. Storage may be missing or blocked; then nothing is kept. */
import type { Locale } from "@/lib/i18n/locales";
import { restore, restoreAtStepStart, type TutorialState } from "./machine";
import type { Recording } from "./recording";
import type { Step } from "./steps";

/** Versioned: progress saved by an earlier set of cards would point at the wrong one. */
export const KEY = "epichat.tutorial.3";

/**
 * Which recording the progress was made with: its language and its number of questions before the run ("es:1"). Two
 * recordings of the same shape have the same cards, so a reload stays on the same card; another shape has other cards.
 */
export function progressShape(language: Locale, recording: Recording): string {
  return `${language}:${recording.press.questions?.length ?? 0}`;
}

function storage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function saveProgress(state: TutorialState, replay: boolean, shape: string): void {
  try {
    storage()?.setItem(KEY, JSON.stringify({ state, replay, shape }));
  } catch {
    // Private windows and blocked site data: the tutorial simply starts again after a reload.
  }
}

/**
 * The saved state, for the recording whose steps and shape are given, and whether that run-through was a replay; null
 * when nothing usable is saved. Progress saved with a recording of another shape comes back at the first card of its step.
 */
export function loadProgress(steps: Step[], shape: string): { state: TutorialState; replay: boolean } | null {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { state?: unknown; replay?: unknown; shape?: unknown } | null;
    const state = saved?.shape === shape ? restore(steps, saved.state) : restoreAtStepStart(steps, saved?.state);
    return state && typeof saved?.replay === "boolean" ? { state, replay: saved.replay } : null;
  } catch {
    return null;
  }
}

export function clearProgress(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
