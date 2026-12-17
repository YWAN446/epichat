/** Why something the person asked for did not happen, shown above the message box (a reply, attached counts). */
export type Problem = { text: string; english: boolean };

/** EpiChat's own sentence, in the page's language. */
export const ownProblem = (text: string): Problem => ({ text, english: false });
/** A route's or the stream's message, shown as it came: English, and marked so. */
export const problemAsItCame = (text: string): Problem => ({ text, english: true });
