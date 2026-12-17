import { en, type Catalogue } from "./catalogue/en";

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
