-- Open access (2026-12-14): anyone may use EpiChat under the terms of use, and the usability study is optional.
-- A profile now records the terms the person agreed to (with the confirmation that they are 18 or older) and
-- whether they take part in the study. consent_version and consented_at keep their meaning: the consent text a
-- person agreed to when they joined the study, and when. Apply after 0009 in the SQL editor, before deploying the
-- web app that reads the columns (the preview deployment shares this database); safe to run twice.
--
-- Nothing is filled in for the people already enrolled: with no terms and no choice recorded, each is asked on
-- their next visit, like a new person.

alter table profiles add column if not exists terms_version text;
alter table profiles add column if not exists terms_agreed_at timestamptz;
alter table profiles add column if not exists study_choice text;
alter table profiles add column if not exists study_choice_at timestamptz;

alter table profiles drop constraint if exists profiles_study_choice_check;
alter table profiles add constraint profiles_study_choice_check check (study_choice in ('joined', 'declined'));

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
