import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { STEP_EVENT_KINDS, STUDY_CHOICES } from "@/lib/enums";
import { createTestDb } from "./helpers";

const ALICE = "11111111-1111-1111-1111-111111111111";
const BOB = "22222222-2222-2222-2222-222222222222";

describe("the open-access migration (0010)", () => {
  it("leaves the people already enrolled with no terms and no choice recorded, so each is asked", async () => {
    const db = await createTestDb();
    await db.query("insert into profiles (user_id, email, participant_type, consent_version, consented_at) values ($1, 'a@emory.edu', 'other', '2026-10-10', now())", [ALICE]);
    await db.exec(readFileSync("supabase/migrations/0010_open_access.sql", "utf8"));
    const { rows } = await db.query("select terms_version, terms_agreed_at, study_choice, study_choice_at, consent_version from profiles");
    expect(rows[0]).toEqual({ terms_version: null, terms_agreed_at: null, study_choice: null, study_choice_at: null, consent_version: "2026-10-10" });
  });

  it("accepts the two study answers and nothing else, and a profile for someone outside the study", async () => {
    const db = await createTestDb();
    await db.query("insert into profiles (user_id, email, terms_version, terms_agreed_at, study_choice, study_choice_at) values ($1, 'someone@gmail.com', '2026-12-14', now(), 'declined', now())", [BOB]);
    for (const choice of STUDY_CHOICES) await db.query("update profiles set study_choice = $2 where user_id = $1", [BOB, choice]);
    await expect(db.query("update profiles set study_choice = 'maybe' where user_id = $1", [BOB])).rejects.toThrow();
  });

  it("accepts every kind the app can write, the two new ones included, and can be applied twice", async () => {
    const db = await createTestDb();
    await db.exec(readFileSync("supabase/migrations/0010_open_access.sql", "utf8"));
    expect(STEP_EVENT_KINDS).toContain("study_left");
    expect(STEP_EVENT_KINDS).toContain("terms_agreed");
    for (const kind of STEP_EVENT_KINDS) await db.query("insert into step_events (user_id, kind) values ($1, $2)", [ALICE, kind]);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from step_events");
    expect(rows[0].n).toBe(STEP_EVENT_KINDS.length);
    await expect(db.query("insert into step_events (user_id, kind) values ($1, 'study_other')", [ALICE])).rejects.toThrow();
  });
});
