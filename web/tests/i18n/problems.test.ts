import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The person, their language cookie and the moment the response began are the test's: reading the cookies after the
// response began throws, as it does on the server once the stream is under way.
const store = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  streaming: false,
  lookups: 0,
  user: null as { id: string; email: string; email_confirmed_at: string | null } | null,
}));

vi.mock("next/headers", () => {
  const late = () => {
    if (store.streaming) throw new Error("read after the response began");
  };
  return {
    cookies: async () => {
      late();
      return { get: (name: string) => (name === "epichat_lang" && store.cookie !== undefined ? { name, value: store.cookie } : undefined) };
    },
    headers: async () => {
      late();
      return { get: () => null };
    },
  };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        store.lookups += 1;
        return { data: { user: store.user } };
      },
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/lib/sim/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/sim/client")>()), createSimClient: vi.fn() }));
vi.mock("@/lib/counts/readImage", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/counts/readImage")>()), readCountsImage: vi.fn() }));
vi.mock("@/lib/consent", () => ({ loadConsent: vi.fn(async () => ({ version: "2026-10-07", markdown: "" })) }));
vi.mock("next/server", () => ({ after: vi.fn() }));
// the gate is the real one where the test says so; the routes' own failures are reached behind a gate that lets the person in
vi.mock("@/lib/participant.server", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/participant.server")>();
  return { ...real, requireParticipant: vi.fn(real.requireParticipant) };
});
// the reply's stream begins when handleChat is called
vi.mock("@/lib/chat/handleChat", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/chat/handleChat")>();
  return {
    ...real,
    handleChat: vi.fn(async (...args: Parameters<typeof real.handleChat>) => {
      store.streaming = true;
      return real.handleChat(...args);
    }),
  };
});

import { POST as chat } from "@/app/api/chat/route";
import { GET as listMemories } from "@/app/api/memories/route";
import { loadSettings } from "@/lib/config";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { examplesFor } from "@/lib/i18n/examples";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { requireParticipant } from "@/lib/participant.server";
import { TERMS_VERSION } from "@/lib/terms";
import { fakeAdmin } from "../helpers/fakeAdmin";
import { leaves } from "../helpers/i18n";
import { database, limitAnswers, routeAnswers, type RouteAnswer } from "../helpers/routeAnswers";

const OTHERS = ["es", "fr", "zh"] as const;
const RESEARCHER = "lead@emory.edu";
const STUDENT = "student@emory.edu";
const USER_ID = "11111111-1111-1111-1111-111111111111";
const real = await vi.importActual<typeof import("@/lib/participant.server")>("@/lib/participant.server");

/** Each sentence a person can be told when something fails, by its entry and its values, in `t`'s language. */
function sentences(t: Catalogue): Map<string, string> {
  const examples = examplesFor(t) as unknown as Record<string, unknown>;
  const at = (root: unknown, key: string) => key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], root);
  const out = new Map<string, string>();
  const areas = { problems: t.problems, chat: { composer: { tooLong: t.chat.composer.tooLong }, reply: { stoppedNothing: t.chat.reply.stoppedNothing } } };
  for (const [key, value] of leaves(areas)) {
    if (typeof value === "string") out.set(key, value);
    else for (const args of at(examples, key) as unknown[][]) out.set(`${key}(${JSON.stringify(args)})`, (value as (...a: unknown[]) => string)(...args));
  }
  return out;
}
const ENGLISH = sentences(en);

/** The same sentence in `locale`, found by the English one: the entry it comes from, with the same values. */
function translated(locale: Locale, english: string): string {
  const ids = [...ENGLISH].filter(([, text]) => text === english).map(([id]) => id);
  if (ids.length === 0) throw new Error(`No entry writes "${english}"`);
  const theirs = sentences(catalogueFor(locale));
  const texts = new Set(ids.map((id) => theirs.get(id)));
  expect([...texts], english).toHaveLength(1);
  return [...texts][0]!;
}

function person(email: string | null, cookie?: Locale) {
  store.cookie = cookie;
  store.user = email === null ? null : { id: USER_ID, email, email_confirmed_at: "2026-10-01T12:00:00Z" };
}

/** The gate that lets the person in; the language is the route's to read. */
function letIn() {
  vi.mocked(requireParticipant).mockImplementation(async () => ({ ok: true, user: { id: USER_ID, email: store.user!.email }, settings: loadSettings() }));
}

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => {
  vi.mocked(console.error).mockRestore();
});
beforeEach(() => {
  Object.assign(store, { cookie: undefined, streaming: false, lookups: 0, user: null });
  vi.unstubAllEnvs();
  vi.stubEnv("RESEARCHER_EMAILS", RESEARCHER);
  vi.stubEnv("OFFERED_LANGUAGES", "en");
  vi.mocked(requireParticipant).mockImplementation(real.requireParticipant);
});

describe("what a route answers when something fails", () => {
  let english: RouteAnswer[];
  beforeAll(async () => {
    person(STUDENT);
    letIn();
    english = await routeAnswers();
  });

  const sameAnswers = (answers: RouteAnswer[], locale: Locale) => {
    expect(answers).toHaveLength(english.length);
    answers.forEach((answer, index) => {
      const was = english[index];
      expect({ file: answer.file, status: answer.status, code: answer.code }, was.message).toEqual({ file: was.file, status: was.status, code: was.code });
      expect(answer.message, `${was.file}: ${was.message}`).toBe(translated(locale, was.message));
      if (locale !== "en") expect(answer.message).not.toBe(was.message);
    });
  };

  it.each(OTHERS)("in %s, to a researcher, though the language is offered to nobody else", async (locale) => {
    person(RESEARCHER, locale);
    letIn();
    sameAnswers(await routeAnswers(), locale);
    expect(store.lookups).toBe(0);                     // the route knows who is signed in: nobody is looked up again
  });

  it.each(OTHERS)("in %s, to a person it is offered to", async (locale) => {
    vi.stubEnv("OFFERED_LANGUAGES", `en,${locale}`);
    person(STUDENT, locale);
    letIn();
    sameAnswers(await routeAnswers(), locale);
  });

  it.each(OTHERS)("in English, to a person %s is not offered to", async (locale) => {
    person(STUDENT, locale);
    letIn();
    expect(await routeAnswers()).toEqual(english);
  });

  it.each(LOCALES)("in %s, when the picture of counts finds no message left today, or the month's budget used", async (locale) => {
    vi.stubEnv("OFFERED_LANGUAGES", "en,es,fr,zh");
    person(STUDENT, locale);
    letIn();
    const t = catalogueFor(locale).problems.limits;
    expect(await limitAnswers()).toEqual([
      { file: "app/api/counts/read/route.ts", status: 429, code: undefined, message: t.daily(40) },
      { file: "app/api/counts/read/route.ts", status: 429, code: undefined, message: t.monthlyBudget },
    ]);
  });
});

describe("the gate's refusals", () => {
  const enrolled = { user_id: USER_ID, email: STUDENT, participant_type: "other", terms_version: TERMS_VERSION, study_choice: "declined", consent_version: null, consented_at: null };
  const ask = async (profile: Record<string, unknown> | null) => {
    database(fakeAdmin({ profiles: [{ data: profile }] }).client);
    const response = await listMemories();
    return { status: response.status, ...((await response.json()) as object) };
  };

  it.each(LOCALES)("in %s, say what is missing, and look the person up once", async (locale) => {
    vi.stubEnv("OFFERED_LANGUAGES", "en,es,fr,zh");
    const t = catalogueFor(locale).problems.refusals;
    person(STUDENT, locale);
    expect(await ask(null)).toEqual({ status: 403, code: "consent_required", message: t.consent });
    expect(await ask(enrolled)).toEqual({ status: 403, code: "profile_required", message: t.profile });
    store.user = { id: USER_ID, email: STUDENT, email_confirmed_at: null };
    expect(await ask(null)).toEqual({ status: 403, code: "email_not_allowed", message: t.forbidden });
    expect(store.lookups).toBe(3);
    person(null, locale);
    expect(await ask(null)).toEqual({ status: 401, code: "not_signed_in", message: t.sign_in });
  });

  it("in a language offered to researchers only, to a researcher, and in English to anyone else", async () => {
    person(RESEARCHER, "zh");
    expect(await ask(null)).toMatchObject({ code: "consent_required", message: catalogueFor("zh").problems.refusals.consent });
    expect(store.lookups).toBe(1);
    person(STUDENT, "zh");
    expect(await ask(null)).toMatchObject({ code: "consent_required", message: en.problems.refusals.consent });
    person(null, "zh");
    expect(await ask(null)).toMatchObject({ code: "not_signed_in", message: en.problems.refusals.sign_in });
  });
});

describe("the chat's route", () => {
  const complete = { user_id: USER_ID, email: RESEARCHER, participant_type: "other", terms_version: TERMS_VERSION, study_choice: "declined", consent_version: null, consented_at: null, profile_completed_at: "2026-10-02T00:05:00Z" };
  /** The stream's events for a body the chat cannot read. */
  const unreadable = async () => {
    database(fakeAdmin({ profiles: [{ data: complete }] }).client);
    const response = await chat(new Request("http://localhost/api/chat", { method: "POST", body: "not json" }));
    expect(response.status).toBe(200);
    const text = await response.text();
    return text.split("\n\n").filter(Boolean).map((line) => JSON.parse(line.replace(/^data: /, "")) as Record<string, unknown>);
  };

  it.each(OTHERS)("reads the language before the stream begins, and looks the person up once: in %s to a researcher", async (locale) => {
    person(RESEARCHER, locale);
    expect(await unreadable()).toEqual([{ type: "error", code: "bad_request", message: catalogueFor(locale).problems.chat.unreadable }]);
    expect(store.streaming).toBe(true);
    expect(store.lookups).toBe(1);
  });

  it.each(OTHERS)("answers in %s to a person it is offered to, and in English to one it is not", async (locale) => {
    vi.stubEnv("OFFERED_LANGUAGES", `en,${locale}`);
    person(STUDENT, locale);
    expect(await unreadable()).toEqual([{ type: "error", code: "bad_request", message: catalogueFor(locale).problems.chat.unreadable }]);
    vi.stubEnv("OFFERED_LANGUAGES", "en");
    store.streaming = false;
    expect(await unreadable()).toEqual([{ type: "error", code: "bad_request", message: en.problems.chat.unreadable }]);
    expect(store.lookups).toBe(2);
  });
});

describe("the limits, written as every count is", () => {
  it.each(LOCALES)("in %s, write 12,345", (locale) => {
    const t = catalogueFor(locale);
    for (const sentence of [t.chat.composer.tooLong(12_345), t.problems.routes.memoryFull(12_345), t.problems.limits.daily(12_345)]) {
      expect(sentence).toContain("12,345");
    }
  });
});
