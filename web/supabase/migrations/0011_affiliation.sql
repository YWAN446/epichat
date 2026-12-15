-- The institution or organization a person is with (manual testing, 2026-12-15): an optional answer of the
-- questionnaire after sign-up, kept to understand who uses EpiChat. It is not given to the assistant.
-- Apply after 0010 in the SQL editor, BEFORE deploying the web app that reads the column (every profile read names
-- it, and the preview deployment shares this database); safe to run twice.

alter table profiles add column if not exists affiliation text check (char_length(affiliation) <= 120);
