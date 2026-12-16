import type { Catalogue } from "./catalogue/en";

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

const COUNTS: [[number], ...[number][]] = [[0], [1], [2], [5], [21]];

export const EXAMPLES: Examples = {
  signIn: {
    about: [["[the sentence about who may use EpiChat]", "[the privacy notice link]", "[the terms of use link]"]],
    questions: [["name@example.org"]],
    ifMistakenWriteTo: [["[the sentence saying why the account was signed out]", "name@example.org"]],
    ifMistakenWriteToTeam: [["[the sentence saying why the account was signed out]"]],
    codeSentTo: [["[name@example.org]"]],
    codeSentIfAccount: [["[name@example.org]"]],
    codeArrives: [["[the sentence saying the code was sent]"]],
    resendCodeIn: COUNTS,
    passwordRules: { length: COUNTS },
    useDomain: [["example.org"]],
  },
};
