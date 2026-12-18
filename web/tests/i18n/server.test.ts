import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ cookie: undefined as string | undefined, accept: null as string | null, email: null as string | null, fail: false, lookups: 0 }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "epichat_lang" && store.cookie !== undefined ? { name, value: store.cookie } : undefined) }),
  headers: async () => ({ get: (name: string) => (name === "accept-language" ? store.accept : null) }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        store.lookups += 1;
        if (store.fail) throw new Error("down");
        return { data: { user: store.email ? { email: store.email } : null } };
      },
    },
  }),
}));

import { decideLocale, requestLocale } from "@/lib/i18n/server";

beforeEach(() => {
  Object.assign(store, { cookie: undefined, accept: null, email: null, fail: false, lookups: 0 });
  vi.unstubAllEnvs();
});

describe("decideLocale", () => {
  it("takes an offered cookie without looking anyone up", async () => {
    const isResearcher = vi.fn(async () => false);
    expect(await decideLocale({ cookie: "es", acceptLanguage: "fr", offeredSetting: ["en", "es"], isResearcher })).toBe("es");
    expect(isResearcher).not.toHaveBeenCalled();
  });
  it("gives a cookie for a language not offered to a researcher only", async () => {
    const base = { cookie: "zh", acceptLanguage: "fr", offeredSetting: ["en", "fr"] };
    expect(await decideLocale({ ...base, isResearcher: async () => true })).toBe("zh");
    expect(await decideLocale({ ...base, isResearcher: async () => false })).toBe("fr");
  });
  it("falls back to English when the lookup throws", async () => {
    const isResearcher = async (): Promise<boolean> => {
      throw new Error("down");
    };
    expect(await decideLocale({ cookie: "zh", acceptLanguage: null, offeredSetting: ["en"], isResearcher })).toBe("en");
  });
  it("does not look anyone up for a cookie that is not a catalogue language", async () => {
    const isResearcher = vi.fn(async () => true);
    expect(await decideLocale({ cookie: "de", acceptLanguage: null, offeredSetting: ["en"], isResearcher })).toBe("en");
    expect(isResearcher).not.toHaveBeenCalled();
  });
});

describe("requestLocale", () => {
  it("is English with no cookie and no browser language", async () => {
    expect(await requestLocale()).toBe("en");
  });
  it("takes an offered cookie", async () => {
    vi.stubEnv("OFFERED_LANGUAGES", "en,fr");
    store.cookie = "fr";
    expect(await requestLocale()).toBe("fr");
    expect(store.lookups).toBe(0);
  });
  it("ignores a cookie for a language not offered when nobody is signed in", async () => {
    store.cookie = "zh";
    store.accept = "es-MX";
    expect(await requestLocale()).toBe("en");
    expect(store.lookups).toBe(1);
  });
  it("uses the browser's language when it is offered", async () => {
    vi.stubEnv("OFFERED_LANGUAGES", "en,es");
    store.cookie = "zh";
    store.accept = "es-MX";
    expect(await requestLocale()).toBe("es");
  });
  it("gives a researcher a language that is not offered", async () => {
    vi.stubEnv("RESEARCHER_EMAILS", "r@example.org");
    store.cookie = "zh";
    store.email = "R@example.org";
    expect(await requestLocale()).toBe("zh");
  });
  it("does not give it to a signed-in person who is not a researcher", async () => {
    vi.stubEnv("RESEARCHER_EMAILS", "r@example.org");
    store.cookie = "zh";
    store.email = "other@example.org";
    expect(await requestLocale()).toBe("en");
  });
  it("takes the browser's offered language when the lookup throws", async () => {
    vi.stubEnv("OFFERED_LANGUAGES", "en,fr");
    store.cookie = "es";
    store.accept = "fr";
    store.fail = true;
    expect(await requestLocale()).toBe("fr");
    expect(store.lookups).toBe(1);
  });
  it("looks nobody up when the caller knows who is signed in: a researcher, a person who is not one, nobody", async () => {
    vi.stubEnv("RESEARCHER_EMAILS", "r@example.org");
    store.cookie = "zh";
    store.email = "other@example.org";      // what a lookup would find: never asked
    expect(await requestLocale({ email: "R@example.org" })).toBe("zh");
    expect(await requestLocale({ email: "other@example.org" })).toBe("en");
    expect(await requestLocale({ email: null })).toBe("en");
    vi.stubEnv("OFFERED_LANGUAGES", "en,zh");
    expect(await requestLocale({ email: "other@example.org" })).toBe("zh");
    expect(store.lookups).toBe(0);
  });
  it("is English when the lookup throws and the browser's language is not offered either", async () => {
    vi.stubEnv("OFFERED_LANGUAGES", "en,fr");
    store.cookie = "es";
    store.accept = "de";
    store.fail = true;
    expect(await requestLocale()).toBe("en");
  });
});
