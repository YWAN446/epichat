import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

import { STEP_EVENT_KINDS, STUDY_CHOICES } from "@/lib/enums";
import { createTestDb } from "./helpers";

const ALICE = "11111111-1111-1111-1111-111111111111";
const BOB = "22222222-2222-2222-2222-222222222222";
const CAROL = "33333333-3333-3333-3333-333333333333";
const FOLDER = "supabase/migrations";
const OPEN_ACCESS = readFileSync(path.join(FOLDER, "0010_open_access.sql"), "utf8");

/** The database as it is in production before this migration: 0001 to 0009 only. */
async function dbBefore(): Promise<PGlite> {
  const db = new PGlite();
  for (const file of readdirSync(FOLDER).sort().filter((name) => name < "0010")) await db.exec(readFileSync(path.join(FOLDER, file), "utf8"));
  return db;
}

type Membership = { choice: string; consent_version: string | null; at: string };
const membership = async (db: PGlite, user: string) =>
  (await db.query<Membership>("select choice, consent_version, to_char(at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as at from study_membership where user_id = $1 order by at, id", [user])).rows;
const profile = async (db: PGlite, user: string) =>
  (
    await db.query<Record<string, string | null>>(
      `select email, terms_version, study_choice, consent_version,
              to_char(terms_agreed_at at time zone 'UTC', 'YYYY-MM-DD') as terms_day,
              to_char(study_choice_at at time zone 'UTC', 'YYYY-MM-DD') as choice_day,
              to_char(consented_at at time zone 'UTC', 'YYYY-MM-DD') as consent_day
       from profiles where user_id = $1`,
      [user],
    )
  ).rows[0];
const record = (db: PGlite, user: string, email: string, terms: string | null, study: string | null, consent: string | null, now: string) =>
  db.query("select record_first_steps($1, $2, $3, $4, $5, $6)", [user, email, terms, study, consent, now]);

describe("the open-access migration (0010) on the database as it is", () => {
  it("marks everyone who consented while the study was required as in the study since that day, and nobody else", async () => {
    const db = await dbBefore();
    await db.query("insert into profiles (user_id, email, participant_type, consent_version, consented_at) values ($1, 'a@emory.edu', 'other', '2026-10-10', '2026-10-12T09:00:00Z')", [ALICE]);
    // A row without consent (the questionnaire's upsert could not make one, but the table allows it).
    await db.query("insert into profiles (user_id, email) values ($1, 'b@emory.edu')", [BOB]);
    await db.exec(OPEN_ACCESS);

    expect(await profile(db, ALICE)).toEqual({ email: "a@emory.edu", terms_version: null, terms_day: null, study_choice: "joined", choice_day: "2026-10-12", consent_version: "2026-10-10", consent_day: "2026-10-12" });
    expect(await membership(db, ALICE)).toEqual([{ choice: "joined", consent_version: "2026-10-10", at: "2026-10-12T09:00:00Z" }]);
    expect((await profile(db, BOB)).study_choice).toBeNull();
    expect(await membership(db, BOB)).toEqual([]);
  });

  it("run a second time, changes no answer given since and adds no second row, and catches whoever enrolled in between", async () => {
    const db = await dbBefore();
    await db.query("insert into profiles (user_id, email, consent_version, consented_at) values ($1, 'a@emory.edu', '2026-10-10', '2026-10-12T09:00:00Z')", [ALICE]);
    await db.exec(OPEN_ACCESS);
    // Alice leaves under the new code; Carol enrolls through the old code, still running until the deploy.
    await record(db, ALICE, "a@emory.edu", "2026-12-14", "declined", null, "2026-12-15T08:00:00Z");
    await db.query("insert into profiles (user_id, email, consent_version, consented_at) values ($1, 'c@emory.edu', '2026-10-10', '2026-12-14T23:00:00Z')", [CAROL]);
    await db.exec(OPEN_ACCESS);

    expect((await profile(db, ALICE)).study_choice).toBe("declined");
    expect(await membership(db, ALICE)).toEqual([
      { choice: "joined", consent_version: "2026-10-10", at: "2026-10-12T09:00:00Z" },
      { choice: "declined", consent_version: null, at: "2026-12-15T08:00:00Z" },
    ]);
    expect((await profile(db, CAROL)).study_choice).toBe("joined");
    expect(await membership(db, CAROL)).toEqual([{ choice: "joined", consent_version: "2026-10-10", at: "2026-12-14T23:00:00Z" }]);
  });

  it("accepts the two study answers and nothing else", async () => {
    const db = await createTestDb();
    await db.query("insert into profiles (user_id, email) values ($1, 'someone@gmail.com')", [BOB]);
    for (const choice of STUDY_CHOICES) await db.query("update profiles set study_choice = $2 where user_id = $1", [BOB, choice]);
    await expect(db.query("update profiles set study_choice = 'maybe' where user_id = $1", [BOB])).rejects.toThrow();
    await expect(db.query("insert into study_membership (user_id, choice) values ($1, 'maybe')", [BOB])).rejects.toThrow();
  });

  it("accepts every kind the app can write, the two new ones included", async () => {
    const db = await createTestDb();
    expect(STEP_EVENT_KINDS).toContain("study_left");
    expect(STEP_EVENT_KINDS).toContain("terms_agreed");
    for (const kind of STEP_EVENT_KINDS) await db.query("insert into step_events (user_id, kind) values ($1, $2)", [ALICE, kind]);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from step_events");
    expect(rows[0].n).toBe(STEP_EVENT_KINDS.length);
    await expect(db.query("insert into step_events (user_id, kind) values ($1, 'study_other')", [ALICE])).rejects.toThrow();
  });
});

describe("record_first_steps (the profile and the membership record, together)", () => {
  it("creates a profile for a new person who says no to the study, with the terms and no consent", async () => {
    const db = await createTestDb();
    await record(db, BOB, "someone@gmail.com", "2026-12-14", "declined", null, "2026-12-14T10:00:00Z");
    expect(await profile(db, BOB)).toEqual({ email: "someone@gmail.com", terms_version: "2026-12-14", terms_day: "2026-12-14", study_choice: "declined", choice_day: "2026-12-14", consent_version: null, consent_day: null });
    expect(await membership(db, BOB)).toEqual([{ choice: "declined", consent_version: null, at: "2026-12-14T10:00:00Z" }]);
  });

  it("keeps the whole history when a person joins, leaves and joins again: the periods are in the record, not in the profile", async () => {
    const db = await createTestDb();
    await record(db, ALICE, "a@emory.edu", "2026-12-14", "joined", "2026-12-14", "2026-12-14T10:00:00Z");
    await record(db, ALICE, "a@emory.edu", null, "declined", null, "2026-12-20T10:00:00Z");
    // Leaving keeps what was agreed to and the terms.
    expect(await profile(db, ALICE)).toEqual({ email: "a@emory.edu", terms_version: "2026-12-14", terms_day: "2026-12-14", study_choice: "declined", choice_day: "2026-12-20", consent_version: "2026-12-14", consent_day: "2026-12-14" });
    await record(db, ALICE, "a@emory.edu", null, "joined", "2027-01-05", "2027-01-10T10:00:00Z");
    expect(await profile(db, ALICE)).toMatchObject({ study_choice: "joined", choice_day: "2027-01-10", consent_version: "2027-01-05", consent_day: "2027-01-10", terms_version: "2026-12-14" });
    expect(await membership(db, ALICE)).toEqual([
      { choice: "joined", consent_version: "2026-12-14", at: "2026-12-14T10:00:00Z" },
      { choice: "declined", consent_version: null, at: "2026-12-20T10:00:00Z" },
      { choice: "joined", consent_version: "2027-01-05", at: "2027-01-10T10:00:00Z" },
    ]);
  });

  it("saves the terms alone without touching the study choice or the record, and keeps the questionnaire", async () => {
    const db = await createTestDb();
    await record(db, ALICE, "a@emory.edu", "2026-12-14", "joined", "2026-12-14", "2026-12-14T10:00:00Z");
    await db.query("update profiles set role = 'modeler', profile_completed_at = now() where user_id = $1", [ALICE]);
    await record(db, ALICE, "a@emory.edu", "2027-02-01", null, null, "2027-02-02T10:00:00Z");
    expect(await profile(db, ALICE)).toMatchObject({ terms_version: "2027-02-01", terms_day: "2027-02-02", study_choice: "joined", choice_day: "2026-12-14", consent_day: "2026-12-14" });
    expect((await db.query("select role from profiles where user_id = $1", [ALICE])).rows[0]).toEqual({ role: "modeler" });
    expect(await membership(db, ALICE)).toHaveLength(1);
  });

  it("saves nothing at all when part of it is refused", async () => {
    const db = await createTestDb();
    await expect(record(db, BOB, "someone@gmail.com", "2026-12-14", "maybe", null, "2026-12-14T10:00:00Z")).rejects.toThrow(/unknown study choice/);
    await expect(record(db, BOB, "someone@gmail.com", "2026-12-14", "joined", null, "2026-12-14T10:00:00Z")).rejects.toThrow(/consent version/);
    expect((await db.query("select count(*)::int as n from profiles")).rows[0]).toEqual({ n: 0 });
    expect((await db.query("select count(*)::int as n from study_membership")).rows[0]).toEqual({ n: 0 });
  });

  it("is the server's to call, not the browser's, and the record is closed to the browser roles", async () => {
    const db = await createTestDb({ roles: true });
    const can = async (sql: string, params: string[]) => (await db.query<{ allowed: boolean }>(`select ${sql} as allowed`, params)).rows[0].allowed;
    const fn = "record_first_steps(uuid, text, text, text, text, timestamptz)";
    expect(await can("has_function_privilege('service_role', $1, 'execute')", [fn])).toBe(true);
    for (const role of ["anon", "authenticated"]) {
      expect(await can("has_function_privilege($1, $2, 'execute')", [role, fn])).toBe(false);
      expect(await can("has_table_privilege($1, 'study_membership', 'select')", [role])).toBe(false);
    }
    expect((await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname = 'study_membership'")).rows[0].relrowsecurity).toBe(true);
  });
});
