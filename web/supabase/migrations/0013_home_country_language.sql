-- Where a person is based and the language they prefer (the owner's list for the week of 2026-12-14): two optional
-- answers of the questionnaire after sign-up, kept to understand who uses EpiChat and which languages to support first.
-- Neither is given to the assistant. The country is an ISO3 code; the language is a code from the app's list, or the
-- text as typed when it is not in the list.
-- Apply after 0012 in the SQL editor, BEFORE deploying the web app that reads the columns (every profile read names
-- them, and the preview deployment shares this database); safe to run twice.

alter table profiles add column if not exists home_country text check (home_country ~ '^[A-Z]{3}$');
alter table profiles add column if not exists preferred_language text check (char_length(preferred_language) <= 40);
