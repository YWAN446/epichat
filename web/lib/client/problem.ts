/**
 * Why something the person asked for did not happen, shown above the message box (a reply, attached counts) or beside what
 * failed: EpiChat's own sentence or a route's, each in the page's language (a route answers in the person's, which is the
 * page's: lib/i18n/server.ts).
 */
export type Problem = { text: string };

/** EpiChat's sentence, in the page's language. */
export const ownProblem = (text: string): Problem => ({ text });
