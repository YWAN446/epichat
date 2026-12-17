import { en, type Catalogue } from "./catalogue/en";
import { longDate } from "./dates";

// Server side only: the readers' page (app/admin/texts) fills each text that takes values with these. A mapped type, so a
// new function text without examples fails tsc. A sentence that places a link or a word in bold takes the words that
// would be placed, here in square brackets so the reader sees where the link or the bold piece goes.
type ExamplesOf<T> = {
  [K in keyof T as T[K] extends (...args: never[]) => string ? K : T[K] extends object ? (keyof ExamplesOf<T[K]> extends never ? never : K) : never]: T[K] extends (
    ...args: infer A
  ) => string
    ? [A, ...A[]]
    : T[K] extends object
      ? ExamplesOf<T[K]>
      : never;
};
export type Examples = ExamplesOf<Catalogue>;

// A count in each plural class of the four languages: one (1, and 0 in French), many (a million in Spanish and French), other.
const COUNTS: [[number], ...[number][]] = [[0], [1], [2], [5], [21], [1_000_000]];
/** One example for each count of COUNTS, for an entry that takes more than the count. */
const eachCount = <T extends unknown[]>(make: (n: number) => T): [T, ...T[]] => [make(COUNTS[0][0]), ...COUNTS.slice(1).map(([n]) => make(n))];
// A value in a unit: the counts, and a fraction (French counts 1.5 as one).
const VALUES: [[number], ...[number][]] = [...COUNTS, [1.5]];
// A range, lowest to highest: each end in each plural class, and never one number twice.
const RANGES: [[number, number], ...[number, number][]] = [[7, 21], [0, 1], [1, 2], [1.5, 2], [2, 1_000_000], [1_000_000, 2_000_000]];

// Each example is built from the language's own catalogue, as the pages build it (app/sign-in/page.tsx,
// components/SignInForm.tsx, components/ForbiddenNotice.tsx): a sentence passed in is that language's sentence, a link or
// a bold piece is its words in square brackets. Values that are not texts are samples. The catalogue test calls each
// function with these: each text given must be written once, each number once, as commaInt or fmtValue writes it, and
// a count's examples must reach each plural class (COUNTS does).
export function examplesFor(t: Catalogue): Examples {
  const s = t.signIn;
  const email = "[name@example.org]";
  const q = t.quantities;
  const i = t.interventions;
  return {
    common: {
      run: [[1], [3]],
    },
    chat: {
      welcome: { questions: [[email]] },
      recap: { more: COUNTS },
      composer: { tooLong: [[6000], ...COUNTS] },
      reply: { backInTheBox: [[t.chat.reply.stoppedNothing]] },
      attach: {
        addedFromFile: eachCount((n): [number, string] => [n, "liberia.csv"]),
        readFromPicture: eachCount((n): [number, string] => [n, "table.png"]),
        readFromUnnamedPicture: COUNTS,
        fileUnopened: [["liberia.csv"]],
        pictureTooLarge: [["table.png"]],
        fileUnreadable: [["liberia.csv"]],
        raggedLine: [[2, "raw.csv"]],
        tooManyColumns: eachCount((n): [string, number] => ["wide.csv", n]),
        tooLargeForTable: eachCount((n): [string, number] => ["big.csv", n]),
        notATable: [["empty.csv"]],
        noNumbers: [["words.csv"]],
        tooManyRows: [["daily.csv", 1095, 400], ...eachCount((n): [string, number, number] => ["daily.csv", 1095, n]), ["daily.csv", 1, 400]],
        unnamedPictureTooManyRows: [[1095, 400], ...eachCount((n): [number, number] => [1095, n]), [1, 400]],
        countsTooLong: [[6004, 6000], [1, 0], [2, 1], [1_000_000, 6000]],
      },
    },
    sidebar: {
      deleteLabel: [["Measles in Nairobi"]],
      confirmDeleteLabel: [["Measles in Nairobi"]],
    },
    dashboard: {
      report: {
        facts: [...eachCount((n): [number, number, number] => [3, n, 1500]), [3, 8, 1], [3, 8, 2], [3, 8, 1_000_000]],
        ready: [
          [`[${t.dashboard.report.readyLabel}]`, "Measles in Nairobi", 1],
          [`[${t.dashboard.report.readyLabel}]`, "Measles in Nairobi", 2],
        ],
      },
    },
    activity: {
      status: { unknownTool: [["something_new"]] },
      summary: {
        failed: [[t.activity.tools.run_simulation], ["something_new"]],
        lookedUp: [["Measles"]],
        fetched: COUNTS,
        searched: [[2], [5], [21], [1_000_000]],
        read: COUNTS,
        ranIn: [[t.activity.seconds(42)], [t.activity.minutes(1.8)]],
        wroteVersion: [[1], [2]],
        rememberedThis: [["Prefers tables"]],
        listed: COUNTS,
      },
      seconds: [[1], [2], [42], [59]],
      minutes: [[1], [1.8], [2], [12.5]],
    },
    share: {
      snapshot: eachCount((n): [string, number] => [longDate(t.locale, new Date(Date.UTC(2026, 9, 9))), n]),
    },
    quantities: {
      units: {
        days: VALUES,
        weeks: VALUES,
        months: VALUES,
        years: VALUES,
        percentage: VALUES,
        percent: VALUES,
        year: VALUES,
        people: VALUES,
        "people per day": VALUES,
        "contacts/day": VALUES,
        "per day": VALUES,
        "per year": VALUES,
        "per 1,000 per year": VALUES,
        multiplier: VALUES,
        "coefficient of variation": VALUES,
      },
      ranges: {
        days: RANGES,
        weeks: RANGES,
        months: RANGES,
        years: RANGES,
        percentage: RANGES,
        percent: RANGES,
        year: RANGES,
        people: RANGES,
        "people per day": RANGES,
        "contacts/day": RANGES,
        "per day": RANGES,
        "per year": RANGES,
        "per 1,000 per year": RANGES,
        multiplier: RANGES,
        "coefficient of variation": RANGES,
      },
      distributed: [
        [q.units.days(8), q.distributions.gamma, 2.4],
        [q.units.days(1), q.distributions.lognormal, 0.5],
      ],
      list: [[[q.ageBand("0–17", 40), q.ageBand("18–64", 52), q.ageBand("65+", 8)]], [[i.treatment.all, i.treatment.noCapacityLimit, i.fromInfectious]]],
      seedOnDay: [
        [q.units.people(20), 5],
        [q.units.percentage(0.1), 30],
      ],
      imports: { perDay: COUNTS, oneEvery: [[1.5], [2], [5], [21], [1_000_000]] },
      population: {
        inBrackets: eachCount((n): [number, string, string] => [n, "Example County, Kenya", "you set it"]),
        sourced: eachCount((n): [number, string, string] => [n, "Kenya", "World Population Prospects (UN WPP)"]),
      },
      national: { agesAndCoverage: [["Kenya"]], ages: [["Kenya"]], coverage: [["Kenya"]], none: [["Kenya"]] },
      fit: { attack_rate: [[q.units.percentage(30)]], peak_day: [["60"]], peak_infections: [[q.units.people(500)]] },
      ageBand: [
        ["0–17", 40],
        ["65+", 8],
      ],
    },
    interventions: {
      window: {
        from: [[30], [1]],
        on: [[5], [0]],
        days: [[10, 40], [1, 3]],
        fromTo: [[30, 72], [0, 90]],
      },
      withWindow: [
        [i.vaccination.campaign(i.vaccination.coverage(q.units.percentage(70))), i.window.from(30)],
        [i.behaviour(q.units.percentage(40), q.units.percentage(0.5), 14), i.window.on(5)],
      ],
      vaccination: {
        plain: [[i.vaccination.coverage(q.units.percentage(70))], [i.vaccination.coverageNotSet]],
        campaign: [[i.vaccination.coverage(q.units.percentage(70))], [i.vaccination.coverageNotSet]],
        routine: [
          [i.vaccination.cohort(q.units.percentage(90)), i.vaccination.atMonths(9)],
          [i.vaccination.coverageNotSet, i.vaccination.atBirth],
        ],
        coverage: [[q.units.percentage(70)]],
        cohort: [[q.units.percentage(90)]],
        atMonths: COUNTS,
        atYears: COUNTS,
        efficacy: [[q.units.percentage(80)]],
        agesBetween: RANGES,
        agesOver: COUNTS,
        agesUnder: COUNTS,
        protection: [[q.units.days(180)]],
      },
      treatment: {
        share: [[q.units.percentage(50)]],
        capacity: COUNTS,
        efficacy: [[q.units.percentage(70)]],
        whileWaiting: [[0.3], [0.25]],
      },
      afterInfectious: [[q.units.days(2)], [q.units.days(1)]],
      testing: {
        everyDay: [[q.units.percentage(20)]],
        every: [[q.units.percentage(20), q.units.days(3)]],
        positivesTreatedWithEfficacy: [[q.units.percentage(80)]],
        sensitivity: [[q.units.percentage(90)]],
        specificity: [[q.units.percentage(98)]],
      },
      isolation: {
        share: [[q.units.percentage(40)]],
        cuts: [[q.units.percentage(80)]],
      },
      otherContacts: [["Market"]],
      contactReduction: [
        [i.contacts.school, q.units.percentage(100), i.window.fromTo(30, 72)],
        [i.otherContacts("Market"), q.units.percentage(50), i.window.from(10)],
      ],
      transmissionReduction: [[q.units.percentage(30), i.window.fromTo(0, 90)]],
      behaviour: eachCount((n): [string, string, number] => [q.units.percentage(40), q.units.percentage(0.5), n]),
      seasonality: [
        [0.3, 0],
        [0.25, 0.5],
      ],
      spans: {
        otherLayer: [["market"]],
        days: [
          [i.spans.names.isolation, 50, 182],
          [i.spans.layers.school, 1, 3],
        ],
        day: [[i.spans.names.treatment, 5]],
        toTheEnd: [[i.spans.days(i.spans.names.transmission_reduction, 100, 182)]],
      },
    },
    signIn: {
      about: [
        [s.openToAnyone, `[${s.privacyNotice}]`, `[${s.termsOfUse}]`],
        [s.openToInstitutions, `[${s.privacyNotice}]`, `[${s.termsOfUse}]`],
      ],
      questions: [[email]],
      ifMistakenWriteTo: [
        [s.unconfirmedAccount, email],
        [s.ineligibleAccount, email],
      ],
      ifMistakenWriteToTeam: [[s.unconfirmedAccount], [s.ineligibleAccount]],
      codeSentTo: [[email]],
      codeSentIfAccount: [[email]],
      codeArrives: [[s.codeSentTo(email)], [s.codeSentIfAccount(email)]],
      resendCodeIn: COUNTS,
      passwordRules: { length: COUNTS },
      useDomain: [["example.org"]],
    },
  };
}

/** The English examples. */
export const EXAMPLES: Examples = examplesFor(en);
