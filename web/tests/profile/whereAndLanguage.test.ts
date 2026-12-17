/** The optional country a person is based in and the language they prefer (the owner's list for the week of 2026-12-14): asked after sign-up, kept to understand who uses EpiChat, never given to the assistant. */
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

import { PATCH } from "@/app/api/profile/route";
import { POST } from "@/app/api/profile/setup/route";
import { AffiliationTable, HOME_COUNTRY, LANGUAGE } from "@/components/admin/AffiliationTable";
import { ProfilePanel, draftOf, patchOf } from "@/components/panel/ProfilePanel";
import { ProfileSetup } from "@/components/ProfileSetup";
import { ProfileSummary } from "@/components/tutorial/ProfileSummary";
import { summarizeAffiliations, summarizeHomeCountries, summarizeLanguages, type AffiliationRow } from "@/lib/admin/affiliations";
import { countryIso3For, countryOptions } from "@/lib/client/profile";
import { loadSettings } from "@/lib/config";
import { en } from "@/lib/i18n/catalogue/en";
import { LANGUAGES, LANGUAGE_MAX, languageCodeFor, languageCodeOrText, languageLabel, languageOption } from "@/lib/languages";
import { requireParticipant } from "@/lib/participant.server";
import { aboutBlock } from "@/lib/profile/about";
import { HOME_COUNTRIES, homeCountryIso3For, homeCountryOptions, isHomeCountry } from "@/lib/profile/homeCountry";
import { EMPTY_PROFILE, ProfilePatch, SetupInput, type ProfileFields } from "@/lib/profile/schema";
import { supabaseProfileStore } from "@/lib/profiles";
import { adminClient } from "@/lib/supabase/admin";
import { createTestDb } from "../db/helpers";
import { callOn, fakeAdmin } from "../helpers/fakeAdmin";

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "student@emory.edu" };
const ROW = { user_id: USER.id, email: USER.email, participant_type: null, consent_version: null, consented_at: null, profile_completed_at: null };
const ANSWERS = { role: "student", experience: "none", goals: ["learning"] };
const read = (file: string) => readFileSync(file, "utf8");

describe("the list of languages", () => {
  it("has each language once, in the order of its English name", () => {
    const codes = LANGUAGES.map((language) => language.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[a-z]{2}$/);
    const names = LANGUAGES.map((language) => language.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    for (const language of LANGUAGES) expect(language.native.length).toBeGreaterThan(0);
    for (const code of ["en", "es", "fr", "pt", "ar", "zh", "hi", "sw", "ht", "rw", "ps", "si"]) expect(codes).toContain(code);
    // no two languages answer to the same name, in English, in the language itself or by another name
    const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const every = LANGUAGES.flatMap((language) => [...new Set([language.name, language.native, ...(language.also ?? [])].map(fold))]);
    expect(new Set(every).size).toBe(every.length);
    for (const name of every) expect(codes).not.toContain(name);
  });

  it("finds a language by its English name, its own name or another name it goes by, whatever the capitals and accents", () => {
    for (const typed of ["Spanish", " spanish ", "Español", "ESPAÑOL", "espanol", "Castellano"]) expect(languageCodeFor(typed)).toBe("es");
    expect(languageCodeFor("中文")).toBe("zh");
    expect(languageCodeFor("Kiswahili")).toBe("sw");
    // other names for one language are counted as that language
    for (const [typed, code] of [["Bangla", "bn"], ["farsi", "fa"], ["Tagalog", "tl"], ["Mandarin", "zh"], ["Melayu", "ms"], ["Kreyòl", "ht"], ["हिंदी", "hi"]]) expect(languageCodeFor(typed)).toBe(code);
    expect(languageCodeFor("Klingon")).toBeNull();
    expect(languageCodeFor("   ")).toBeNull();
  });

  it("takes a code only exactly as it is stored: two capital letters are a name, not a code", () => {
    for (const language of LANGUAGES) expect(languageCodeFor(language.code)).toBe(language.code);
    // Ha and So are languages of their own, not Hausa and Somali
    for (const typed of ["Ha", "So", "ES", "Id", "IT"]) expect(languageCodeFor(typed)).toBeNull();
    expect(languageCodeOrText("Ha")).toBe("Ha");
  });

  it("suggests each language by its English name, with its own name beside it", () => {
    expect(languageOption({ name: "Spanish", native: "Español" })).toBe("Spanish (Español)");
    expect(languageOption({ name: "English", native: "English" })).toBe("English");
    // the line some browsers show and search alone holds the English name too
    for (const language of LANGUAGES) expect(languageOption(language).startsWith(language.name)).toBe(true);
  });

  it("keeps a language outside the list as typed, and shows a stored answer by name", () => {
    expect(languageCodeOrText(" Français ")).toBe("fr");
    expect(languageCodeOrText(" Wolof ")).toBe("Wolof");
    expect(languageLabel("fr")).toBe("French");
    expect(languageLabel("Wolof")).toBe("Wolof");
    expect(languageLabel(null)).toBe("");
    // what the box shows for a stored answer is found again when the form is saved unchanged
    for (const language of LANGUAGES) expect(languageCodeFor(languageLabel(language.code))).toBe(language.code);
  });
});

describe("the countries a person can be based in", () => {
  it("are the list's countries and areas, without the groups of countries a simulation can be about", () => {
    expect(Object.keys(HOME_COUNTRIES)).toHaveLength(237);
    expect(homeCountryOptions(en)).toHaveLength(237);
    for (const group of ["WLD", "HIC", "AFR", "LDC", "SP1"]) {
      // still a place to simulate, and never where a person lives
      expect(countryOptions(en).some((option) => option.iso3 === group)).toBe(true);
      expect(isHomeCountry(group)).toBe(false);
      expect(SetupInput.safeParse({ ...ANSWERS, homeCountry: group }).success).toBe(false);
      expect(ProfilePatch.safeParse({ homeCountry: group }).success).toBe(false);
      expect(ProfilePatch.safeParse({ countryInterest: group }).success).toBe(true);
    }
    expect(homeCountryIso3For(en, "World")).toBeNull();
    expect(countryIso3For(en, "World")).toBe("WLD");
    for (const iso3 of ["KEN", "USA", "BRA", "TWN", "XKX", "PSE"]) expect(isHomeCountry(iso3)).toBe(true);
  });

  it("every one the form accepts is a code the column accepts", () => {
    // the column's check in migration 0013
    for (const iso3 of Object.keys(HOME_COUNTRIES)) {
      expect(iso3).toMatch(/^[A-Z]{3}$/);
      expect(SetupInput.safeParse({ ...ANSWERS, homeCountry: iso3 }).success).toBe(true);
    }
    expect(read("supabase/migrations/0013_home_country_language.sql")).toContain("home_country ~ '^[A-Z]{3}$'");
  });

  it("are found by code, by the list's name or by the name people use, whatever the capitals and accents", () => {
    for (const typed of ["KEN", "ken", "Kenya", " kenya "]) expect(homeCountryIso3For(en, typed)).toBe("KEN");
    for (const [typed, iso3] of [
      ["United States of America", "USA"], ["United States", "USA"], ["usa", "USA"], ["US", "USA"], ["UK", "GBR"], ["United Kingdom", "GBR"],
      ["Russia", "RUS"], ["South Korea", "KOR"], ["Vietnam", "VNM"], ["Viet Nam", "VNM"], ["Turkey", "TUR"], ["Türkiye", "TUR"], ["Turkiye", "TUR"],
      ["Taiwan", "TWN"], ["Iran", "IRN"], ["Tanzania", "TZA"], ["Cote d'Ivoire", "CIV"], ["Côte d\u2019Ivoire", "CIV"], ["Ivory Coast", "CIV"],
      ["DR Congo", "COD"], ["Congo", "COG"], ["Czech Republic", "CZE"], ["Czechia", "CZE"], ["The Netherlands", "NLD"],
    ]) expect([typed, homeCountryIso3For(en, typed)]).toEqual([typed, iso3]);
    for (const typed of ["", "   ", "Atlantis", "Georgia, USA"]) expect(homeCountryIso3For(en, typed)).toBeNull();
    // every name in the suggestion list is found again when the form is saved unchanged
    for (const option of homeCountryOptions(en)) expect(homeCountryIso3For(en, option.name)).toBe(option.iso3);
  });
});

describe("the two questions", () => {
  it("are optional; the country is one of the list's, the language one line of at most 40 characters", () => {
    expect(LANGUAGE_MAX).toBe(40);
    expect(SetupInput.safeParse(ANSWERS).success).toBe(true);
    const given = SetupInput.safeParse({ ...ANSWERS, homeCountry: "KEN", preferredLanguage: "  Swahili " });
    expect(given.success && [given.data.homeCountry, given.data.preferredLanguage]).toEqual(["KEN", "Swahili"]);
    for (const bad of ["Kenya", "ken", "XXX", ""]) expect(SetupInput.safeParse({ ...ANSWERS, homeCountry: bad }).success).toBe(false);
    expect(SetupInput.safeParse({ ...ANSWERS, homeCountry: null }).success).toBe(true);
    const blank = SetupInput.safeParse({ ...ANSWERS, preferredLanguage: "   " });
    expect(blank.success && blank.data.preferredLanguage).toBeNull();
    expect(SetupInput.safeParse({ ...ANSWERS, preferredLanguage: "x".repeat(40) }).success).toBe(true);
    expect(SetupInput.safeParse({ ...ANSWERS, preferredLanguage: "x".repeat(41) }).success).toBe(false);
    const oneLine = ProfilePatch.safeParse({ preferredLanguage: "Haitian\nCreole" });
    expect(oneLine.success && oneLine.data.preferredLanguage).toBe("Haitian Creole");
    expect(ProfilePatch.safeParse({ homeCountry: null, preferredLanguage: null }).success).toBe(true);
    expect([EMPTY_PROFILE.homeCountry, EMPTY_PROFILE.preferredLanguage]).toEqual([null, null]);
  });

  it("are in the questionnaire, marked optional, with what the answers are for", () => {
    const html = renderToStaticMarkup(createElement(ProfileSetup, { initial: { ...EMPTY_PROFILE, homeCountry: "KEN", preferredLanguage: "sw" }, prefillRole: null, completed: false, accountId: "u-1" }));
    expect(html).toMatch(/<label for="home-country"[^>]*>Country you are based in <span[^>]*>\(optional\)<\/span>/);
    expect(html).toMatch(/<label for="language"[^>]*>Preferred language <span[^>]*>\(optional\)<\/span>/);
    expect(html).toMatch(/<input id="home-country"[^>]*value="Kenya"/);
    expect(html).toMatch(/<input id="language"[^>]*value="Swahili"/);
    expect(html).toMatch(/<input id="language"[^>]*maxLength="40"/);
    expect(html).not.toMatch(/<input id="(home-country|language)"[^>]*required/);
    expect(html).toContain('<option value="Spanish" label="Spanish (Español)"');
    // its own list of countries, without the groups; and the browser's saved address is not offered, whose names the list may not have
    expect(html).toMatch(/<input id="home-country" list="home-country-options"[^>]*autoComplete="off"/);
    const homeList = html.slice(html.indexOf('<datalist id="home-country-options">'), html.indexOf("</datalist>", html.indexOf('<datalist id="home-country-options">')));
    expect(homeList).toContain('<option value="Kenya"');
    expect(homeList).not.toContain('value="World"');
    expect(homeList.match(/<option /g)).toHaveLength(237);
    expect(html).toContain(en.profile.whereNote.replace(/'/g, "&#x27;"));
    // no longer says the pages stay in English (the interface has other languages since stage 1)
    expect(en.profile.whereNote).toBe("These two answers tell us who uses EpiChat and which languages to support first. They are not given to the assistant.");
    // the country of interest is still its own question
    expect(html).toMatch(/<label for="country"[^>]*>Country of interest/);
    const form = read("components/ProfileSetup.tsx");
    expect(form).toContain("homeCountry: homeIso3, preferredLanguage: language.trim() || null");
    expect(form).toContain('homeCountry.trim() && !homeIso3 ? "homeCountry"');
    expect(form).toContain("const homeIso3 = homeCountryIso3For(texts, homeCountry);");
  });

  it("can be changed in the Profile tab, and show in the practice run's profile", () => {
    const panel = read("components/panel/ProfilePanel.tsx");
    for (const piece of [
      'set("homeCountry", e.target.value)', 'set("language", e.target.value)', "maxLength={LANGUAGE_MAX}", "{t.whereNote}",
      "const homeIso3 = homeCountryIso3For(texts, draft.homeCountry);", 'list="panel-home-country-options"', "setProblem(ownProblem(t.problems.homeCountry));",
    ]) expect(panel).toContain(piece);
    const tab = renderToStaticMarkup(createElement(ProfilePanel, { profile: { ...EMPTY_PROFILE, homeCountry: "KEN", preferredLanguage: "sw" }, memoryWrites: 0, onProfileChange: () => {}, onSectionOpen: () => {} }));
    expect(tab).toContain('<span class="text-xs font-medium text-ink-soft">Country you are based in</span>');
    expect(tab).toContain('<span class="text-xs font-medium text-ink-soft">Preferred language</span>');
    expect(en.profile.problems.homeCountry).toBe("Pick the country you are based in from the list.");
    expect(panel).not.toContain('autoComplete="country-name"');
    const summary = (profile: ProfileFields) => renderToStaticMarkup(createElement(ProfileSummary, { profile }));
    const filled = summary({ ...EMPTY_PROFILE, homeCountry: "KEN", preferredLanguage: "sw" });
    expect(filled).toMatch(/Country you are based in<\/dt><dd[^>]*>Kenya/);
    expect(filled).toMatch(/Preferred language<\/dt><dd[^>]*>Swahili/);
    expect(summary(EMPTY_PROFILE)).toMatch(/Country you are based in<\/dt><dd[^>]*>Not set/);
    expect(summary(EMPTY_PROFILE)).toMatch(/Preferred language<\/dt><dd[^>]*>Not set/);
  });
});

describe("saving the Profile tab", () => {
  const SAVED: ProfileFields = { ...EMPTY_PROFILE, role: "student", experience: "none", goals: ["learning"], completedAt: "2026-12-16T10:00:00Z" };
  const patch = (profile: ProfileFields, change: Partial<ReturnType<typeof draftOf>> = {}) => {
    const draft = { ...draftOf(en, profile), ...change };
    return patchOf(en, draft, profile, countryIso3For(en, draft.country), homeCountryIso3For(en, draft.homeCountry));
  };

  it("sends nothing when nothing was changed, whatever is stored", () => {
    expect(patch(SAVED)).toEqual({});
    expect(patch({ ...SAVED, homeCountry: "KEN", preferredLanguage: "sw" })).toEqual({});
    expect(patch({ ...SAVED, homeCountry: "TWN", preferredLanguage: "Wolof" })).toEqual({});
    for (const language of LANGUAGES) expect(patch({ ...SAVED, preferredLanguage: language.code })).toEqual({});
    for (const iso3 of Object.keys(HOME_COUNTRIES)) expect(patch({ ...SAVED, homeCountry: iso3 })).toEqual({});
  });

  it("sends only the answer that was changed or cleared", () => {
    const stored = { ...SAVED, homeCountry: "KEN", preferredLanguage: "sw" };
    expect(draftOf(en, stored)).toMatchObject({ homeCountry: "Kenya", language: "Swahili" });
    expect(patch(stored, { homeCountry: "south korea" })).toEqual({ homeCountry: "KOR" });
    expect(patch(stored, { language: " Français " })).toEqual({ preferredLanguage: "Français" });
    expect(patch(stored, { homeCountry: "  ", language: "" })).toEqual({ homeCountry: null, preferredLanguage: null });
    expect(patch(SAVED, { homeCountry: "Brazil", language: "Wolof" })).toEqual({ homeCountry: "BRA", preferredLanguage: "Wolof" });
  });
});

describe("where the answers go", () => {
  beforeEach(() => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({}) });
  });

  it("are saved with the questionnaire, the language as the list's code, and the event log gets only whether each was given", async () => {
    const admin = fakeAdmin({ profiles: [{ data: ROW }, { data: null }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    const response = await POST(new Request("http://localhost/api/profile/setup", { method: "POST", body: JSON.stringify({ ...ANSWERS, homeCountry: "KEN", preferredLanguage: " kiswahili " }) }));
    expect(response.status).toBe(204);
    const update = admin.recorded.filter((r) => r.table === "profiles")[1].calls.find(([m]) => m === "update")?.[1][0] as Record<string, unknown>;
    expect([update.home_country, update.preferred_language]).toEqual(["KEN", "sw"]);
    const events = callOn(admin.recorded, "step_events", "insert")?.[0] as { kind: string; meta: Record<string, unknown> }[];
    expect([events[0].meta.has_home_country, events[0].meta.has_language]).toEqual([true, true]);
    expect(JSON.stringify(events)).not.toMatch(/KEN|sw\b|swahili/i);
  });

  it("are saved empty as none, and a country that is not in the list is refused by name", async () => {
    const admin = fakeAdmin({ profiles: [{ data: ROW }, { data: null }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    await POST(new Request("http://localhost/api/profile/setup", { method: "POST", body: JSON.stringify({ ...ANSWERS, homeCountry: null, preferredLanguage: "" }) }));
    const update = admin.recorded.filter((r) => r.table === "profiles")[1].calls.find(([m]) => m === "update")?.[1][0] as Record<string, unknown>;
    expect([update.home_country, update.preferred_language]).toEqual([null, null]);
    const events = callOn(admin.recorded, "step_events", "insert")?.[0] as { meta: Record<string, unknown> }[];
    expect([events[0].meta.has_home_country, events[0].meta.has_language]).toEqual([false, false]);

    const refused = await POST(new Request("http://localhost/api/profile/setup", { method: "POST", body: JSON.stringify({ ...ANSWERS, homeCountry: "Kenya" }) }));
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ code: "bad_request", field: "homeCountry" });
    // the questionnaire shows the message under the box the route names
    expect(read("components/ProfileSetup.tsx")).toContain("homeCountry: t.problems.country");
    expect(en.profile.problems.country).toBe("Pick a country from the list.");
  });

  it("are changed or cleared from the Profile tab; a language outside the list is kept as typed", async () => {
    const patched = fakeAdmin({ profiles: [{ data: null }, { data: { ...ROW, home_country: "BRA", preferred_language: "Wolof" } }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(patched.client);
    const response = await PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify({ homeCountry: "BRA", preferredLanguage: " Wolof " }) }));
    expect(response.status).toBe(200);
    const profile = ((await response.json()) as { profile: ProfileFields }).profile;
    expect([profile.homeCountry, profile.preferredLanguage]).toEqual(["BRA", "Wolof"]);
    const update = callOn(patched.recorded, "profiles", "update")?.[0] as Record<string, unknown>;
    expect([update.home_country, update.preferred_language]).toEqual(["BRA", "Wolof"]);
    const logged = callOn(patched.recorded, "step_events", "insert")?.[0] as { kind: string; meta: Record<string, unknown> }[];
    expect(logged).toEqual([expect.objectContaining({ kind: "profile_updated", meta: { fields: "homeCountry,preferredLanguage" } })]);

    const cleared = fakeAdmin({ profiles: [{ data: null }, { data: ROW }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(cleared.client);
    await PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify({ homeCountry: null, preferredLanguage: "  " }) }));
    const emptied = callOn(cleared.recorded, "profiles", "update")?.[0] as Record<string, unknown>;
    expect([emptied.home_country, emptied.preferred_language]).toEqual([null, null]);
  });

  it("a language of the list typed in the Profile tab is kept as its code, by whichever name", async () => {
    for (const typed of [" Français ", "french", "Bangla", "Kiswahili"]) {
      const admin = fakeAdmin({ profiles: [{ data: null }, { data: ROW }], step_events: [{ data: null }] });
      vi.mocked(adminClient).mockReturnValue(admin.client);
      expect((await PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify({ preferredLanguage: typed }) }))).status).toBe(200);
      const update = callOn(admin.recorded, "profiles", "update")?.[0] as Record<string, unknown>;
      expect(update.preferred_language).toBe(languageCodeFor(typed));
      expect(update.preferred_language).toMatch(/^[a-z]{2}$/);
    }
  });

  it("a group of countries is refused as where a person is based, in the questionnaire and in the Profile tab", async () => {
    const refused = await POST(new Request("http://localhost/api/profile/setup", { method: "POST", body: JSON.stringify({ ...ANSWERS, homeCountry: "SP1" }) }));
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ code: "bad_request", field: "homeCountry" });
    expect((await PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify({ homeCountry: "WLD" }) }))).status).toBe(400);
  });

  it("are read with the profile, from their own columns", async () => {
    const { client, recorded } = fakeAdmin({ profiles: [{ data: { ...ROW, home_country: "KEN", preferred_language: "sw" } }] });
    const fields = (await supabaseProfileStore(client).get(USER.id))?.fields;
    expect([fields?.homeCountry, fields?.preferredLanguage]).toEqual(["KEN", "sw"]);
    const columns = String(callOn(recorded, "profiles", "select")?.[0]);
    expect(columns).toMatch(/\bhome_country\b/);
    expect(columns).toMatch(/\bpreferred_language\b/);
  });

  it("are never given to the assistant", () => {
    const profile: ProfileFields = { ...EMPTY_PROFILE, role: "student", experience: "none", goals: ["learning"], homeCountry: "KEN", preferredLanguage: "sw", completedAt: "2026-12-16T10:00:00Z" };
    const block = aboutBlock(profile, []);
    expect(block).toContain("Role: student");
    expect(block).not.toMatch(/Kenya|KEN|Swahili|\bsw\b|language|based/i);
    expect(read("lib/profile/about.ts")).not.toMatch(/homeCountry|preferredLanguage/);
    // the country of interest is the one the assistant is told
    expect(aboutBlock({ ...profile, countryInterest: "BRA" }, [])).toContain("Interest: Brazil");
  });
});

describe("the columns (0013)", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createTestDb();
    await db.query("insert into profiles (user_id, email) values ($1, 'a@example.org')", [USER.id]);
  });

  it("are empty until answered; the country is three capital letters, the language at most 40 characters", async () => {
    const before = await db.query<{ home_country: string | null; preferred_language: string | null }>("select home_country, preferred_language from profiles where user_id = $1", [USER.id]);
    expect(before.rows[0]).toEqual({ home_country: null, preferred_language: null });
    await db.query("update profiles set home_country = 'KEN', preferred_language = $2 where user_id = $1", [USER.id, "x".repeat(40)]);
    for (const bad of ["ken", "KE", "KENY", "K1N"]) await expect(db.query("update profiles set home_country = $2 where user_id = $1", [USER.id, bad])).rejects.toThrow();
    await expect(db.query("update profiles set preferred_language = $2 where user_id = $1", [USER.id, "x".repeat(41)])).rejects.toThrow();
    await db.query("update profiles set home_country = null, preferred_language = null where user_id = $1", [USER.id]);
  });

  it("can be applied twice", async () => {
    await db.exec(read("supabase/migrations/0013_home_country_language.sql"));
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from information_schema.columns where table_name = 'profiles' and column_name in ('home_country', 'preferred_language')");
    expect(rows[0].n).toBe(2);
  });
});

describe("the researcher page's lists", () => {
  const p = (userId: string, homeCountry: string | null, preferredLanguage: string | null, completed = true): AffiliationRow => ({ userId, affiliation: null, homeCountry, preferredLanguage, completed });
  const PEOPLE = [
    p("a", "KEN", "sw"), p("b", "KEN", "en"), p("c", "USA", "en"), p("d", null, "Wolof"), p("e", "BRA", " wolof "), p("f", null, null),
    p("h", "KEN", "sw", false),     // has not saved the questionnaire: never asked
    p("r", "KEN", "sw"),            // a researcher
  ];

  it("count people by country and by language, by name, without researcher accounts or people never asked", () => {
    expect(summarizeHomeCountries(PEOPLE, new Set(["r"]))).toEqual({ saved: 6, named: 4, rows: [{ name: "Kenya", people: 2 }, { name: "Brazil", people: 1 }, { name: "United States of America", people: 1 }] });
    expect(summarizeLanguages(PEOPLE, new Set(["r"]))).toEqual({ saved: 6, named: 5, rows: [{ name: "English", people: 2 }, { name: "Wolof", people: 2 }, { name: "Swahili", people: 1 }] });
    // the institutions' count is unchanged by the new answers
    expect(summarizeAffiliations(PEOPLE, new Set(["r"]))).toEqual({ saved: 6, named: 0, rows: [] });
    expect(summarizeHomeCountries([])).toEqual({ saved: 0, named: 0, rows: [] });
  });

  it("show each under its own words, behind the researcher check", () => {
    const countries = renderToStaticMarkup(createElement(AffiliationTable, { summary: { saved: 3, named: 2, rows: [{ name: "Kenya", people: 2 }] }, labels: HOME_COUNTRY }));
    for (const piece of ["Saved the questionnaire", "Named the country they are based in", "Country", "Kenya"]) expect(countries).toContain(piece);
    expect(countries).not.toContain("institution");
    const languages = renderToStaticMarkup(createElement(AffiliationTable, { summary: { saved: 3, named: 0, rows: [] }, labels: LANGUAGE }));
    expect(languages).toContain("Named a preferred language");
    expect(languages).toContain("Nobody has named a preferred language yet.");
    // the institutions' table keeps its words
    expect(renderToStaticMarkup(createElement(AffiliationTable, { summary: { saved: 1, named: 0, rows: [] } }))).toContain("Nobody has named an institution or organization yet.");
    const page = read("app/admin/page.tsx");
    expect(page.indexOf("notFound()")).toBeLessThan(page.indexOf("loadAffiliations(admin)"));
    expect(page).toContain("summarizeHomeCountries(affiliationRows, researchers)");
    expect(page).toContain("summarizeLanguages(affiliationRows, researchers)");
    expect(page).toContain("Countries and preferred languages");
  });
});

describe("what people are told, and the deploy steps", () => {
  it("the privacy notice names the two answers among those the assistant is not given", () => {
    const notice = read("../docs/privacy.html").replace(/\s+/g, " ");
    expect(notice).toContain("Three of them are not given to the assistant: the institution or organization you are with, the country you are based in and the language you prefer, if you choose to give them.");
    expect(notice).toContain("your profile answers (except your institution or organization, the country you are based in and your preferred language)");
  });

  it("the deploy notes say to run the migration before the code that reads the columns", () => {
    const doc = read("docs/DEPLOY.md").replace(/\s+/g, " ");
    expect(doc).toContain("0013_home_country_language.sql");
    expect(doc).toContain("run it after 0012, before that code deploys");
  });
});
