/** The optional institution or organization of a profile (manual testing, 2026-12-15): asked after sign-up, kept to understand who uses EpiChat, never given to the assistant. */
import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

import { PATCH } from "@/app/api/profile/route";
import { POST } from "@/app/api/profile/setup/route";
import { AffiliationTable } from "@/components/admin/AffiliationTable";
import { ProfileSetup } from "@/components/ProfileSetup";
import { ProfileSummary } from "@/components/tutorial/ProfileSummary";
import { loadAffiliations, summarizeAffiliations, type AffiliationRow } from "@/lib/admin/affiliations";
import { ProfilePanel } from "@/components/panel/ProfilePanel";
import { loadSettings } from "@/lib/config";
import { AFFILIATION_MAX } from "@/lib/enums";
import { en } from "@/lib/i18n/catalogue/en";
import { requireParticipant } from "@/lib/participant.server";
import { aboutBlock } from "@/lib/profile/about";
import { EMPTY_PROFILE, ProfilePatch, SetupInput, type ProfileFields } from "@/lib/profile/schema";
import { supabaseProfileStore } from "@/lib/profiles";
import { adminClient } from "@/lib/supabase/admin";
import { createTestDb } from "../db/helpers";
import { callOn, fakeAdmin } from "../helpers/fakeAdmin";

const USER = { id: "11111111-1111-1111-1111-111111111111", email: "student@emory.edu" };
const ROW = { user_id: USER.id, email: USER.email, participant_type: null, consent_version: null, consented_at: null, profile_completed_at: null };
const ANSWERS = { role: "student", experience: "none", goals: ["learning"] };
const read = (file: string) => readFileSync(file, "utf8");

describe("the question", () => {
  it("is optional, trimmed, blank as none, and at most 120 characters", () => {
    expect(AFFILIATION_MAX).toBe(120);
    expect(SetupInput.safeParse(ANSWERS).success).toBe(true);
    const named = SetupInput.safeParse({ ...ANSWERS, affiliation: "  Ministry of Health, Kenya " });
    expect(named.success && named.data.affiliation).toBe("Ministry of Health, Kenya");
    const blank = SetupInput.safeParse({ ...ANSWERS, affiliation: "   " });
    expect(blank.success && blank.data.affiliation).toBeNull();
    expect(SetupInput.safeParse({ ...ANSWERS, affiliation: "x".repeat(120) }).success).toBe(true);
    expect(SetupInput.safeParse({ ...ANSWERS, affiliation: "x".repeat(121) }).success).toBe(false);
    expect(ProfilePatch.safeParse({ affiliation: "Emory University" }).success).toBe(true);
    expect(ProfilePatch.safeParse({ affiliation: null }).success).toBe(true);
    // one line of text: a tab, a line break or a NUL (which the database refuses with an error) becomes a space (review)
    for (const [typed, kept] of [["Emory\nUniversity", "Emory University"], ["a\u0000b", "a b"], ["a\t\tb  c", "a b c"], ["\u0000", null]] as const) {
      const parsed = ProfilePatch.safeParse({ affiliation: typed });
      expect(parsed.success && parsed.data.affiliation).toBe(kept);
    }
    expect(SetupInput.safeParse({ ...ANSWERS, affiliation: `${"x".repeat(120)}\n\n` }).success).toBe(true);
    expect(ProfilePatch.safeParse({ affiliation: "Université de Genève · Institut de santé globale" }).success).toBe(true);
    expect(EMPTY_PROFILE.affiliation).toBeNull();
  });

  it("is in the questionnaire, marked optional, with what the answer is for", () => {
    const html = renderToStaticMarkup(createElement(ProfileSetup, { initial: { ...EMPTY_PROFILE, affiliation: "Emory University" }, prefillRole: null, diseases: [], completed: false, accountId: "u-1" }));
    expect(html).toContain('<label for="affiliation"');
    expect(html).toMatch(/Institution or organization <span[^>]*>\(optional\)<\/span>/);
    expect(html).toMatch(/<input id="affiliation"[^>]*value="Emory University"/);
    expect(html).toMatch(/<input id="affiliation"[^>]*maxLength="120"/);
    expect(html).not.toMatch(/<input id="affiliation"[^>]*required/);
    expect(html).toContain('<p id="affiliation-note" class="mt-1 text-sm text-ink-faint">This tells us who uses EpiChat. It is not given to the assistant.</p>');
    expect(en.profile.affiliationNote).toBe("This tells us who uses EpiChat. It is not given to the assistant.");
    // sent with the other answers, an empty box as none
    expect(read("components/ProfileSetup.tsx")).toContain("affiliation: affiliation.trim() || null");
  });

  it("can be changed in the Profile tab, and shows in the practice run's profile", () => {
    const panel = read("components/panel/ProfilePanel.tsx");
    for (const piece of ['set("affiliation", e.target.value)', "maxLength={AFFILIATION_MAX}", "{t.affiliationNote}", "patch.affiliation = draft.affiliation.trim() || null", 'aria-describedby="panel-affiliation-note"', 'id="panel-affiliation-note"']) expect(panel).toContain(piece);
    const tab = renderToStaticMarkup(createElement(ProfilePanel, { profile: { ...EMPTY_PROFILE, affiliation: "Emory University" }, diseases: [], memoryWrites: 0, onProfileChange: () => {}, onSectionOpen: () => {} }));
    expect(tab).toContain('<span class="text-xs font-medium text-ink-soft">Institution or organization</span>');
    expect(tab).toContain('<p id="panel-affiliation-note" class="mt-1 text-xs text-ink-faint">This tells us who uses EpiChat. It is not given to the assistant.</p>');
    const summary = (profile: ProfileFields) => renderToStaticMarkup(createElement(ProfileSummary, { profile, diseases: [] }));
    expect(summary({ ...EMPTY_PROFILE, affiliation: "Emory University" })).toContain("Emory University");
    expect(summary(EMPTY_PROFILE)).toMatch(/Institution or organization<\/dt><dd[^>]*>Not set/);
  });
});

describe("where the answer goes", () => {
  beforeEach(() => {
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({}) });
  });

  it("is saved with the questionnaire, and the event log gets only whether one was given", async () => {
    const admin = fakeAdmin({ profiles: [{ data: ROW }, { data: null }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    const response = await POST(new Request("http://localhost/api/profile/setup", { method: "POST", body: JSON.stringify({ ...ANSWERS, affiliation: " Emory University " }) }));
    expect(response.status).toBe(204);
    const update = admin.recorded.filter((r) => r.table === "profiles")[1].calls.find(([m]) => m === "update")?.[1][0] as Record<string, unknown>;
    expect(update.affiliation).toBe("Emory University");
    const events = callOn(admin.recorded, "step_events", "insert")?.[0] as { kind: string; meta: Record<string, unknown> }[];
    expect(events[0].meta.has_affiliation).toBe(true);
    expect(JSON.stringify(events)).not.toContain("Emory");
  });

  it("is saved empty as none, and changed or cleared from the Profile tab", async () => {
    const admin = fakeAdmin({ profiles: [{ data: ROW }, { data: null }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    await POST(new Request("http://localhost/api/profile/setup", { method: "POST", body: JSON.stringify(ANSWERS) }));
    const events = callOn(admin.recorded, "step_events", "insert")?.[0] as { meta: Record<string, unknown> }[];
    expect(events[0].meta.has_affiliation).toBe(false);

    const patched = fakeAdmin({ profiles: [{ data: null }, { data: { ...ROW, affiliation: "WHO" } }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(patched.client);
    const response = await PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify({ affiliation: "WHO" }) }));
    expect(response.status).toBe(200);
    expect(((await response.json()) as { profile: ProfileFields }).profile.affiliation).toBe("WHO");
    expect((callOn(patched.recorded, "profiles", "update")?.[0] as Record<string, unknown>).affiliation).toBe("WHO");
    const logged = callOn(patched.recorded, "step_events", "insert")?.[0] as { kind: string; meta: Record<string, unknown> }[];
    expect(logged).toEqual([expect.objectContaining({ kind: "profile_updated", meta: { fields: "affiliation" } })]);

    const cleared = fakeAdmin({ profiles: [{ data: null }, { data: ROW }], step_events: [{ data: null }] });
    vi.mocked(adminClient).mockReturnValue(cleared.client);
    await PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify({ affiliation: "  " }) }));
    expect((callOn(cleared.recorded, "profiles", "update")?.[0] as Record<string, unknown>).affiliation).toBeNull();
  });

  it("is read with the profile, from its own column", async () => {
    const { client, recorded } = fakeAdmin({ profiles: [{ data: { ...ROW, affiliation: "Emory University" } }] });
    expect((await supabaseProfileStore(client).get(USER.id))?.fields.affiliation).toBe("Emory University");
    expect(String(callOn(recorded, "profiles", "select")?.[0])).toMatch(/\baffiliation\b/);
  });

  it("is never given to the assistant", () => {
    const profile: ProfileFields = { ...EMPTY_PROFILE, role: "student", experience: "none", goals: ["learning"], decisions: "campaigns", affiliation: "Emory University", completedAt: "2026-12-15T10:00:00Z" };
    const block = aboutBlock(profile, []);
    expect(block).toContain("Role: student");
    expect(block).not.toMatch(/Emory University|affiliation|institution|organization/i);
    expect(read("lib/profile/about.ts")).not.toContain("affiliation");
  });
});

describe("the column (0011)", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createTestDb();
    await db.query("insert into profiles (user_id, email) values ($1, 'a@example.org')", [USER.id]);
  });

  it("is empty until answered and holds at most 120 characters", async () => {
    const before = await db.query<{ affiliation: string | null }>("select affiliation from profiles where user_id = $1", [USER.id]);
    expect(before.rows[0].affiliation).toBeNull();
    await db.query("update profiles set affiliation = $2 where user_id = $1", [USER.id, "x".repeat(120)]);
    await expect(db.query("update profiles set affiliation = $2 where user_id = $1", [USER.id, "x".repeat(121)])).rejects.toThrow();
  });

  it("can be applied twice", async () => {
    await db.exec(read("supabase/migrations/0011_affiliation.sql"));
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from information_schema.columns where table_name = 'profiles' and column_name = 'affiliation'");
    expect(rows[0].n).toBe(1);
  });
});

describe("the researcher page's list", () => {
  const p = (userId: string, affiliation: string | null, completed = true): AffiliationRow => ({ userId, affiliation, completed });

  it("counts people by answer, joining answers that differ only in capitals or spacing, without researcher accounts or people never asked", () => {
    const summary = summarizeAffiliations(
      [
        p("a", "Emory University"), p("b", "emory  university "), p("c", "Emory University"), p("d", "Ministry of Health"), p("e", "CDC"),
        p("f", null), p("g", "   "),
        p("h", "Emory University", false),      // has not saved the questionnaire: never asked
        p("r", "Emory University"),             // a researcher
      ],
      new Set(["r"]),
    );
    expect(summary).toEqual({ saved: 7, named: 5, rows: [{ name: "Emory University", people: 3 }, { name: "CDC", people: 1 }, { name: "Ministry of Health", people: 1 }] });
    expect(summarizeAffiliations([])).toEqual({ saved: 0, named: 0, rows: [] });
  });

  it("reads every profile, page after page", async () => {
    const pages: Record<number, unknown[]> = {
      0: Array.from({ length: 1000 }, (_, n) => ({ user_id: `u${n}`, affiliation: null, home_country: null, preferred_language: null, profile_completed_at: null })),
      1000: [{ user_id: "x", affiliation: "WHO", home_country: "CHE", preferred_language: "fr", profile_completed_at: "2026-12-15T10:00:00Z" }],
    };
    const calls: { select?: string } = {};
    const builder: Record<string, unknown> = {};
    builder.select = (columns: string) => ((calls.select = columns), builder);
    builder.order = () => builder;
    builder.range = async (from: number) => ({ data: pages[from] ?? [], error: null });
    const rows = await loadAffiliations({ from: () => builder } as unknown as SupabaseClient);
    expect(rows).toHaveLength(1001);
    expect(rows[1000]).toEqual({ userId: "x", affiliation: "WHO", homeCountry: "CHE", preferredLanguage: "fr", completed: true });
    expect(calls.select).toBe("user_id, affiliation, home_country, preferred_language, profile_completed_at");
    builder.range = async () => ({ data: null, error: { message: "down" } });
    await expect(loadAffiliations({ from: () => builder } as unknown as SupabaseClient)).rejects.toThrow(/down/);
  });

  it("shows the totals and one row per answer, behind the researcher check, and stands when the answers cannot be read", () => {
    const html = renderToStaticMarkup(createElement(AffiliationTable, { summary: { saved: 4, named: 3, rows: [{ name: "Emory University", people: 2 }, { name: "CDC", people: 1 }] } }));
    for (const piece of ["Saved the questionnaire", "Named an institution or organization", "Emory University", "CDC", "People"]) expect(html).toContain(piece);
    // people who saved the questionnaire before the question existed have no answer either: not counted as having left it empty (review)
    expect(html).not.toMatch(/Left it empty|Answered/);
    expect(html.match(/<tr/g)).toHaveLength(3);
    expect(renderToStaticMarkup(createElement(AffiliationTable, { summary: { saved: 2, named: 0, rows: [] } }))).toContain("Nobody has named an institution or organization yet.");
    const page = read("app/admin/page.tsx");
    expect(page.indexOf("notFound()")).toBeLessThan(page.indexOf("loadAffiliations(admin)"));
    expect(page).toContain("summarizeAffiliations(affiliationRows, researchers)");
    expect(page).toContain("The answers could not be read just now.");
    expect(page).toContain("people who saved the questionnaire before then were not asked");
  });
});

describe("what people are told, and the deploy steps", () => {
  it("the privacy notice says the answer is kept to know who uses EpiChat and is not given to the assistant", () => {
    const notice = read("../docs/privacy.html").replace(/\s+/g, " ");
    expect(notice).toContain("Three of them are not given to the assistant: the institution or organization you are with, the country you are based in and the language you prefer, if you choose to give them. Those answers tell us who uses EpiChat and which languages to support first.");
    expect(notice).toContain("your profile answers (except your institution or organization, the country you are based in and your preferred language) and what the assistant remembers about you");
  });

  it("the deploy notes say to run the migration before the code that reads the column", () => {
    const doc = read("docs/DEPLOY.md").replace(/\s+/g, " ");
    expect(doc).toContain("0011_affiliation.sql");
    expect(doc).toContain("run it after 0010, before that code deploys");
  });
});
