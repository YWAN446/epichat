-- Open access (2026-12-14): anyone may use EpiChat under the terms of use, and the usability study is optional.
-- A profile now records the terms the person agreed to (with the confirmation that they are 18 or older) and
-- whether they take part in the study. consent_version and consented_at keep their meaning: the consent text a
-- person last agreed to when joining the study, and when. Apply after 0009 in the SQL editor, before deploying
-- the web app that reads the columns (the preview deployment shares this database); safe to run twice. Run it
-- once more after that deploy: it then also covers anyone who enrolled between the first run and the deploy.

alter table profiles add column if not exists terms_version text;
alter table profiles add column if not exists terms_agreed_at timestamptz;
alter table profiles add column if not exists study_choice text;
alter table profiles add column if not exists study_choice_at timestamptz;

alter table profiles drop constraint if exists profiles_study_choice_check;
alter table profiles add constraint profiles_study_choice_check check (study_choice in ('joined', 'declined'));

-- Who was in the study, and when: one row per answer, added and never changed. The profile holds only the
-- latest answer, and joining again overwrites consented_at, so the periods a person took part in are read from
-- here: from each 'joined' to the next 'declined'. Only what a person did inside such a period is study data.
create table if not exists study_membership (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  choice text not null check (choice in ('joined', 'declined')),
  -- The consent text agreed to, for 'joined'.
  consent_version text,
  at timestamptz not null default now()
);
create index if not exists study_membership_user_idx on study_membership (user_id, at);

-- Everyone enrolled while the study was required is in the study, since the day they consented. They keep no
-- terms recorded and an older consent version, so each is still asked on their next visit: to agree to the
-- terms, and whether to stay in the study now that it is optional.
update profiles set study_choice = 'joined', study_choice_at = consented_at
  where consented_at is not null and study_choice is null;
insert into study_membership (user_id, choice, consent_version, at)
  select p.user_id, 'joined', p.consent_version, p.consented_at from profiles p
  where p.consented_at is not null and not exists (select 1 from study_membership m where m.user_id = p.user_id);

-- Save what the first-steps page asked (the terms agreed to, the study choice, or both) and add the answer about
-- the study to study_membership, all or nothing. Creates the profile when there is none. Joining records the
-- consent text's version; saying no leaves consent_version and consented_at as they were.
create or replace function record_first_steps(
  p_user uuid, p_email text, p_terms_version text, p_study text, p_consent_version text, p_now timestamptz
) returns void language plpgsql as $$
begin
  if p_study is not null and p_study not in ('joined', 'declined') then
    raise exception 'unknown study choice: %', p_study;
  end if;
  if p_study = 'joined' and p_consent_version is null then
    raise exception 'joining the study needs the consent version';
  end if;

  insert into profiles (user_id, email, last_seen_at) values (p_user, p_email, p_now)
  on conflict (user_id) do update set email = excluded.email, last_seen_at = excluded.last_seen_at;

  if p_terms_version is not null then
    update profiles set terms_version = p_terms_version, terms_agreed_at = p_now where user_id = p_user;
  end if;

  if p_study is not null then
    update profiles set
      study_choice = p_study,
      study_choice_at = p_now,
      consent_version = case when p_study = 'joined' then p_consent_version else consent_version end,
      consented_at = case when p_study = 'joined' then p_now else consented_at end
    where user_id = p_user;
    insert into study_membership (user_id, choice, consent_version, at)
    values (p_user, p_study, case when p_study = 'joined' then p_consent_version end, p_now);
  end if;
end;
$$;

-- The same rule as 0001: row-level security on, the browser roles get nothing, the server role gets what the
-- store needs.
alter table study_membership enable row level security;
revoke execute on function record_first_steps(uuid, text, text, text, text, timestamptz) from public;
do $$
declare
  browser_role text;
begin
  foreach browser_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = browser_role) then
      execute format('revoke all on study_membership from %I', browser_role);
      execute format('revoke execute on function record_first_steps(uuid, text, text, text, text, timestamptz) from %I', browser_role);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on study_membership to service_role;
    grant usage, select on all sequences in schema public to service_role;
    grant execute on function record_first_steps(uuid, text, text, text, text, timestamptz) to service_role;
  end if;
end;
$$;

-- The kinds of 0009_tutorial.sql plus leaving the study and agreeing to the terms. Keep the list the same as
-- STEP_EVENT_KINDS in web/lib/enums.ts.
alter table step_events drop constraint if exists step_events_kind_check;
alter table step_events add constraint step_events_kind_check check (kind in (
  'conversation_started', 'turn', 'stage_reached', 'tool_called', 'tool_failed',
  'run_completed', 'run_failed', 'refusal', 'new_scenario', 'consent_given',
  'consent_declined', 'study_left', 'terms_agreed', 'web_search', 'web_fetch',
  'session_start', 'session_end', 'conversation_opened', 'conversation_resumed',
  'suggestion_used', 'card_expanded', 'chart_view_changed', 'series_downloaded',
  'export', 'feedback_given', 'scenario_panel_opened',
  'share_created', 'share_updated', 'share_revoked', 'share_opened',
  'profile_completed', 'profile_updated', 'memory_added', 'memory_updated', 'memory_removed', 'memory_toggled',
  'diagnostic_shown', 'option_chosen',
  'tutorial_started', 'tutorial_step', 'tutorial_finished', 'tutorial_ended', 'tutorial_offer_declined'
));
