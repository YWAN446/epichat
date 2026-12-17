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

// Each example is built from the language's own catalogue, as the pages build it (app/sign-in/page.tsx,
// components/SignInForm.tsx, components/ForbiddenNotice.tsx): a sentence passed in is that language's sentence, a link or
// a bold piece is its words in square brackets. Values that are not texts are samples. The catalogue test calls each
// function with these: each text given must be written once, each number once, as commaInt or fmtValue writes it, and
// a count's examples must reach each plural class (COUNTS does).
export function examplesFor(t: Catalogue): Examples {
  const s = t.signIn;
  const email = "[name@example.org]";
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
