import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The workspace's first effect is the one that resumes or starts the tutorial. A static render runs no effect, so the effects
// the workspace registers while it is called are kept here and the first is run by hand; every other component's are left alone.
const effects = vi.hoisted(() => ({ keeping: false, kept: [] as (() => void)[] }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  const useEffect: typeof react.useEffect = (effect, deps) => (effects.keeping ? void effects.kept.push(effect as () => void) : react.useEffect(effect, deps));
  return { ...react, useEffect };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/client/track", () => ({ track: vi.fn() }));

const { TutorialWorkspace } = await import("@/components/tutorial/TutorialWorkspace");
const { track } = await import("@/lib/client/track");
const { INITIAL, advance } = await import("@/lib/tutorial/machine");
const { loadRecording } = await import("@/lib/tutorial/recording");
const { KEY, progressShape, saveProgress } = await import("@/lib/tutorial/session");
const { STEPS } = await import("@/lib/tutorial/steps");
const { EMPTY_PROFILE } = await import("@/lib/profile/schema");
const { recordedIn } = await import("../helpers/recordings");
type Recording = NonNullable<ReturnType<typeof loadRecording>>;
type Locale = "en" | "es" | "fr" | "zh";

/** The workspace opened on a page, playing `recording` recorded in `spoken`: its effect that resumes or starts the tutorial, run once. */
function open(recording: Recording, spoken: Locale): void {
  effects.kept = [];
  function Reader() {
    effects.keeping = true;
    try {
      TutorialWorkspace({ recording, spoken, profile: EMPTY_PROFILE, replay: false, entry: "menu", contactEmail: "", languages: [] });
    } finally {
      effects.keeping = false;
    }
    return null;
  }
  renderToStaticMarkup(createElement(Reader));
  effects.kept[0]();
}

function stubStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  return store;
}

const started = () => vi.mocked(track).mock.calls.filter(([event]) => event.kind === "tutorial_started");

describe("the workspace on opening", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(track).mockClear();
  });

  it("with nothing saved, counts one start and keeps the progress under its recording's language", () => {
    const store = stubStorage();
    const spanish = recordedIn("es", loadRecording()!);
    open(spanish, "es");
    expect(started()).toHaveLength(1);
    expect(JSON.parse(store.get(KEY)!)).toEqual({ state: INITIAL, replay: false, shape: progressShape("es", spanish) });
  });

  it("with progress saved under another language's recording, as after a reload once the language was changed elsewhere, resumes it and counts no second start", () => {
    const store = stubStorage();
    const english = loadRecording()!;
    const saved = advance(STEPS, advance(STEPS, INITIAL, { type: "start" }, false), { type: "example" }, false);
    saveProgress(saved, false, progressShape("en", english));
    open(recordedIn("es", english), "es");
    expect(started()).toEqual([]);
    expect(vi.mocked(track)).not.toHaveBeenCalled();
    // nothing is saved over it until the participant does something
    expect(JSON.parse(store.get(KEY)!).shape).toBe(progressShape("en", english));
  });

  it("with progress saved under the same recording, as on a page in a language that plays the English one, counts no second start", () => {
    stubStorage();
    const english = loadRecording()!;
    saveProgress(advance(STEPS, INITIAL, { type: "start" }, false), true, progressShape("en", english));
    open(english, "en");
    expect(started()).toEqual([]);
  });
});
