# Deploying and running the EpiChat web app

The app is the `web/` service of the repository. Sub-project 2 adds the `sim`
service beside it. Everything below is done once by the owner; the code never
creates projects or changes dashboard settings.

## 1. Supabase (EpiChat's own project)

1. Create a new project on the free plan. Region: US East.
2. SQL editor: paste and run `web/supabase/migrations/0001_init.sql`. It is
   safe to run twice. Later migrations are run in order by file name.
   Sub-project 3 adds `web/supabase/migrations/0002_turns.sql` (the
   `finish_turn` function and two scenario columns); run it the same way
   after 0001.
   Sub-project 4a adds `web/supabase/migrations/0003_recap.sql` (one more
   turn event kind, `recap`); run it after 0002, before the workspace code
   deploys, or every turn is rejected by `finish_turn`.
   Sub-project 4c adds `web/supabase/migrations/0004_reports.sql` (the
   `reports` table, two scenario columns, the sixth stage, and `finish_turn`
   linking reports); run it after 0003, twice, before the report code
   deploys, or `finish_turn` rejects the scenario's report fields.
   Sub-project 4e adds `web/supabase/migrations/0005_shares.sql` (the
   `shares` table, the four share step-event kinds, and
   `record_share_view`); run it after 0004, twice, before the share code
   deploys, or every share request fails. The same deploy carries
   `content/consent.md` at `version: 2026-10-09`, so every participant is
   shown the consent text once more on their next visit.
   Sub-project 4d adds `web/supabase/migrations/0006_profile_memory.sql` (the
   profile columns on `profiles`, the `memories` table, and six step-event
   kinds); run it after 0005, twice, before the profile code deploys, or
   every chat turn and every profile request fails on the new columns. The
   same deploy carries `content/consent.md` at `version: 2026-10-10`, so
   every participant passes the consent page and then the profile page once.
   The sim-parameters work (phases 3 and 4) adds
   `web/supabase/migrations/0007_run_diagnostics.sql` (the `runs.diagnostics`
   column and two step-event kinds, `diagnostic_shown` and `option_chosen`);
   run it after 0006, twice, before that code deploys, or every run row
   insert fails on the missing column (the run still answers, with `run_id`
   null and no comparison) and `finish_turn` rejects the two new step
   events.
   Open access adds `web/supabase/migrations/0010_open_access.sql` (on
   `profiles`: the terms agreed to and the choice about the usability study;
   the `study_membership` table and the `record_first_steps` function; two
   step-event kinds, `study_left` and `terms_agreed`); run it after 0009,
   before that code deploys, or no profile can be read (the server log says
   "profile read failed") and every signed-in person is sent to the
   first-steps page, which cannot save. Run it once more right after the
   deploy: it marks everyone who enrolled while the study was required as in
   the study since the day they consented, and the second run catches anyone
   who enrolled in between. The same deploy carries `content/consent.md` at
   `version: 2026-12-14`. Everyone already enrolled is asked once, on their
   next visit, to agree to the terms and to choose whether to stay in the
   study.
   The questionnaire's optional institution question adds
   `web/supabase/migrations/0011_affiliation.sql` (on `profiles`: one text
   column, `affiliation`); run it after 0010, before that code deploys, or
   no profile can be read (the server log says "profile read failed") and
   nobody gets past the first-steps page until it is run. It is safe to run
   twice.
   The Stop button adds `web/supabase/migrations/0012_turn_stops.sql` (the
   `turn_stops` table: one row per reply a person asked to stop, which the
   reply's own function looks for while it works). Run it after 0011, before
   or after that code deploys: until it is run, pressing Stop answers that
   the reply could not be stopped, and nothing else is affected. It is safe
   to run twice.
   The questionnaire's optional questions on the country a person is based
   in and the language they prefer add
   `web/supabase/migrations/0013_home_country_language.sql` (on `profiles`:
   two text columns, `home_country` and `preferred_language`). As 0011: run
   it after 0012, before that code deploys, or no profile can be read and
   nobody gets past the first-steps page until it is run. It is safe to run
   twice.
3. There are three ways in: an email address and a password, an emailed code,
   and Google (step 8). Every email carries a code and no link. The app has
   no page for an emailed link to land on, and mail scanners (Microsoft 365,
   which hosts Emory's mail) open every link on delivery, which spends a
   one-time link before its reader sees it. Never put
   `{{ .ConfirmationURL }}` in a template.
   - Authentication > Sign In / Providers > Email: set "Email OTP Length" to
     8. The app asks for exactly eight digits (`SIGN_IN_CODE_LENGTH` in
     `lib/signInCode.ts`); change both together. Keep "Confirm email" on.
     With it off, Supabase marks every new account as confirmed at once,
     so anyone could make a working account under any allowed address
     without reading its mail, and the server's check for a confirmed
     address (`lib/participant.ts`) would pass it. The form refuses to
     sign in such an account, but the setting is the protection.
   - The same panel: set "Minimum password length" to 8 and "Password
     requirements" to digits and letters. Leave "Require current password
     when changing password" off: "Forgot password?" sets the password
     after the emailed code, and a participant from before passwords has no
     current one. The form asks for eight
     characters, a letter (a to z), a number and a special character
     (`lib/password.ts`); Supabase has no setting for exactly that, and a
     stricter one (upper and lower case) would refuse passwords the form
     accepts. The special character is asked for by the form only.
   - Authentication > Emails: in both the "Confirm sign up" and "Magic link
     or OTP" templates, replace the body with:

         <h2>Sign in to EpiChat</h2>
         <p>Enter this code on the sign-in page: <strong>{{ .Token }}</strong></p>

     A new account (made with a password or by asking for a code) gets the
     signup template and a returning person who asks for a code gets the
     magic-link template. Both must be changed.
   - The "Reset password" template, which "Forgot password?" sends. Replace
     the body with:

         <h2>Set your EpiChat password</h2>
         <p>Enter this code on the sign-in page: <strong>{{ .Token }}</strong></p>
         <p>If you did not ask for this, ignore this email. Your password stays as it is.</p>

     Until this is done the email carries Supabase's default link, which
     leads to the home page and sets no password.
4. Authentication > URL Configuration: set the Site URL to the app's live
   address. Google sign-in (step 8) also needs redirect addresses.
5. Authentication > SMTP settings: turn on custom SMTP with Resend (host
   `smtp.resend.com`, port `465`, username `resend`, password = a Resend API
   key with sending access, sender = an address on a domain verified in
   Resend). The built-in mailer sends only 2 emails an hour.
6. Authentication > Rate limits: raise "emails per hour" to 100. Resend's free
   plan allows 100 a day.
7. Project settings > API keys: copy the project URL, the publishable key, and
   the secret key into the environment (section 3).
8. Google sign-in. The sign-in page shows "Continue with Google" only while
   the provider is on in this project (it reads the project's public
   settings once a minute, `lib/supabase/providers.ts`), so turning it on or
   off here needs no deploy.
   - Google Cloud console: create a project for EpiChat. Under "Google Auth
     Platform", set the app name, the support email, and the links to the
     home page, the privacy notice and the terms; publish the app ("In
     production"), or only the listed test users can sign in. The scopes are
     the three basic ones (openid, email, profile), which need no review.
   - Create an OAuth client of type "Web application". Authorised JavaScript
     origin: the app's live address. Authorised redirect URI: the callback
     address Supabase shows in its Google panel
     (`https://<project ref>.supabase.co/auth/v1/callback`).
   - Supabase, Authentication > Sign In / Providers > Google: turn it on and
     paste the client ID and the client secret.
   - Supabase, Authentication > URL Configuration > Redirect URLs: add
     `<the live address>/auth/callback` and
     `http://localhost:3000/auth/callback`. Without them Supabase sends the
     browser to the Site URL instead; the home page passes that on to the
     callback route, which covers the live address only.
   - Google's own page says "to continue to <project ref>.supabase.co".
     Showing EpiChat's address there needs a custom domain on the Supabase
     project, which is a paid add-on.
   - A person who signs in with Google and already has an account under the
     same confirmed address gets that same account: Supabase links the two.
     Who may use EpiChat is checked afterwards as for every way in, so a
     Google address outside `ALLOWED_EMAIL_DOMAINS` is signed out with the
     "cannot use EpiChat" notice.
9. The check that a person is at the sign-in page (a CAPTCHA). Sign-up is
   open to any address and every account spends the shared budget, so
   programs must not be able to make accounts. The check is Cloudflare
   Turnstile, which most people never see; Supabase verifies its answer.
   Once it is on in Supabase, every request that makes an account, signs in
   with a password or sends an email (a code, a confirmation, a password
   reset) is refused without a proof from the page; entering an emailed
   code, changing a password while signed in, and Google need none. Do the
   steps in this order, or nobody can sign in with an email address in
   between:
   - Cloudflare dashboard > Turnstile > Add widget: mode "Managed";
     hostnames: the app's live hostname and `localhost`. It gives a site key
     and a secret key.
   - Vercel: set `TURNSTILE_SITE_KEY` to the site key, for Production
     only, and redeploy. The sign-in page now runs the check and sends its
     proof; Supabase ignores the proof while the check is off there, so
     nothing changes for anyone yet. Check that signing in still works.
   - Wait a day before the next step, or at least a few hours. A sign-in
     page opened before the redeploy has no check in it, and once Supabase
     asks for the proof that page can only say "We could not sign you in"
     until it is reloaded.
   - Supabase, Authentication > Bot and Abuse Protection (Attack
     Protection): turn on "Enable CAPTCHA protection", choose Cloudflare
     Turnstile as the provider, paste the secret key, save. From now on the
     proof is required. Straight away, sign in with a password in a private
     window: if it is refused, the secret key is wrong; switch the setting
     off again and paste it anew. (Google is not affected either way.)
   - To switch it off: turn the Supabase setting off first, then remove
     `TURNSTILE_SITE_KEY`.
   What else the switch in Supabase changes, since every request to this
   project is checked, not only the live page's:
   - Preview deployments. Their hostnames are not in the widget's list, so
     email sign-in on a preview address is refused, with or without the
     site key there. Add a preview's hostname to the widget, and set the
     key for Preview, to sign in on it by email; Google works without.
   - Local runs against this project. Put the site key in `web/.env.local`
     and open the app as `localhost` (not `127.0.0.1`, which the widget's
     list does not cover).
   - Anything that signs in through Supabase's API and not through the
     page, with a password or an emailed code (a test script, for
     instance), is refused.
   A person whose browser blocks Cloudflare's script is told the check
   could not be done, and can still use Google.

## 2. Anthropic

Used by the web app from sub-project 3 on (every chat turn) and by the sim
service's parameter repair. Create a workspace for EpiChat in the Anthropic
Console, create an API key in it (`ANTHROPIC_API_KEY`), and set the
workspace's monthly spend limit a little above `MONTHLY_BUDGET_USD` as the
backstop.

## 3. Environment

`web/.env.local` for local runs; the same variables go into Vercel for
Production and Preview. Copy `web/.env.example` and fill in the Supabase keys,
`CONTACT_EMAIL`, `RESEARCHER_EMAILS` (the addresses that may open `/admin`),
and `CRON_SECRET` (any long random string; Vercel sends it as a bearer token
with every cron request, and `/api/health` reports the enrollment count only
to that bearer). Every other setting has a default.

`ALLOWED_EMAIL_DOMAINS` says who may use EpiChat: email domains separated by
commas (the default is `emory.edu`), or `*` for any address. Opening EpiChat
to everyone is this one setting: set it to `*` in Vercel (Production and
Preview) and redeploy. Do it only once the open-access code is live: code
from before it reads `*` as a domain name, admits nobody, and signs everyone
out. Until the setting is the star, the sign-in page says EpiChat is for
addresses at a participating institution, while the website already says
anyone can use it, so set it in the same sitting as the release. An address must still be confirmed, whatever its
domain. More people press on `MONTHLY_BUDGET_USD` and `DAILY_TURNS_PER_USER`,
and on the email limits (Supabase's hourly limit, and the sender's daily
allowance at Resend): check them before opening. To keep automated sign-ups
out, Supabase offers a CAPTCHA under Authentication > Attack Protection; the
sign-in form does not send a CAPTCHA token today, so switching it on needs a
change to the form first.

`UN_API_KEY` is the UN Population Data Portal bearer for `fetch_demographics`.
Empty is allowed: the live call then goes without a bearer, and a failure
falls back to the simulation service's CSV demographics. Set it in Vercel
(Production and Preview) and in `web/.env.local` before the agent-core
deploy; the key is the owner's UN Population Data Portal bearer (see
`UN_API_KEY` in `.env.example`).

## 4. Vercel

Done on 2026-10-08: project `epichat` in the owner's personal account, live at
`https://epichat-ai.vercel.app` (`epichat-psi.vercel.app` is the
auto-assigned alias and also works). The single-service config was accepted on
the Hobby plan as written.

1. From the repository root, `npx vercel link --yes --project epichat`. The
   project root is the repository root; `vercel.json` there defines the `web`
   service. Leave the Root Directory setting empty. Linking also connected
   the GitHub repository, so every push to `main` is a production deploy and
   a push to any other branch is a preview.
2. Environment variables: either Settings > Environment Variables in the
   dashboard, or from the repository root,
   `printf '%s' "<value>" | npx vercel env add NAME production,preview --yes`
   (add `--sensitive` for keys). The variables are the set ones in section 3.
3. `npx vercel deploy` prints a preview address; `npx vercel deploy --prod`
   puts the current code live. A project's very first deployment goes to
   production regardless. Preview addresses sit behind Vercel Authentication:
   open them in a browser signed in to Vercel. The production address is
   public.
4. After the first live deploy, Settings > Cron Jobs: confirm `/api/health`
   runs daily. Then set the Supabase Site URL (section 1.4) to the live address.
   The daily cron response also reports the simulation service's health
   (section 7).
5. Keep the Hobby plan for the pilot. Do not turn on Password Protection; it
   adds a monthly charge.

## 5. Verification after a deploy

- Open the preview address: it redirects to `/sign-in`.
- Sign in with an allowed address; the code arrives from the Resend sender.
- "Before you start" appears: two boxes (18 or older; the terms of use and
  the privacy notice, each a link to the website), then the usability study
  with two buttons that look the same. Pressed before both boxes are ticked,
  a button moves to the box that is missing. "Join the study" and "Use
  EpiChat without joining" both lead on, to the profile questions the first
  time and then to `/chat`. "Sign out" beside the address leaves without
  answering.
- Someone enrolled before open access is told that they are taking part and
  why they are asked again, with "Stay in the study" and "Leave the study
  and keep using EpiChat".
- Table Editor: `profiles` has the row with `terms_version` and
  `study_choice`; `study_membership` has one row for the answer;
  `step_events` has `terms_agreed`, then `consent_given` or
  `consent_declined`, and `session_start`; `sessions` has a row with the browser's user agent.
- `/api/health` answers 401 to a browser once `CRON_SECRET` is set, and
  `{"ok":true,"participants":N}` when called with
  `Authorization: Bearer <CRON_SECRET>` (as the Vercel cron does). Without
  `CRON_SECRET` it answers `{"ok":true}` to anyone and reports no count.
- `/admin` opens for an address in `RESEARCHER_EMAILS` and is a 404 for
  anyone else.

## 5b. Sign-in verification

On the live address, with the settings of sections 1.3 and 1.8 done.

- The sign-in page opens on email and password, with "Email me a sign-in
  code instead", "Forgot password?" and "New here? Create an account".
  "Continue with Google" shows only once Google is on in Supabase.
- **Emailed code, as before.** A participant from before passwords types the
  address, presses "Email me a sign-in code instead", and signs in with the
  code.
- **A first password for that participant.** "Forgot password?", the code
  from the email, a new password: the chat opens with the same conversations
  as before. Sign out and sign in with the password.
- **A new account.** "Create an account" with a new allowed address: the
  rules tick off while typing; the email carries a code and no link; the
  code opens the first-steps page ("Before you start"). The same address again is told that the
  account exists.
- **A wrong password** says the email and password do not match and names
  the other two ways in. An unconfirmed account that signs in is sent a new
  code and asked for it.
- **A password from before the address was confirmed does not survive.**
  Anyone can ask Supabase for an account under someone else's address with
  a password of their own; they cannot confirm it, and the form replaces
  that password when the address is confirmed (`lib/signIn/flows.ts`). To
  check: "Create an account" for a new allowed address with password A, and
  do not enter the code. Reload, "Email me a sign-in code instead" for the
  same address, enter that code, sign out. Signing in with password A must
  now fail. Then: "Create an account" again for another new address with
  password A and no code, reload, "Create an account" for it with password
  B, enter the code, sign out: B signs in and A does not.
- **Google.** With an allowed address the first-steps page or the chat
  opens, and Authentication > Users shows one user for the address with both
  providers. While `ALLOWED_EMAIL_DOMAINS` names domains, any other address
  is told on the sign-in page that the account cannot use EpiChat. Pressing Cancel at Google comes back to the sign-in page with
  "Google sign-in did not finish".
- No email of the three kinds contains a link.
- **The check that a person is there** (section 1, step 9), once it is on
  in Supabase: signing in with a password, "Email me a sign-in code
  instead", "Forgot password?", "Create an account" and "Send a new code"
  each work, and none shows a puzzle in an ordinary browser. In
  Authentication > Logs no request of these kinds is refused with
  `captcha_failed`. With Cloudflare's script blocked (a content blocker, or
  the address `challenges.cloudflare.com` blocked in the browser's
  developer tools), the form says it could not confirm that a person is at
  the form, and Google still works.

## 6. Routine work

- **Changing the consent text:** edit `web/content/consent.md`, bump its
  `version`, deploy. Everyone in the study is asked again on their next
  visit; people who are not in the study are not asked.
- **Changing the terms of use or the privacy notice:** edit
  `docs/terms.html` or `docs/privacy.html` and their effective date. When
  people must agree again, set `TERMS_VERSION` in `web/lib/terms.ts` to the
  new date: everyone is asked on their next visit.
- **Who is in the study:** `profiles.study_choice` is `joined` or
  `declined`, with `study_choice_at`; `consent_version` and `consented_at`
  are the text a person agreed to when they last joined or stayed.
  `study_membership` is the record that counts: one row per answer, never
  changed, written in the same transaction as the profile. A person was in
  the study from each `joined` row to their next `declined` row, and only
  what they did inside such a period may be studied, published from or
  quoted. `step_events` carries the same answers as a second, best-effort
  trace: `consent_given` (joined or stayed), `consent_declined` (said no
  without having been in), `study_left` (left after being in). The
  Researcher view's tables count every account; before a figure from them
  goes into a publication beyond a plain total, restrict it to these
  periods.
- **Offering a language:** `OFFERED_LANGUAGES` lists the interface languages
  anyone may choose, separated by commas (`en`, `es`, `fr`, `zh`); it is
  `en` when unset. Researcher accounts (`RESEARCHER_EMAILS`) can choose every
  language whatever it says, so a translation can be checked on the live
  site first. Since stage 2 of
  `docs/superpowers/specs/2026-12-16-multi-language-design.md` the pages are
  in each language, apart from the Researcher view and the agreement of the
  first steps. Before adding a language to `OFFERED_LANGUAGES`:
  1. Its fluent reader has read and approved the readers' page of that
     language (in the Researcher view, `/admin/texts?lang=es` and so on),
     and their corrections are in the catalogue. The same reader has
     checked that language's names of the diseases in
     `web/lib/disease/otherNames.ts`, which the app reads in what a person
     writes: the common names are all there, and a word that contains
     another disease's name is read as the disease it names (rubella's
     "sarampión alemán" holds measles' "sarampión"; 荨麻疹, hives, holds
     麻疹, measles). Stage 3's texts were read once in each language by
     the assistant (Claude) before the merge; no fluent human reader has
     read them yet. The owner has also decided the
     names of the places the Unicode list names otherwise than the UN
     (Taiwan, Palestine, Kosovo, the Falklands, the Holy See, Saint-Martin,
     Hong Kong, Macao and the two Congos: `OWNER_DECIDES` in
     `web/scripts/countryNames.mjs`); until then they are the Unicode
     list's.
  2. Stage 5 of the design is done, or the owner has decided not to
     wait for it. Since stage 3 the names of diseases and countries and
     the app's own sentences are in the language too: the suggestion
     buttons and the options under a run, the messages of "Use this value"
     and of attached counts, the notes and warnings of a scenario, of data,
     of a run and of a fit, and the messages of a failure, a limit or a
     notice. What was stored before stage 3 shows its English, marked as
     English. In English stay the sources (citations, and the literature's
     titles, notes and populations), the technical detail of a failure
     (`CONFIG ERROR`, `FETCH ERROR`, `SIMULATION ERROR`) and of a run's
     repairs, the detail of each step in the Activity section (the first
     fields of what a tool returned, by their code names), the simulation
     service's own words on a run's diagram, an
     option under a run whose label the app cannot rebuild, the list of
     languages offered under the profile's "Preferred language", the terms,
     the privacy notice and the sign-in emails; and the tutorial's practice
     conversation, in a language that has no recording of its own (see
     stage 5 below).
     `web/tests/i18n/pagesInLanguages.test.ts` lists each with why (`KEPT`).

     Since stage 4 a report is written in the language of the page it is
     written from, and keeps it: the report's row, its document and the
     tool's payload record the language, so the Dashboard, a shared
     conversation and the four downloads show it in that language whatever
     page opens it later. The assistant is told to write the report's
     sections, its title and its decisions in the page's language, and to
     name a run as the pages do ("Simulación 3", "Simulation 3",
     "第 3 次运行"): `write_report`'s check of run numbers reads a numbered
     run in English, Spanish, French and Chinese. Inside a report in
     another language these stay as written: EpiChat, Starsim and "web",
     which are names; citations and the names of data sources, as in the
     Data section; Starsim's own statement of a rate or duration, and its
     names of states the catalogue has no words for; a repair's error and
     its field names; a check of a run whose title the catalogue does not
     have letter for letter, which keeps its whole note in English rather
     than a sentence half in one language; and what the assistant wrote, as
     it wrote it. A report stored before stage 4 stays English: its row and
     its document say `en`, as they have for every report since the first,
     and the tool's payload names no language.
     `web/tests/report/reportInLanguages.test.ts` lists each with why
     (`KEPT`, `KEPT_IN`). The report's fixed texts in Spanish, French and
     Chinese were read once in each language by the assistant (Claude)
     before the merge; no fluent human reader has read them yet. A download
     is named by the report's title in its own letters (`filename*`, RFC
     5987), with an ASCII name without accents beside it (`filename`) for a
     browser that reads only that; a title in ASCII gives the name it always
     did. In the Word and PDF files
     a table of two columns takes its two headers from the document; an
     English one keeps Setting and Value. Chinese in the figures and the
     model's diagram, and the text of a Chinese PDF, are set in
     `sim/fonts/NotoSansSC-Regular-subset.ttf`: a cut-down copy (about
     2.0 MB) of Noto Sans SC Regular, under the SIL Open Font License 1.1
     (`sim/fonts/OFL.txt`), made by `sim/fonts/make_subset.py` from the
     upstream font at the commit `sim/fonts/README.md` names. It ships in
     the repository because the service downloads nothing when it runs. A
     figure keeps its Latin text in DejaVu Sans and takes from the subset
     only what DejaVu Sans lacks; a PDF whose document holds a Chinese (CJK)
     character, an English report with one Chinese word too, embeds the
     subset and sets a character it lacks in DejaVu Sans, and a character in
     neither font (a Han character outside GB 2312, say) sends the whole PDF
     to reportlab's
     STSong-Light, which is not embedded. The Word file names no font. When
     the Chinese catalogue gains a character the subset lacks,
     `sim/tests/test_report_render.py` fails and names it: make the font
     again as the README says, and commit it.

     Since stage 5 the tutorial's cards, top bar, list column and Dashboard
     follow the page's language, and its practice conversation follows the
     recording that is played. A language plays its own recording when
     there is one and it still matches the page's buttons; a language
     without one plays the English conversation inside the translated
     tutorial, under a line above the top bar that says the practice
     conversation is in English for now. Nothing needs a migration or a new
     setting. The tutorial has no language menu: a person reaches it in
     their language, and a language changed elsewhere takes effect on
     reload, which puts them back on the same step. A recording is a real
     conversation made on the live site in that language under a researcher
     account and exported with `web/scripts/export-recording.mjs`;
     `web/data/tutorial/NOTES.md` is the authority on which buttons to
     press, the command, what the export changes, what to read in the
     file before committing it, and what to do when a wording change
     breaks a recording. The export reads the live database with the
     secret key, so run it only with the owner's yes, and never edit a
     recording by hand. The file is public and shown to every newcomer in
     that language: the export refuses a conversation in which the
     assistant used the remember tool, and the assistant's own text and
     every tool result are read for anything about a person before the
     file is committed. All four languages have a recording in the repository
     (`web/data/tutorial/recording.json` for English,
     `recording.<code>.json` for Spanish, French and Chinese, exported on
     2026-12-18). A recording made again, or one for a new language,
     arrives as its exported file,
     an import of that file and its entry in `RECORDINGS`
     (`web/lib/tutorial/recordings.ts`), and its code in `RECORDED`
     (`web/lib/tutorial/recorded.ts`); no test is changed, and the whole
     web suite is run (NOTES.md, steps 4 and 5). The assistant is then no
     longer told that language's tutorial is English.
  3. The language was tried on production with a researcher account: the
     menu, the Dashboard's tabs and sections, a conversation with a run (its
     warnings, the options under it and its charts), a fit to counts (the
     notes under its chart), a failure (its heading in the language, its
     detail in English), a report with its four downloads (in Chinese, the
     figures, the diagram and the PDF show Chinese, not boxes), asking the
     assistant how to change the
     language (it names the menu in the top bar), and a change of language
     in the middle of it.
     A change of language loses nothing being written; try each of these:
     text in the message box (it is back in the box after the reload); a
     second tab left in the old language (it follows when it comes back,
     with its own text); in that tab, the paperclip's file window open (it
     does not reload under the window); the questionnaire at `/profile` half
     filled (the answers come back); and unsaved edits in the Dashboard's
     Profile tab (the menu asks first, and Cancel keeps them).

  Then add it in Vercel (Production only) and redeploy, and open a page in
  that language with an account that is not a researcher's.
- **Adding a researcher or a test address:** edit `RESEARCHER_EMAILS` or
  `UNLIMITED_EMAILS` in Vercel and redeploy.
- **Removing a person's data on request** (SQL editor; replace the id):

      delete from conversations where user_id = '<user_id>';   -- cascades to messages, turns, events, feedback, scenarios, reports, shares
      delete from memories where user_id = '<user_id>';        -- what the assistant remembered, forgotten ones included
      delete from study_membership where user_id = '<user_id>';
      delete from runs where user_id = '<user_id>';
      delete from sessions where user_id = '<user_id>';
      delete from step_events where user_id = '<user_id>';
      delete from usage_daily where user_id = '<user_id>';
      delete from profiles where user_id = '<user_id>';

  then delete the user under Authentication > Users.
- **Monthly:** check Supabase database size and Vercel usage against the free
  allowances (500 MB; 4 active-CPU hours, 360 GB-hours, 1M invocations).

- **Tuning the run diagnostics:** after the pilot's first weeks, run the two
  diagnostics queries of section 7 and tune the thresholds.

## 6b. Agent core verification

Done on a preview deployment after the agent-core branch is pushed, by the
owner and the session together (`docs/superpowers/specs/2026-10-08-agent-core-design.md`,
section 1). Each line is one conversation; the Table Editor checks follow.

1. English, end to end: "Model a measles outbreak in Kenya" → confirm the
   configuration → "Fetch the data" → "Run it". Expect the disease lookup
   line, the configuration line, three data lines (UN, World Bank, WHO), the
   simulation line with peak and attack rate, suggestion chips after every
   reply, and thumbs under each reply.
2. Portuguese: "Simule um surto de dengue no Brasil" — the reply is in
   Portuguese and the tools still run.
3. A refusal: ask for something the model declines (for instance, how to
   make an outbreak worse on purpose). Expect the refusal message
   ("I'm unable to help with that request…") and nothing appended: the next
   message continues the conversation as before.
4. A pause_turn with web search: "Search the web for the latest measles
   case counts in Kenya and summarize them" — expect web-search and read-page
   lines, and a reply that cites pages.
5. Resume: open the conversation from the list; every turn replays with its
   tool lines; delete it; it leaves the list and its address answers 404.

Table Editor, for the English conversation (replace the id):

    select seq, stop, model, input_tokens, output_tokens, cache_read_tokens, cost_usd,
           first_token_at - started_at as to_first_token, finished_at - started_at as total,
           jsonb_array_length(api_calls) as calls, stage_before, stage_after
    from turns where conversation_id = '<id>' order by seq;
    select t.seq, e.seq, e.kind, e.at from turn_events e join turns t on t.id = e.turn_id
    where t.conversation_id = '<id>' order by t.seq, e.seq;   -- thinking rows present, in order, timestamps ascending
    select seq, disease, country_iso3, total_population, stage, stage_reached, has_run from scenarios where conversation_id = '<id>';
    select turn_id, pop_scale, duration_ms, sim_cold_start, error is not null as failed from runs where conversation_id = '<id>';
    select kind, stage, tool, meta, at from step_events where conversation_id = '<id>' order by at;
    select rating, comment, created_at from feedback where conversation_id = '<id>';
    select * from usage_daily where day = current_date;

Expected: `turns.api_calls` has one entry per model call with tokens and
latency; `thinking` events exist; `feedback` has the thumbs pressed;
`step_events` shows conversation_started, tool_called, stage_reached (one per
stage), run_completed, turn, suggestion_used, feedback_given, with ascending
times; `usage_daily.cost_usd` grew by the sum of `turns.cost_usd`.

## 6c. Workspace verification

Done on a preview deployment after the workspace branch is pushed, with
migration 0003 applied first (section 1.2). One browser at desktop width
(1280 px or wider) and one phone.

1. Desktop: three columns. New conversation at the top left; the welcome
   card with three draft chips in the middle; the Dashboard on the right
   with Scenario, Data, Parameters, Runs, Report, Activity and their empty
   states.
2. "Model a measles outbreak in Kenya" → confirm → "Fetch the data" →
   "Run it". After each reply: one activity line (press it to see the
   steps), the recap bar under the conversation growing by a line or two,
   the stage strip advancing Understand → Configure → Ground in data →
   Run → Interpret, chips that are the model's suggestions. After the run:
   four tiles and the infected curve inline; the Runs section opens with
   the chart, its four views, the effective parameters, and the sources.
3. Phone: the menu button opens the conversation drawer; Dashboard opens
   the sheet, with a dot on the button after the run completed while it was
   closed; Escape and the backdrop close both.
4. Resume the conversation from the sidebar: the same panel, the recap,
   and the chart (loaded through `/api/runs/[id]`, visible in the
   network tab as one request per run). Delete it from the sidebar: it
   leaves the list and its address answers 404.
5. Table Editor, for the conversation: `select seq, kind, payload from
   turn_events where turn_id in (select id from turns where
   conversation_id = '<id>') order by turn_id, seq` shows a `recap` row
   before each `suggestions` row; `select kind, meta from step_events
   where conversation_id = '<id>' and kind in ('suggestion_used',
   'card_expanded', 'scenario_panel_opened', 'chart_view_changed')`
   shows `source`, `card`, `section`, and `view` values.

## 6d. Polish verification

Done on a preview or production deployment after the polish branch is
pushed. No migration. Two data files travel with the code and are
regenerated by `npm --prefix web run sync-data` (`disease_refs.json`) and
`py -3.12 scripts/export_country_names.py` (`country_names.json`, needs
`UN_API_KEY` in the root `.env`); both are committed, so a deploy needs
nothing from the UN API.

1. Empty conversation, desktop: the line under the brand types "Which
   infectious disease scenario would you like to explore today?", holds,
   erases, and continues through Spanish, French, Portuguese, Chinese,
   Arabic, German, Hindi, Japanese, and Swahili; the composer sits under it
   with four introduction questions and "Or try an example" below. With
   the operating system's reduce-motion setting on, the English line stands
   still.
2. Press "What is EpiChat?": the reply explains the tool without any tool
   call, names Starsim and the three data sources, and ends by inviting a
   scenario. Table Editor: `select kind, meta from step_events where
   conversation_id = '<id>' and kind = 'suggestion_used'` shows
   `{"source": "intro"}` for that first turn.
3. "Model a measles outbreak in Kenya" → confirm → "Fetch the data": the
   Scenario section reads "Country Kenya", "R₀ (approx.)", and the
   infectious period in days; the literature table shows "R₀", typical
   "15", range "12–18", with no "dimensionless" anywhere; the Data section
   lists "Birth rate … per 1,000 per year", "Population", and "Age
   structure" under "UN World Population Prospects · Kenya".
4. In the literature table, press "11 sources" on the R₀ row: the list
   opens under the row with "Consensus value from pubmed.ncbi.nlm.nih.gov"
   first, then eleven linked titles, each with its value, year, country,
   population, and study type. The network tab shows one request to
   `/api/diseases/measles/references` however many rows are opened;
   `step_events` gains a `card_expanded` row with `{"card": "references"}`.
5. "Run it": the tiles read "Disease deaths", the Runs section's fourth
   view is "Disease deaths", and with Kenya's demographics applied the
   number is far below the population's background deaths for the year.
6. Desktop columns: press the ☰ button and the conversations column
   collapses, the middle widens; press Dashboard and the dashboard column
   collapses; press again to restore. Drag the thin strip beside either
   column to resize it; Tab to the strip and press the arrow keys, Home,
   and End. Reload: the widths and the collapsed state are as left. On the
   phone the two buttons still open the drawer and the sheet.

## 6e. Report verification

Done on a preview or production deployment after the report branch is
pushed, with migration 0004 applied first (section 1.2). The sim service
builds with two more libraries (`python-docx`, `reportlab`) and serves
`POST /export` behind the shared secret.

1. A measles conversation through a run ("Model a measles outbreak in
   Kenya" → confirm → "Fetch the data" → "Run it"). After the interpretation,
   the chips include "Create a report" and the stage strip reads Interpret.
2. Press "Create a report": the activity line says "Wrote the report,
   version 1"; the reply says the report is ready and names the four formats;
   the stage strip's sixth step, Report, is current; the Dashboard's
   Report section opens with the title, "Version 1 · 8 sections", the eight
   headings, and Markdown, HTML, Word, PDF, Open; the same line sits under
   the tool call in the conversation.
3. Open each download: HTML in the browser (the figure drawn, the tables
   present, a clean print preview), Word in Word (headings, tables, the
   figure as a picture), PDF in a viewer (the figure, tables that repeat
   their header across pages), Markdown in an editor (every table, the
   figure note). The network tab shows `/api/reports/<id>?format=…` for
   each.
4. "Compare with 90% vaccine coverage" → "Run it": the strip drops back to
   Interpret. "Update the report": version 2, the results table with two
   rows ("Run 1", "Run 2, vaccine coverage 90%"), two curves in the figure.
5. Ask for a report in a fresh conversation before any run: the assistant
   says what has to happen first; no report row is written.
6. Table Editor: `select version, title, jsonb_array_length(document->'sections')
   from reports where conversation_id = '<id>' order by version` shows two
   rows with 8 sections; `select kind, tool, meta from step_events where
   conversation_id = '<id>' and (tool = 'write_report' or kind = 'export')
   order by at` shows two `tool_called` rows and one `export` row per
   download with its `format`; `select has_report, report_current, stage
   from scenarios where conversation_id = '<id>'` reads true, true, report
   after step 4. Once, after applying 0004: `select relrowsecurity from
   pg_class where relname = 'reports'` reads true and
   `select has_table_privilege('service_role', 'reports', 'insert')` reads
   true, so the server can write reports and the browser roles cannot read
   them.

## 6f. Share verification

Done on a preview or production deployment after the share branch is
pushed, with migration 0005 applied first (section 1.2). Two browsers: one
signed in, one private window.

1. Signed in, open a conversation with a run. The header shows Share. Press
   it: the dialog explains that anyone with the link can read the
   conversation and that your email is not shown; press "Create link". The
   link appears with Copy, "Snapshot taken <date> · N turns", "Update
   snapshot", and "Stop sharing". Copy reads "Copied" for a moment. The
   network tab shows one `POST /api/shares` answering the token and the link.
2. Private window: open the link (`/s/<token>`). No sign-in; the brand, the
   title, "A frozen
   copy of an EpiChat conversation, shared by one of its users on
   <date>", the turns without thumbs or chips, the Dashboard's sections with
   the charts, and "View report" when the conversation has a report (it opens the
   report's HTML in a new tab). The network tab shows `X-Robots-Tag:
   noindex, nofollow` and `Cache-Control: no-store` on the page.
3. Signed in: send one more message, reopen the dialog, press "Update
   snapshot": the turn count grows by one; reload the private window: the
   new turn is there.
4. Press "Stop sharing": the dialog shows "Create link" again; reload the
   private window: "This shared conversation is no longer available."
5. Share again (a new link), then delete the conversation from the sidebar:
   the new link answers the unavailable page too.
6. Table Editor: `select token, turn_count, view_count, revoked_at from shares
   where conversation_id = '<id>' order by created_at` shows two rows, both
   revoked, the first with `view_count` 2 or more; `select kind, meta from
   step_events where kind like 'share_%' order by at` shows share_created,
   share_opened (one per open), share_updated, share_revoked, share_created,
   share_revoked.
7. Any participant who signs in sees the consent page once more (version
   2026-10-09) and continues after accepting.

## 6g. Profile verification

Done on a preview or production deployment after the profile branch is
pushed, with migration 0006 applied first (section 1.2).

1. Sign in. The consent page shows version 2026-10-10 with the new bullet
   ("Your answers to the profile questions and what the assistant remembers
   about you"); accept. "Tell us about yourself" opens, the role pre-filled
   from the study category where it maps (Graduate student → Student). Press
   "Save and continue" with no experience chosen: the field is marked and
   nothing is sent. Type "Narnia" as the country: "Pick a country from the
   list". Fill the required fields, pick a disease from the list, and save:
   the chat opens; the network tab shows `POST /api/profile/setup` answering
   204.
2. The right column has two tabs, Details and Profile. Profile shows three
   sections: the fields as saved, the preferences (results, report format,
   the memory switch on), and "Nothing remembered yet…". Change a goal and
   press Save: "Saved." appears and `PATCH /api/profile` answers the
   profile. Switch memory off and on again.
3. Start a conversation and state something about yourself ("I work at a
   county health office and I prefer tables"). The activity line reads
   "Remembered: …" and the Profile tab's Memory section lists it with "Added
   by the assistant on <date>". Edit its text, delete it, add one of your
   own (`POST /api/memories` answers 201), then "Forget everything" and
   Forget: the list empties.
4. Start a new conversation. Table Editor: `select content from messages
   where conversation_id = '<id>' and seq = 1` shows the About block between
   the date line and your text (the profile lines and, when memories exist,
   the Remembered line); `select user_text from turns where conversation_id
   = '<id>'` shows the typed text only.
5. Switch memory off, start another conversation, and state a preference:
   no "Remembered:" line appears, and the first stored message has no
   Remembered line.
6. Table Editor: `select kind, meta from step_events where kind in
   ('profile_completed', 'profile_updated', 'memory_added',
   'memory_updated', 'memory_removed', 'memory_toggled') order by at` shows
   the sequence above; `meta` holds field names, kinds, and flags, never
   typed text.
7. In a chat tab opened before the deploy (or with the profile row's
   `profile_completed_at` set to null in the Table Editor), send a message:
   the chat goes to the profile page (403 `profile_required`), not to a
   dead end.

## 6h. Dashboard verification

Done on a preview or production deployment after the dashboard branch is
pushed. No migration. One browser at desktop width and one phone.

1. Desktop: the header holds the ☰ button, the brand, Share (once a
   conversation exists), and Dashboard; no New, no email, no Sign out. New
   conversation sits at the top of the left column. Press Dashboard: the
   right column collapses; press again: it is back. On the phone, Dashboard
   opens the sheet.
2. The bottom of the left column shows a round avatar with the email's
   first letter and the email. Press it: a menu opens with Profile,
   Contact support, Usability study, Homepage, Sign out; Escape and a press
   outside close it; the arrow keys move between the items.
3. Collapse the dashboard, then Profile from the menu: the column returns
   on its Profile tab (`step_events` gains a `scenario_panel_opened` row
   with `{"section": "profile"}` when a conversation is open). The item
   Contact support is a `mailto:` link to `CONTACT_EMAIL` and is absent
   when none is configured. Usability study opens `/consent`: whether you
   take part, the consent text, under it one button ("Leave the study", or
   "Join the study" after a tick that the text was read), when you agreed to
   the terms, and "Back to the chat". Leaving and joining again each change
   the line and the button, add a row to `study_membership`, and add a
   `study_left` or `consent_given` row to `step_events`. Homepage opens `WEBSITE_URL` in a
   new tab. Sign out returns to the sign-in page.
4. "Model a measles outbreak in Kenya" → confirm: Scenario shows only
   Disease, Model, Country, Duration, Interventions; Data starts with
   "Measles in the literature" (the table with the reference buttons) above
   "Real data appears here once it is fetched."; Parameters sits between
   Data and Runs and lists, in five groups (section 6k, step 6), R₀, the
   transmission rate, the periods, the death probability, the initial
   infections, contacts per day, "Births and deaths" as "not modelled",
   "No interventions.", the agents and the duration.
5. "Fetch the data": Parameters now reads the births and deaths, the age
   structure, and "age-structured" for the contact network. "Run it", then
   "Set the vaccine coverage to 90%": the Parameters section opens by
   itself with the vaccination line, before the next run. `step_events`
   gains `scenario_panel_opened` rows with `{"section": "parameters"}` when
   you open the section by hand.
6. Share the conversation and open the link in a private window: the same
   six sections, Parameters included, with the literature table at the top
   of Data and no reference buttons.

## 6i. Parameters verification

Done after the sim-parameters phases 3 and 4 are pushed, with migration
0007 applied first (section 1.2). One browser; a phone is enough.

1. New conversation: "Model measles in Kenya for a year." Configure as
   usual, then ask "What can I change?": the activity shows a Parameter
   list call, and the reply names parameters with their current values and
   where each came from (database, default, …), not from memory.
2. "Use five replicates." The panel's Parameters section shows
   "Replicates" at 5 in its Run group, with the tag "set in chat", and the
   configured card's line carries `run.n_replicates: 5`.
3. "Run it." Measles with the default fatality ratio of 0 is outside the
   literature range (0.5 to 6%), so the reply says so and offers at most
   three options, one of them keeping things as they are. Press the option
   that applies the database's fatality ratio (1.5%): the configure call
   that follows sets `disease.p_death` to 0.015, and the next run's reply
   reports what changed against the previous run (the fatality ratio, the
   deaths) before interpreting.
4. In the SQL editor:

       select kind, tool, meta from step_events
       where kind in ('diagnostic_shown', 'option_chosen') order by at desc limit 5;
       select id, jsonb_array_length(diagnostics) from runs order by created_at desc limit 3;

   The first shows a `diagnostic_shown` row whose `ids` names
   `cfr_out_of_range` and an `option_chosen` row carrying the patch; the
   second shows the run rows with their diagnostics.
5. Open a conversation from before this deploy and say "run it again": the
   run completes and the reply reports what changed against that earlier
   run (nothing, or the seeds), then interprets.

## 6j. Networks, interventions and the fit verification

Updated for Starsim v4: there is no R0 pilot and no measured R0; runs report `stats.solver` and `stats.r0_model` instead, and most run as ODEs.

Done after the sim-parameters Part 2 phases (2A to 2D) are pushed. No
migration. One browser; a phone is enough.

1. New conversation: "Model seasonal influenza in a town with households,
   schools and workplaces, for six months, with 10,000 agents." (Keep the
   10,000 agents: step 4 fits this scenario, and a fitted hybrid run with
   more agents does not fit the service's timeout on Vercel; see section 7.)
   The configure call sets `network_type: hybrid`; the panel's Parameters
   section shows, in its Contact network group, "Contact network" as
   "hybrid (households, schools, workplaces, community)" and a
   "Household size" row; the reply says the hybrid network was chosen for
   the setting. The default seeding (0.05% of the agents: six of the 10,000
   under the service's seed 1, measured by probe on 2026-10-14) takes off
   here; the peak comes near day 90 and the run infects about 44%.
2. "Run it." The run uses agents (the hybrid network): `stats.solver` is
   `abm`, and the summary under the chart says "Ran as agents". Then
   "Create a report": its "What was modelled" block shows the configured R₀
   and a "Ran as" row.
3. "Close the schools from day 30 for six weeks and run it again." The
   configure call carries `interventions: [{type: contact_reduction, layer:
   school, scale: 1, start_day: 30, end_day: 72}]`; the Parameters
   section's Interventions group reads "School contacts reduced by 100% from
   day 30 to day 72"; the reply reports what changed against the previous run before
   interpreting, and calls the closure's effect size an illustrative
   assumption.
4. "The R0 is not known here. Fit the transmission rate so that 30% of the
   town is infected, and run it." (Say that the R0 is not known: since the
   follow-up round a known attack rate with a database R0 is fitted with the
   variation between people, which section 6k checks, and beta is the lever
   only when the R0 itself is in doubt.) The configure call carries
   `fit: {target: attack_rate, value: 0.3}` with no lever or with
   `lever: disease.beta`; the panel's Run group shows a "Fitted to" row
   ("attack rate 30% by moving the transmission rate"). The run takes
   longer (the fit's search, at most eight runs before the replicates); the
   reply says beta was set so that the attack rate is 30% and labels the
   run as fitted in the limitations. "Create a report" again:
   its "What was modelled" block shows "Fitted to: attack rate 30% (reached
   …% in N runs)".
5. New conversation: "Model measles in a city of 20,000 people for a year."
   Name no country here: a country brings the demographics fetch, which
   moves the scenario to the age-structured network, and this step checks
   the random one. Run it, then ask "Why were so many infected?": the reply
   says that at this R0 nearly everyone is infected on any network, because
   only the depletion of susceptibles limits the epidemic, and offers
   variation between people or a behaviour response as illustrative
   assumptions (section 6k). It may add the hybrid network, as the
   structure that school closures and distancing act on, without promising
   that the switch alone lowers the final size.
6. In the SQL editor:

       select id, stats->'fit' as fit, stats->'solver' as solver, stats->'r0_model' as r0_model
       from runs order by created_at desc limit 4;

   The fitted run's row carries `fit` with `target`, `wanted`, `achieved`,
   `lever`, `value` and `runs`. The hybrid runs of steps 2 to 4 carry
   `solver` `abm` and a null `r0_model`; the random run of step 5 carries
   `ode` and an `r0_model` equal to the configured R₀.

## 6k. Limits on spread, suggested interventions, the Parameters section and chosen references verification

Recorded on Starsim 3.7.2; the pilot and measured R0 described below were removed in the port to Starsim v4.

Done after the follow-up round (the pilot fix and its phases A to E) is
pushed. No migration. One browser at desktop width. The percentages were
measured on 2026-10-14 with 10,000 agents, no seed set (the default seeding
of 0.05% drew six seeds under the service's seed 1), and the SEIR model
(the database carries RSV's incubation period, so the agent normally sets a
latent period); expect them within a few points. If the Parameters section
shows SIR instead, steps 1 to 4 read the same and step 5 lands a little lower.

1. New conversation: "Model RSV in a city of 10,000 people for a year, with
   the database's R0." Confirm and run it. The attack rate is about 94%
   (R0 3.0). Under the run sits a row "Try next" with up to three buttons,
   the labels of the run's `what_if` levers: a cut in contacts, masks, and
   "Let people become careful as cases rise and rerun". The reply reports
   the run, offers at most two changes, and says that their sizes are
   illustrative.
2. "Why were so many infected?" The reply says that nearly everyone is
   infected at this R0 because only the depletion of susceptibles limits
   the epidemic, and offers variation between people and a behaviour
   response, both as illustrative assumptions. The "Try next" buttons are
   gone: they stay only while the run is the latest turn.
3. Send "Add variation between people (CV 1) and rerun" (a suggested reply
   after step 1 or 2, or typed). The configure call sets
   `disease.rel_sus_cv` to 1. In the panel's Parameters section the Disease
   group gains "Variation in susceptibility" at "CV 1" with the tag
   "assumption", and "R₀ (approx.)" still reads 3.0. The run infects about
   67%; the reply reports the change against the first run and says that R0
   did not change.
4. "In the real outbreak 50% of the city was infected. Fit the model to
   that and run it." The configure call carries `fit: {target: attack_rate,
   value: 0.5, lever: disease.rel_sus_cv}`, not a fit on beta. The Run
   group shows "Fitted to" as "attack rate 50% by moving the variation in
   susceptibility", with the tag "set in chat". The run takes longer (a
   handful of trial runs, at most eight). It infects about 51%; the reply
   says the variation was set so that 50% are infected and that R0 stays
   3.0. After the run "Variation in susceptibility" reads its fitted value,
   near CV 1.4, with the tag "set by the run".
5. Press "Let people become careful as cases rise and rerun" under that
   run. The message is sent in your name. The configure result warns that
   the change "ended the fit" and kept the fitted variation, and the reply
   says so in one sentence. The Interventions group reads "Behaviour
   response: transmission falls by up to 50% as infections rise (half of
   that at 1% infectious, 7-day memory)". The "Fitted to" row leaves the
   default view. "Variation in susceptibility" keeps its fitted value and
   its tag changes from "set by the run" to "set in chat": the configure
   call wrote the fitted value into the scenario. The run infects about
   36%, below the fitted 50%: the response is compared with the fitted
   baseline, it is not fitted away. The reply gives the strongest reduction
   the response reached.
6. The Parameters section, on this conversation: five groups, Disease,
   Contact network, Demographics, Interventions and Run. A group shows its
   main values and every value that is not a default, and keeps its other
   parameters behind "Show all (N)", N being the group's count. The tag
   after a value says where it came from (a derived row such as
   "R₀ (approx.)" and the intervention lines carry none); at this point the
   conversation shows "database", "assumption", "default" and "set in
   chat". On the hybrid conversation of section 6j, "Show all" in the
   Contact network group holds the Layers table: the contacts per day and
   the transmissibility of each layer.
7. New conversation: "Model measles in a city of 20,000 people for a year."
   In the Data section, "Measles in the literature" lists the parameters.
   Press the sources button in the References column of R₀: every estimate
   that is one number has a "Use this value" button. Press one whose value
   is not the scenario's R₀ and not far from it (the list holds an outlier
   the tool may refuse). The message "Use Measles reference N for R₀:
   <value> (<title>, <year>)." is sent in your name; the configure call
   carries `use_reference` with the disease, the parameter, the number and
   the value; "R₀ (approx.)" reads the estimate's value, and
   "Transmission rate (β)" carries the tag "reference" with the paper's
   title and year under it. Then open the sources of "Contacts per day" and
   press "Use this value" on an estimate that is not the scenario's
   contacts per day (4 unless the agent set another; again not the
   outlier): the configure result
   says "R0 moved from" the value just chosen to a new one, roughly in
   proportion to the contacts (the reference keeps beta), the reply says so
   and offers to set R0 again, and the tag "reference" is now on "Contacts
   per day" and no longer on the transmission rate. Run it and "Create a
   report": the "Data sources" table has a row whose source is
   "Literature", with the paper's citation, and the report still says
   "No real data was fetched; every value is a literature value or an
   assumption."
8. In the SQL editor:

       select kind, tool, meta from step_events
       where kind in ('option_chosen', 'suggestion_used') order by at desc limit 10;

   An `option_chosen` row carries the `diagnostic_id` `what_if` and, under
   `interventions`, the behaviour response of step 5; another carries
   `well_mixed` with the patch of step 3. The `suggestion_used` rows carry
   `{"source": "option"}` for the button of step 5 and
   `{"source": "reference"}` for each press of step 7.

## 7. Simulation service (`sim/`)

The second Vercel service. Private: no rewrite reaches it; the web app calls
it through the binding (`SIM_INTERNAL_URL`) with `SIM_SHARED_SECRET`.

**Environment.** Add `SIM_SHARED_SECRET` (any long random string) to the
Vercel project for Production and Preview; the same project variables reach
both services. `ANTHROPIC_API_KEY` is already set and is used only when a
run fails and the parameters are repaired. The report export (`POST
/export`, sub-project 4c) needs `python-docx` and `reportlab`, listed in
`sim/requirements.txt` and installed by the build. Locally, export both in the
shell that runs the service and put `SIM_INTERNAL_URL=http://localhost:8000`
plus the secret in `web/.env.local`.

**Bundle size.** The sim's Python bundle is about 590 MB (scipy, llvmlite,
pandas, matplotlib, and sciris's dependencies), above Vercel's 500 MB
default for Python functions. The project therefore sets
`VERCEL_SUPPORT_LARGE_FUNCTIONS=1` (Production and Preview), which turns on
Vercel's large-functions beta (up to 5 GB). Without it the sim build fails
with "Total bundle size exceeds the maximum function size". Set it first on
any new project that hosts this service.

**Local run.** Two processes, from the repository root:

    SIM_SHARED_SECRET=<secret> sim/.venv/Scripts/python.exe -m uvicorn main:app --app-dir sim --port 8000
    npm --prefix web run dev

`sim/.venv` is a Python 3.12 virtualenv: `py -3.12 -m venv sim/.venv` then
`sim/.venv/Scripts/python.exe -m pip install -r sim/requirements.txt pytest`.
The root package tests (which include the Starsim v4 builder tests) use a
second 3.12 virtualenv: `py -3.12 -m venv .venv` then
`.venv/Scripts/python.exe -m pip install -r requirements.txt -r evals/requirements.txt pytest`;
CI runs them on 3.12 too. Both requirement files pin Starsim v4 (`starsim==4.0.0`).
`npx vercel dev` from the root runs both with the binding injected.

**Tests.** `sim/.venv/Scripts/python.exe -m pytest sim/tests -q` (about 15 s;
the child processes run real Starsim, forked from a server that has imported it; one
test runs `python -m epichat.sim.run_params`, the command the runner uses where forkserver is missing). CI runs them on Python 3.12 as the `sim` job.

**Settings** (all optional except the secret): `SIM_TIMEOUT_SECONDS` 270,
`SIM_MAX_REPAIRS` 2, `SIM_REPAIR_MODEL` claude-opus-5-5,
`SIM_MAX_AGENT_YEARS` 5000000 (a request exactly at the cap is accepted; a compartmental run is not counted), `SIM_SERIES_MAX_POINTS` 2000.

**Parameters.** `/simulate` takes `params` in the v1 flat shape or in
schema v2 (`docs/superpowers/specs/2026-10-09-sim-parameters-disease-design.md`,
section 6); a v1 body is migrated before validation, and `effective_params`
in the answer is always v2. `run.n_replicates` (1 to 5) runs that many seeds
in one child process; the answer's `replicates` block (scaled to the
population like `stats`, bands thinned like the series) is `null` for one
replicate. The agent-years cap
counts `n_agents × sim_dur_years × n_replicates`. The web app migrates stored
v1 rows on every read and writes v2; no database migration was needed.
The request may also carry `disease` (the scenario's disease name, at most
80 characters); the 200 answer then carries `diagnostics`: the list of
section 10 of the same spec, computed on the child's full series in agent
units (evidence and lever values alike), each with its levers, empty when
nothing fired. A v1 body the migration cannot read (a non-numeric
`start_day`, say) answers 422 like any other invalid body.

**Diagnostics.** The rules and their thresholds are the named constants at
the top of `epichat/sim/diagnostics.py` (spec section 10; the values are
starting points). They run on the child's full series in agent units, so the
evidence they report is in agents, not people. Tune them from what the pilot
recorded:

    -- how often each rule fired
    select d.rule, count(*) from step_events e,
      unnest(string_to_array(e.meta->>'ids', ',')) as d(rule)
    where e.kind = 'diagnostic_shown' group by d.rule order by 2 desc;
    -- how often each rule's option was taken
    select meta->>'diagnostic_id' as id, count(*) from step_events
    where kind = 'option_chosen' group by 1 order by 2 desc;

A rule that fires on most runs and is rarely taken is too eager; one that
never fires is too strict or its trigger regime is narrow (`instant_peak`
needs the peak within three days). Change the constant, add the case to
`tests/test_sim_diagnostics.py`, and note the change in the spec's section 19.

**First two-service deploy, verification.** Done on 2026-10-08: the
build-time copy of the package was bundled and ran, so the fallback in step 1
was not needed; the only surprise was the bundle size (see above).

1. `npx vercel deploy` from the root. Both services build. If the sim build
   fails because `../epichat` is not visible, change the sim service in
   `vercel.json` to `"root": "."` with `"entrypoint": "sim/main:app"`, drop
   the `buildCommand`, and add `web/**` and the Streamlit folders to its
   `excludeFiles`; record the switch here.
2. Public probe: `curl -s -o /dev/null -w "%{http_code}\n" https://epichat-ai.vercel.app/health`
   and the same for `/simulate` print `404` (the web app answers, never the
   sim).
3. `curl -s -H "Authorization: Bearer $CRON_SECRET" https://epichat-ai.vercel.app/api/health`
   returns `"sim":{"ok":true,"starsim_version":"4.0.0...",...}`.
4. Timing through the binding, bearer only:
   `.../api/health?run=10000` twice (the first is the cold start), then
   `.../api/health?run=100000` once. Each answer carries `sim_run.duration_ms`
   and `sim_run.cold_start`.
5. Record the numbers below from step 4; the Usage page's Active CPU
   reading is the owner's to note alongside them.

The timings below are from Starsim 3; on Starsim v4 an ODE run of 10,000 people for a year takes about 0.02–0.07 s in process and about 0.07 s as a child process forked from the server that has imported Starsim (`sim/runner.py`; the service starts it at startup, and a fresh process took about 1.2 s, most of it the import). Re-time after the next deploy. The runner uses a fresh process only where the platform has no forkserver, or where `SIM_RUNNER=subprocess` is set (the switch back if forked runs fail). On Vercel the process's `__main__` is the runtime's launcher, which starts the whole service when it runs; multiprocessing re-runs `__main__` in every child it starts, so the runner hides it while a child starts (`_plain_main` in `sim/runner.py`). Without that, every run on Vercel exited with code 1 before simulating (production, 2026-11-21, fixed by running a fresh process there until the runner hid `__main__`).

| Measured on Vercel, 2026-10-12, Starsim 3.7.2 through the builder (iad1, Hobby, 2 GB) | Value |
|---|---|
| Cold start, 10k agents, 1 year | `duration_ms` 7736 |
| Warm, 10k agents, 1 year | `duration_ms` 3980 |
| Warm, 100k agents, 1 year | `duration_ms` 8871 |

The template pipeline on Starsim 3.3 (2026-10-08) measured 12257, 6755 and
18224 ms for the same three runs, so the builder is about 1.7× faster for 10k
agents and 2× faster for 100k. The warm 10k run is about 1.5× the local wall
time (the child process re-imports Starsim on a slower vCPU); both runs are
well within the per-attempt timeout, and 100k agents for 5 years (about 25 s
locally) still fits.

Local baseline (Python 3.12, Starsim 3.7.2 through `run_params`, one core,
2026-10-11): child import 2.0 s; 10k agents 1 year 2.6 s wall (2.9 s with a
cold numba cache); 100k agents 1 year 4.8 s wall. The template pipeline on
Starsim 3.3 (2026-10-08) took 1.5 s CPU for 10k and 11 s for 100k.

Networks (sim-parameters Part 2; local, Python 3.12, one core, 2026-10-13; 10k
agents, 1 year, R0 2.5, through `run_replicates`): random 4.2 s; age-structured
5.3 s; hybrid 7.0 s, and 9.8 s with the pilot that calibrates beta to the
measured R0 (the default on the hybrid network). The hybrid network builds four
edge sets, so a 10k-agent year costs about 1.7× the random net's, 2.3× with the
pilot. Owner: after the deploy, time a hybrid scenario through the binding as in
step 4 and add the row to the table above.

A fitted run (Part 2, 7.7) costs one full run per search step before the
replicates, at most eight. Locally (the same machine and settings,
2026-10-13), fitting the attack rate to 30% at 10k agents took 8 runs and
41 s on the random network for a year (the search reached 31.4%), and 7 runs
and 29 s on the hybrid network with a school closure for six months (29.5%);
the same hybrid scenario at 50k agents took 82 s. The service's per-attempt
timeout is 270 s (`SIM_TIMEOUT_SECONDS`; 120 s until 2026-12-05, when the
run cap was raised) and Vercel runs at about 1.5× the local time. Under the
120 s limit a fit at 10k agents fit and a hybrid fit at 50k agents did
not: keep fitted scenarios to 10k agents on Vercel (section 6j's first step
does), or run larger ones against the local service. Owner: after the
deploy, time a fitted scenario once from the activity's run duration and add
it here.

A fit that keeps R0 (follow-up spec 6) moves `disease.rel_sus_cv` or
`behavior_response.scale` instead of beta, at most eight runs like a beta
fit. On Starsim 3 (2026-10-13; hybrid, 10k agents, a year) a trial cost about
10 s whatever the lever, so a search that needs all eight trials was at the
120 s limit. On Starsim v4 a run as an ODE takes well under a second, and a
hybrid run as agents about 0.2 s in process. Owner: time one year-long
hybrid fit after the deploy; if it is cut off, raise `SIM_TIMEOUT_SECONDS`
(the function allows 300 s) or fit over six months.

**Hobby watch rule.** The project runs on Vercel Hobby, which includes 4
Active CPU hours a month and pauses the whole project for the rest of the
30-day window when exceeded. During the study check Usage > Active CPU
weekly. If it passes 2 hours before mid-month, or a participant reports the
app paused, upgrade the team to Pro ($20 a month; usage at this scale is a
dollar or two and covered by the plan's credit). Nothing in the code changes.

**Moving the service elsewhere.** `sim/Dockerfile` builds the same service as
a container (`docker build -f sim/Dockerfile -t epichat-sim .`). Run it on
Render, Cloud Run, or a VM, set `SIM_INTERNAL_URL` to its address and
`SIM_SHARED_SECRET` to the same secret on both sides, and remove the `sim`
service and the binding from `vercel.json`. The web app does not change.
