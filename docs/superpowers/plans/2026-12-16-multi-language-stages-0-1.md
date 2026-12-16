# EpiChat in other languages, stages 0 and 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the web app ready for other languages: code stops recognising things by their English label (stage 0), then a typed catalogue of texts, a language chosen by a button and kept in a cookie, and the assistant told the interface language (stage 1), with the sign-in page and the top bar as the first translated parts.

**Architecture:** One TypeScript module per language under `web/lib/i18n/catalogue/`, English as the source and the type. The language of a request is resolved once on the server from a cookie, then the browser's language, among the languages a setting offers. Server code gets the catalogue by a function; client components get it from a provider that the root layout picks per language, so a browser loads only its own language beside English.

**Tech Stack:** Next.js 16.3.8 (App Router; read `web/node_modules/next/dist/docs/` before writing Next code, as `web/AGENTS.md` says), React 19, TypeScript 5, vitest 5, the platform's `Intl`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-16-multi-language-design.md`

## Global Constraints

- With the language English nothing changes: every English text keeps its exact wording, and the assistant's instructions (`systemBlocks`), every tool result's `content` and `tests/fixtures/parity.json` stay byte-identical. The one English wording change is `WHERE_NOTE` (Task 9).
- Language codes: `en`, `es`, `fr`, `zh` (Simplified Chinese). `<html lang>` values: `en`, `es`, `fr`, `zh-Hans`.
- Numbers are written one way in every language, as today (12,345.6). No number helper changes.
- The profile's "Preferred language" is never written by the button and never read to set the interface or to tell the assistant.
- A language missing from `OFFERED_LANGUAGES` (default `en`) cannot be reached by cookie or browser language, except by a researcher account (`isResearcher` in `web/lib/config.ts`).
- What the assistant reads stays English. Fence tags (`next`, `recap`) and `stage:` lines keep their keywords.
- `/admin` stays English. The agreement part of `/consent` stays English (stage 2 adds the line above it).
- No database migration. No stored row is rewritten; rows stored before a change must keep working.
- Two pull requests: stage 0 from branch `i18n-ids`, stage 1 from branch `i18n-foundation` (branched from main after stage 0 is merged, or from `i18n-ids` if it is not yet). main is protected: push the branch, open a PR, the owner merges.
- Commands, from `web/`: `node node_modules/vitest/vitest.mjs run`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js lib tests app components`. All three pass before each commit that ends a task.
- Privacy and profile wording is the owner's to approve; it is proposed through the stage 1 PR.

## Review Focus

1. **A stale or forged cookie** (`epichat_lang=de`, `=zh` while Chinese is not offered, an empty or very long value): the page shows the browser's language if offered, otherwise English, and never errors. Pinned in Task 5.
2. **A browser language that is a variant** (`es-MX`, `fr-CA`, `zh-CN`, `zh-TW`, `pt-BR;q=0.9,es;q=0.8`): `es-MX` → Spanish, `fr-CA` → French, `zh-CN` and `zh-Hans-*` → Chinese, `zh-TW`, `zh-HK` and `zh-Hant-*` → no match (Traditional is not offered), quality values respected. Pinned in Task 5.
3. **A stopped reply stored before stage 0** (a notice row with the English sentence and no code): it is still shown when the conversation is opened again. Pinned in Task 3.
4. **Switching language while a reply is streaming**: the menu is disabled while a reply is in progress, so a reload cannot cut a reply. Pinned in Task 8.
5. **A language switched mid-conversation**: the assistant's cached instructions stay the same block; only the small language block changes, and with English there is no second block at all. Pinned in Task 7.

---

# Stage 0: identifiers (branch `i18n-ids`)

No visible change. Every existing test passes unchanged except where a task says a test is edited.

The design also asks that a string serving both the person and the assistant be split. That happens where each label moves to the catalogue (stages 2 and 3): the constant of today stays as what the assistant reads (`ROLE_LABELS` and the other enum labels in the "About" block, `VIEW_LABELS` sent as `chart_views`, the warnings in a tool result's `content`), and the catalogue entry is what the person sees. Nothing is needed for it in stage 0.

### Task 1: Headline tiles carry an id

**Files:**
- Modify: `web/lib/sim/headline.ts` (the `HeadlineCell` type at line 51; the cells built at lines 83-84, 143-148, 157-160; `SO_FAR` at line 89; the filter at line 78)
- Test: `web/tests/sim/headline.test.ts` (existing file if present, otherwise create)

**Interfaces:**
- Produces: `export type HeadlineId = "peak_day" | "peak_infected" | "attack_rate" | "infections_per_person" | "deaths" | "peak_hospital" | "peak_icu"`; `HeadlineCell = { id: HeadlineId; label: string; value: string; range: string | null }`.

- [ ] **Step 1: Write the failing test**

```ts
it("gives every tile an id, and marks the unfinished ones by id", () => {
  const h = headline(STATS, 36.3, undefined, undefined, "tail");
  expect(h.cells.map((c) => c.id)).toEqual(["peak_day", "peak_infected", "attack_rate", "deaths"]);
  // after the peak, the peak tiles are final; the totals are "so far"
  expect(h.cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate so far", "Disease deaths so far"]);
});
```
(`STATS` is the file's existing single-run fixture; reuse it.)

- [ ] **Step 2: Run it:** `node node_modules/vitest/vitest.mjs run tests/sim/headline.test.ts` — FAIL (`id` undefined).
- [ ] **Step 3: Add `id` to every cell where it is built; make `SO_FAR` a list of `HeadlineId` and the "rising" filter drop `peak_day` and `peak_infected` by id.** The `INFECTIONS_LABEL` tile is `infections_per_person`. Labels are unchanged.
- [ ] **Step 4: Run the whole suite, tsc, eslint** — PASS (other tests compare labels and values, which did not change).
- [ ] **Step 5: Commit** `Headline tiles carry an id; "so far" is decided by id`.

### Task 2: Scenario rows, configuration rows and parameter rows carry an id

**Files:**
- Modify: `web/lib/client/format.ts` (`configurationRows` line 79, `scenarioRows` line 95, `populationRow` line 106)
- Modify: `web/lib/client/parameters.ts` (row specs from line 78; `ParameterRow`; `SourceTag` line 26; `TAGS` line 190; the matches at lines 277 and 284)
- Modify: `web/lib/report/compose.ts` (lines 278, 285-295, 311, 317, 379), `web/components/panel/ScenarioSection.tsx` (line 17 and the `key`), `web/components/panel/ParametersSection.tsx` (lines 57-62), and any other reader of these rows that `tsc` reports
- Test: `web/tests/client/parameters.test.ts`, `web/tests/client/format.test.ts` (existing), `web/tests/report/compose.test.ts` (existing)

**Interfaces:**
- Produces:
  - `export type ViewRow = { id: string; label: string; value: string }`; `configurationRows(...)`, `scenarioRows(...)` return `ViewRow[]`; `populationRow(...)` returns a `ViewRow` with id `population`. Ids: `disease`, `model`, `country`, `population`, `agents`, `duration`, `r0`, `infectious_period`, `exposed_period`, `interventions`, and one snake_case id for each further row `configurationRows` builds.
  - Each parameter row spec and `ParameterRow` gain `id: string`, unique within the table; the rows the report looks up have ids `interventions` and `initial_infections`; the R₀ row is `r0`.
  - `export type SourceTag = "database" | "fetched" | "default" | "assumption" | "chat" | "run" | "reference"` and `export const SOURCE_TAG_LABELS: Record<SourceTag, string>` with today's words (`chat` → "set in chat", `run` → "set by the run", the others their own name).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/client/parameters.test.ts
it("gives every row a unique id and shows source tags through their labels", () => {
  const rows = parameterGroups(PARAMS, SOURCES).flatMap((g) => g.rows);
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  expect(SOURCE_TAG_LABELS.chat).toBe("set in chat");
  expect(SOURCE_TAG_LABELS.run).toBe("set by the run");
});
// tests/client/format.test.ts
it("identifies scenario rows by id", () => {
  expect(scenarioRows(CONFIG, "Measles").map((r) => r.id)).toEqual(["disease", "model", "country", "duration", "interventions"]);
});
```
(Use each file's existing fixtures and the existing name of the grouping function.)

- [ ] **Step 2: Run them** — FAIL.
- [ ] **Step 3: Add the ids and change every comparison of a label with an English word to compare the id.** In `compose.ts` the `rowsFor` mapping and the two `startsWith("R₀")` lookups use `id === "r0"`; the report's displayed labels and values are unchanged. `ScenarioSection` inserts the population row after the row with id `country` and keys by id. `ParametersSection` keys by `row.id` and shows `SOURCE_TAG_LABELS[tag]`.
- [ ] **Step 4: Search for what is left:** `grep -rnE 'label === "|label\.startsWith\(|\.label === ' lib components` from `web/`. Expected: only `lib/client/conversations.ts` (date group labels compared with each other, not with a word) and `lib/client/tryNext.ts` (a type check). Anything else is changed to an id in this task.
- [ ] **Step 5: Run the whole suite, tsc, eslint** — PASS. Tests that asserted the tag words on a row are edited to assert the tag code and, where they render, the label.
- [ ] **Step 6: Commit** `Rows of the scenario, the configuration and the parameters carry ids; source tags are codes with labels`.

### Task 3: Notices carry a code

**Files:**
- Modify: `web/lib/chat/events.ts` (the notice block at line 18, the constants at lines 24-32, line 87), `web/lib/chat/handleChat.ts` (lines 357 and 360), `web/lib/db/turns.ts` (`shownBlocks`, line 103), `web/components/Chat.tsx` (line 286)
- Test: `web/tests/db/turns.test.ts`, `web/tests/chat/stop.test.ts` (existing)

**Interfaces:**
- Produces: `export type NoticeCode = "stopped" | "time_limit"`; the notice block is `{ kind: "notice"; message: string; code?: NoticeCode }`; `export const KEPT_CODES: readonly NoticeCode[] = ["stopped", "time_limit"]`; a discarded turn's result carries `code?: "stopped_nothing" | "time_limit_nothing"` beside `message`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/db/turns.test.ts
it("shows a stopped turn stored with a code, whatever its sentence says", () => {
  expect(shown("aborted", [notice({ message: "Se detuvo esta respuesta.", code: "stopped" })])).not.toBeNull();
});
it("still shows a stopped turn stored before notices had codes", () => {
  expect(shown("aborted", [notice({ message: STOPPED_NOTICE })])).not.toBeNull();
  expect(shown("aborted", [notice({ message: "Something else." })])).toBeNull();
});
```
(`shown` and `notice` are small helpers over the file's existing way of reading a stored turn.)

- [ ] **Step 2: Run them** — FAIL on the first.
- [ ] **Step 3: Send the code with both notices in `handleChat.ts`, and with the two "nothing kept" results; `shownBlocks` keeps an aborted turn whose notice has a code in `KEPT_CODES`, or has no code and a message in `KEPT_NOTICES`; `Chat.tsx` branches on `result.code === "stopped_nothing"`.** The stream event type for a failed turn gains the optional `code`; older clients ignore it.
- [ ] **Step 4: Mark the two places that depend on English citation text** with a one-line comment each, saying citations stay English in this version: `isStateAges` in `web/lib/data/adminUnits.ts` and `sourceOfCitation` (find it with grep).
- [ ] **Step 5: Run the whole suite, tsc, eslint** — PASS.
- [ ] **Step 6: Commit** `Stop and time-limit notices carry a code; stored English notices still count`.

### Task 4: Stage 0 pull request

- [ ] **Step 1:** Reviewer agent on the diff `origin/main...i18n-ids` (read with `git diff`, no branch switch): ask for any remaining place where behaviour depends on English display text. Fix what it finds.
- [ ] **Step 2:** Push `i18n-ids`, open the PR ("Stage 0 of other languages: identifiers, no visible change"), wait for the checks, report. Merge only on the owner's word; then check production shows a conversation with a stopped reply as before.

---

# Stage 1: foundation (branch `i18n-foundation`)

### Task 5: Languages, the offered setting, and the language of a request

**Files:**
- Create: `web/lib/i18n/locales.ts`, `web/lib/i18n/server.ts`
- Modify: `web/lib/config.ts` (`Settings`, `loadSettings`), `web/.env.example`, `web/docs/DEPLOY.md` (a step: "Offering a language")
- Test: `web/tests/i18n/locales.test.ts`, `web/tests/lib/config.test.ts`

**Interfaces:**
- Produces, in `locales.ts` (no server imports; usable in the browser):
  - `export const LOCALES = ["en", "es", "fr", "zh"] as const; export type Locale = (typeof LOCALES)[number]; export const DEFAULT_LOCALE: Locale = "en"`
  - `export const LOCALE_NAMES: Record<Locale, string> = { en: "English", es: "Español", fr: "Français", zh: "简体中文" }`
  - `export const ENGLISH_NAMES: Record<Locale, string> = { en: "English", es: "Spanish", fr: "French", zh: "Simplified Chinese" }`
  - `export const HTML_LANG: Record<Locale, string> = { en: "en", es: "es", fr: "fr", zh: "zh-Hans" }`
  - `export const LOCALE_COOKIE = "epichat_lang"; export const LOCALE_COOKIE_MAX_AGE = 31_536_000`
  - `export function isLocale(value: unknown): value is Locale`
  - `export function offeredLocales(setting: readonly string[], researcher: boolean): Locale[]` — English always, first; the setting's known codes in `LOCALES` order; every locale for a researcher.
  - `export function matchAccepted(header: string | null | undefined, offered: readonly Locale[]): Locale | null`
  - `export function resolveLocale(input: { cookie: string | undefined; acceptLanguage: string | null; offered: readonly Locale[] }): Locale`
- Produces, in `config.ts`: `Settings.offeredLanguages: string[]` from `OFFERED_LANGUAGES` (comma-separated, default `en`).
- Produces, in `server.ts` (server only): `export const requestLocale: () => Promise<Locale>` (wrapped in React `cache`). It imports nothing from `lib/profiles.ts`. `requestLocale` reads the cookie and `accept-language` through `next/headers`; when the cookie names a catalogue language that the setting does not offer, it looks up the signed-in address once (`createClient().auth.getUser()`) and accepts the language only for a researcher; it never throws (any failure → the browser's language, then English).

- [ ] **Step 1: Write the failing tests**

```ts
describe("the language of a request", () => {
  const all: Locale[] = ["en", "es", "fr", "zh"];
  it("takes the cookie when that language is offered", () => {
    expect(resolveLocale({ cookie: "fr", acceptLanguage: "es", offered: all })).toBe("fr");
  });
  it.each([["de"], ["zh"], [""], ["x".repeat(500)], [undefined]])("ignores the cookie %j when it is not an offered language", (cookie) => {
    expect(resolveLocale({ cookie, acceptLanguage: "es-MX,en;q=0.5", offered: ["en", "es"] })).toBe("es");
    expect(resolveLocale({ cookie, acceptLanguage: null, offered: ["en", "es"] })).toBe("en");
  });
  it.each([
    ["es-MX", "es"], ["fr-CA,fr;q=0.9", "fr"], ["zh-CN", "zh"], ["zh-Hans-SG", "zh"], ["zh", "zh"],
    ["zh-TW", null], ["zh-HK", null], ["zh-Hant-TW", null], ["pt-BR;q=0.9,es;q=0.8", "es"], ["en;q=0.1,fr;q=0.9", "fr"], ["de", null], ["", null], [null, null],
  ])("matches the browser's %j to %j", (header, want) => {
    expect(matchAccepted(header, all)).toBe(want);
  });
  it("offers English alone by default, the setting's languages to the public, and all of them to a researcher", () => {
    expect(offeredLocales(["en"], false)).toEqual(["en"]);
    expect(offeredLocales(["es", "xx", "en"], false)).toEqual(["en", "es"]);
    expect(offeredLocales([], false)).toEqual(["en"]);
    expect(offeredLocales(["en"], true)).toEqual(["en", "es", "fr", "zh"]);
  });
});
// tests/lib/config.test.ts
it("reads the offered languages, English alone by default", () => {
  expect(loadSettings({}).offeredLanguages).toEqual(["en"]);
  expect(loadSettings({ OFFERED_LANGUAGES: "en, es ,fr" }).offeredLanguages).toEqual(["en", "es", "fr"]);
});
```

- [ ] **Step 2: Run them** — FAIL (module missing).
- [ ] **Step 3: Implement `locales.ts`, the setting, and `server.ts`.** `matchAccepted` sorts by quality value (missing = 1, `q=0` dropped), compares on the primary subtag, and treats a `zh` tag with region `TW`, `HK` or `MO`, or script `Hant`, as no match.
- [ ] **Step 4: Add `OFFERED_LANGUAGES=` to `.env.example` with a one-line comment, and the DEPLOY step** (set it in Vercel for Production only after a language's reader has approved it; researcher accounts can choose every language before that).
- [ ] **Step 5: Run the whole suite, tsc, eslint** — PASS.
- [ ] **Step 6: Commit** `Languages, the OFFERED_LANGUAGES setting, and the language of a request`.

### Task 6: The catalogue and how code reaches it

**Files:**
- Create: `web/lib/i18n/catalogue/en.ts`, `es.ts`, `fr.ts`, `zh.ts`; `web/lib/i18n/catalogue/index.ts`; `web/lib/i18n/dates.ts`
- Create: `web/components/i18n/TextsContext.tsx`, `web/components/i18n/EnTexts.tsx`, `EsTexts.tsx`, `FrTexts.tsx`, `ZhTexts.tsx`
- Modify: `web/app/layout.tsx`, `web/app/globals.css`
- Test: `web/tests/i18n/catalogue.test.ts`, `web/tests/i18n/dates.test.ts`, `web/tests/app/layout.test.ts` (create)

**Interfaces:**
- Produces:
  - `en.ts`: `export const en = { ... }` and `export type Catalogue = typeof en`. Each entry is a `string` or a function returning `string`; entries are grouped by area (`languageMenu`, `signIn`, `header`, `legal`; more areas arrive in later stages). The other three files are `export const es: Catalogue = { ... }` and so on, so the compiler refuses a missing entry or a different signature.
  - `index.ts`: `export function catalogueFor(locale: Locale): Catalogue` (server and tests) and `export const SHARED: readonly string[]` (texts allowed to be identical to English: "EpiChat", "Google", "Starsim", "R₀", "SEIR", "English", "Español", "Français", "简体中文").
  - `dates.ts`: `export function longDate(locale: Locale, date: Date): string` — `en` keeps `en-GB` (day month year, UTC), `es` → `es`, `fr` → `fr`, `zh` → `zh-Hans`. Call sites move with their sentences in later stages; none changes here.
  - `TextsContext.tsx` (`"use client"`): `export const TextsContext = createContext<{ locale: Locale; texts: Catalogue }>({ locale: "en", texts: en })`, `export function useTexts(): Catalogue`, `export function useLocale(): Locale`.
  - `EsTexts.tsx` and its siblings (`"use client"`): each imports only its own language and renders `<TextsContext value={{ locale: "es", texts: es }}>{children}</TextsContext>`.
- Consumes: `requestLocale`, `HTML_LANG` (Task 5).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/i18n/catalogue.test.ts
const leaves = (o: object, path = ""): [string, unknown][] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? leaves(v, `${path}${k}.`) : [[`${path}${k}`, v]]));
describe.each(["es", "fr", "zh"] as const)("the %s catalogue", (locale) => {
  const english = new Map(leaves(en));
  it("has every English entry, of the same kind and arity", () => {
    const own = new Map(leaves(catalogueFor(locale)));
    expect([...own.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, value] of english) {
      expect(typeof own.get(key)).toBe(typeof value);
      if (typeof value === "function") expect((own.get(key) as Function).length).toBe(value.length);
    }
  });
  it("repeats no English sentence outside the shared names", () => {
    for (const [key, value] of leaves(catalogueFor(locale))) {
      if (typeof value === "string" && value === english.get(key)) expect(SHARED, key).toContain(value);
    }
  });
});
// tests/i18n/dates.test.ts
it("writes a long date in each language, English as today", () => {
  const d = new Date(Date.UTC(2026, 11, 14));
  expect(longDate("en", d)).toBe("14 December 2026");
  expect(longDate("es", d)).toBe("14 de diciembre de 2026");
  expect(longDate("fr", d)).toBe("14 décembre 2026");
  expect(longDate("zh", d)).toBe("2026年12月14日");
});
// tests/app/layout.test.ts: reads app/layout.tsx and asserts it contains `HTML_LANG[` and no `lang="en"`.
```

- [ ] **Step 2: Run them** — FAIL.
- [ ] **Step 3: Create the catalogue with the `languageMenu` area only** (`label: "Language"`, in the four languages: "Idioma", "Langue", "语言"), `catalogueFor`, `longDate`, the context and the four provider components.
- [ ] **Step 4: Root layout.** `RootLayout` becomes `async`, awaits `requestLocale()`, sets `<html lang={HTML_LANG[locale]}>` and wraps `children` in the provider of that language, chosen from a `Record<Locale, ComponentType>` so the server renders exactly one of them. In `globals.css`, under `:lang(zh-Hans)`, set `--font-serif` to `var(--font-newsreader), "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", SimSun, serif` and `--font-mono` to its current list followed by `"Noto Sans Mono CJK SC", monospace`.
- [ ] **Step 5: Check the Latin fonts cover Spanish and French.** In a local run with the cookie set to `es` then `fr`, a page showing `¿ ¡ ñ á é í ó ú ü « » œ ç à è ù â ê î ô û ë ï` renders every letter in Newsreader (browser devtools: "Rendered fonts"). If any falls back, add `"latin-ext"` to both `subsets` in `layout.tsx`.
- [ ] **Step 6: Run the whole suite, tsc, eslint, and `node node_modules/next/dist/bin/next build`** — all pass. In the build output, confirm the string "Idioma" is not in the chunks an English page loads (search `.next/static/chunks` for it and compare with the English sign-in page's script list); if it is, note it in the PR, it does not block.
- [ ] **Step 7: Commit** `A typed catalogue of texts in four languages, reached by a function on the server and a provider in the browser`.

### Task 7: The assistant is told the interface language

**Files:**
- Modify: `web/lib/chat/prompt.ts` (`systemBlocks`, line 189), `web/lib/chat/handleChat.ts` (line 326 and the handler's arguments), `web/app/api/chat/route.ts`
- Test: `web/tests/chat/prompt.test.ts`

**Interfaces:**
- Consumes: `Locale`, `ENGLISH_NAMES`, `LOCALE_NAMES`, `requestLocale`.
- Produces: `export function languageBlock(locale: Locale): string | null` (null for `en`); `systemBlocks(locale: Locale = "en")`; `handleChat` takes `locale: Locale` in its arguments and the route passes `await requestLocale()`.

The block's text, with `{language}` = `ENGLISH_NAMES[locale]` and `{native}` = `LOCALE_NAMES[locale]`:

```
# Interface language
The person's EpiChat pages are shown in {language} ({native}).
- Answer in the language the person writes in, as always. Your suggested replies and your recap are in that same language. When a message does not show a language (a pressed button, a pasted table, numbers alone), answer in {language}.
- Write a report in {language}, every section of it, whatever language the conversation is in.
- Write numbers the same way in every language: 12,345.6, with a comma between thousands and a point for decimals.
- Name a run as the pages do: "Run 3".
- Keep the fenced blocks' tags and every tool argument exactly as these instructions give them; they are not translated.
```

- [ ] **Step 1: Write the failing tests**

```ts
it("leaves the instructions untouched in English", () => {
  expect(systemBlocks("en")).toEqual([{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral", ttl: "1h" } }]);
  expect(systemBlocks()).toEqual(systemBlocks("en"));
  expect(languageBlock("en")).toBeNull();
});
it("adds the language after the cached instructions, never inside them", () => {
  const blocks = systemBlocks("es");
  expect(blocks).toHaveLength(2);
  expect(blocks[0]).toEqual(systemBlocks("en")[0]);
  expect(blocks[1]).toEqual({ type: "text", text: languageBlock("es") });
  expect(languageBlock("es")).toContain("shown in Spanish (Español)");
  expect(languageBlock("zh")).toContain("shown in Simplified Chinese (简体中文)");
  expect(languageBlock("fr")).toContain("12,345.6");
});
```

- [ ] **Step 2: Run them** — FAIL.
- [ ] **Step 3: Implement.** The second block has no `cache_control`, so the long instructions stay one cached prefix shared by every language.
- [ ] **Step 4: Add a `handleChat` test** in the file that already drives it with a fake model client: with `locale: "fr"` the request's `system` has two blocks; with `"en"`, one, deep-equal to before.
- [ ] **Step 5: Run the whole suite, tsc, eslint** — PASS.
- [ ] **Step 6: Commit** `The assistant is told the interface language in a block after its cached instructions`.

### Task 8: The language menu

**Files:**
- Create: `web/components/LanguageMenu.tsx`
- Modify: `web/components/ChatHeader.tsx` and its parent that builds its props (`web/app/chat/page.tsx`, `web/app/chat/[id]/page.tsx` through the chat component), `web/app/sign-in/page.tsx`
- Test: `web/tests/app/languageMenu.test.tsx`

**Interfaces:**
- Consumes: `offeredLocales`, `HTML_LANG`, `LOCALE_NAMES`, `LOCALE_COOKIE`, `LOCALE_COOKIE_MAX_AGE`, `useTexts`, `useLocale`.
- Produces: `export function LanguageMenu({ offered, disabled }: { offered: Locale[]; disabled?: boolean })` — renders nothing when `offered.length < 2`; otherwise a `<select aria-label={texts.languageMenu.label}>` with one `<option value={code} lang={HTML_LANG[code]}>` per offered language showing `LOCALE_NAMES[code]`, the current language selected. On change it sets the cookie (`path=/; max-age=31536000; samesite=lax`) and reloads the page. `export function languageCookie(locale: Locale): string` builds the cookie string (tested apart from the DOM).
- `ChatHeader` gains `languages: Locale[]` and passes `disabled={busy}`.

- [ ] **Step 1: Write the failing tests**

```tsx
it("is not shown when one language is offered", () => {
  expect(renderToStaticMarkup(<LanguageMenu offered={["en"]} />)).toBe("");
});
it("lists each offered language by its own name", () => {
  const html = renderToStaticMarkup(<LanguageMenu offered={["en", "es", "zh"]} />);
  expect(html).toContain(">English<"); expect(html).toContain(">Español<"); expect(html).toContain(">简体中文<");
  expect(html).not.toContain("Français");
});
it("is disabled while a reply is in progress", () => {
  expect(renderToStaticMarkup(<LanguageMenu offered={["en", "es"]} disabled />)).toContain("disabled");
});
it("writes a cookie for the whole site that lasts a year", () => {
  expect(languageCookie("fr")).toBe("epichat_lang=fr; path=/; max-age=31536000; samesite=lax");
});
it("keeps the interface language apart from the profile's survey answer", () => {
  expect(readFileSync("components/LanguageMenu.tsx", "utf8")).not.toMatch(/api\/profile|preferredLanguage/);
  expect(readFileSync("lib/i18n/server.ts", "utf8")).not.toMatch(/profiles|preferred_language|preferredLanguage/);
});
```

- [ ] **Step 2: Run them** — FAIL.
- [ ] **Step 3: Implement the component; place it** in `ChatHeader` before the "Researcher view" link, and at the top right of the sign-in page. The chat pages pass `offeredLocales(settings.offeredLanguages, researcher)`; the sign-in page passes `offeredLocales(settings.offeredLanguages, false)`. Style with the header's existing `QUIET` look. The shared-conversation page and the first-steps pages get the menu in stage 2, when they have texts to switch.
- [ ] **Step 4: Run the whole suite, tsc, eslint** — PASS.
- [ ] **Step 5: Commit** `A language menu in the top bar and on the sign-in page, hidden while one language is offered`.

### Task 9: The sign-in page and the top bar read the catalogue; wording that changes

**Files:**
- Modify: `web/lib/i18n/catalogue/*.ts` (areas `signIn`, `header`, `legal`), `web/app/sign-in/page.tsx`, `web/components/SignInForm.tsx`, `web/components/signIn/HumanCheck.tsx`, `web/components/ForbiddenNotice.tsx`, `web/lib/signIn/flows.ts` (`MESSAGES`, `UNREACHABLE`, `TOO_MANY`), `web/components/ChatHeader.tsx`
- Modify: `web/lib/client/profile.ts` (`WHERE_NOTE`), `docs/privacy.html`
- Create: `web/tests/helpers/i18n.tsx` — `renderIn(locale: Locale, node: ReactNode): string` (static markup inside that language's provider) and `leaves(o: object): [string, unknown][]` (moved here from the catalogue test)
- Test: `web/tests/app/signIn.test.ts`, `web/tests/signIn/*.test.ts`, `web/tests/profile/whereAndLanguage.test.ts`, `web/tests/app/firstSteps.test.ts` (existing; edited where they read a sentence from a component's source), `web/tests/i18n/signInPage.test.tsx` (create)

**Interfaces:**
- Consumes: `catalogueFor`, `useTexts`, `requestLocale`.
- Produces: `signIn.*` entries for every text of the four sign-in files; texts with a value in them are functions (for example `codeSentTo: (email: string) => string`). `flows.ts` exports `messageFor(code: string, texts: Catalogue): string` in place of reading `MESSAGES` directly; its English results are the sentences of today. `legal.englishOnly` holds the line used from stage 2 on: en "This part is in English.", es "Esta parte está en inglés.", fr "Cette partie est en anglais.", zh "此部分为英文。".

- [ ] **Step 1: Write the failing tests**

```tsx
// tests/i18n/signInPage.test.tsx — renders the sign-in form inside each language's provider
it.each(["es", "fr", "zh"] as const)("shows no English sentence of the sign-in texts in %s", (locale) => {
  const html = renderIn(locale, <SignInForm domains={["*"]} google humanCheckKey={null} initial={{}} />);
  const english = leaves(en.signIn).map(([, v]) => v).filter((v): v is string => typeof v === "string" && !SHARED.includes(v) && v.length > 3);
  for (const sentence of english) expect(html, sentence).not.toContain(sentence);
});
it("shows the sign-in texts of today in English", () => {
  const html = renderIn("en", <SignInForm domains={["*"]} google humanCheckKey={null} initial={{}} />);
  expect(html).toContain(en.signIn.emailLabel);   // one assertion per text the first screen shows
});
// tests/profile/whereAndLanguage.test.ts
it("no longer says the pages stay in English", () => {
  expect(WHERE_NOTE).toBe("These two answers tell us who uses EpiChat and which languages to support first. They are not given to the assistant.");
});
```

- [ ] **Step 2: Run them** — FAIL.
- [ ] **Step 3: Move every text of the listed files into `en.signIn` and `en.header`, unchanged, and write the Spanish, French and Chinese entries.** The sign-in page (a server component) uses `catalogueFor(await requestLocale())`; the client components use `useTexts()`. The page's sentence with two links becomes entries for the parts around the links, in the order each language needs (a function taking the two link elements is fine in a server component). Product names stay as they are.
- [ ] **Step 4: Change `WHERE_NOTE`** to the sentence in the test, and in `docs/privacy.html`:
  - under "Cookies", add: "If you choose a language for EpiChat's pages, that choice is kept in a cookie in your browser.";
  - in the Anthropic item, after "what the assistant remembers about you", add: "and, when your pages are not in English, which language they are in";
  - leave the notice's date and `TERMS_VERSION` unchanged.
- [ ] **Step 5: Edit the tests that read these files' source for a sentence** so they assert the sentence on `en` (the catalogue) and that the component uses the entry. The English sentences asserted do not change.
- [ ] **Step 6: Run the whole suite, tsc, eslint** — PASS.
- [ ] **Step 7: Commit** `The sign-in page and the top bar in four languages; the profile note and the privacy notice follow`.

### Task 10: The readers' page

**Files:**
- Create: `web/lib/i18n/review.ts`, `web/lib/i18n/examples.ts`, `web/app/admin/texts/page.tsx`
- Test: `web/tests/i18n/review.test.ts`

**Interfaces:**
- Produces:
  - `examples.ts`: `export const EXAMPLES: Examples` where `Examples` maps every function entry of `Catalogue` to a non-empty list of argument tuples (`{ [area]: { [key]: Parameters<fn>[] } }`, a mapped type, so a new function text without an example fails `tsc`).
  - `review.ts`: `export type ReviewRow = { key: string; english: string; text: string }` and `export function reviewRows(locale: Locale): ReviewRow[]` — one row per string entry, one per example of a function entry (key suffixed `#1`, `#2`).
  - `/admin/texts?lang=es`: researcher-only like `/admin` (same guard), in English, a table of key, English and the language, with `lang` set on the third column. A reader gets it from the owner as a saved page.

- [ ] **Step 1: Write the failing test**

```ts
it("lists every text beside its English, functions filled in with their examples", () => {
  const rows = reviewRows("es");
  expect(rows.find((r) => r.key === "languageMenu.label")).toEqual({ key: "languageMenu.label", english: "Language", text: "Idioma" });
  const filled = rows.filter((r) => r.key.startsWith("signIn.codeSentTo#"));
  expect(filled.length).toBeGreaterThan(0);
  for (const r of rows) { expect(r.text).not.toMatch(/undefined|\[object/); expect(r.english).not.toMatch(/undefined|\[object/); }
});
```

- [ ] **Step 2: Run it** — FAIL.
- [ ] **Step 3: Implement the examples, the rows and the page.**
- [ ] **Step 4: Run the whole suite, tsc, eslint** — PASS.
- [ ] **Step 5: Commit** `A page for a language's reader: every text beside its English`.

### Task 11: Try it, review it, open the pull request

- [ ] **Step 1: Local run** with `OFFERED_LANGUAGES=en,es,fr,zh` in the local environment (not committed): the sign-in page in each language through the menu; `<html lang>` follows; reload keeps the language; with the setting back to `en` the menu is gone and a leftover cookie `epichat_lang=es` shows English. Signing in is the owner's; what needs a signed-in session (the top bar's menu, the assistant's block reaching the model) is covered by the tests and checked on production after the merge with the owner's researcher account.
- [ ] **Step 2: Reviewer agent** on `origin/main...i18n-foundation`: the five Review Focus lines, the Global Constraints, and whether any English text changed besides `WHERE_NOTE`. Fix what it finds.
- [ ] **Step 3: Push, open the PR** ("Stage 1 of other languages: the foundation"). The body lists: what the owner must approve (the `WHERE_NOTE` sentence, the two privacy sentences, the translations of the sign-in page for the readers), that nothing changes on production until `OFFERED_LANGUAGES` is set, and that a researcher account can already choose every language. Wait for the checks, report, merge only on the owner's word, then check production in English is unchanged.
