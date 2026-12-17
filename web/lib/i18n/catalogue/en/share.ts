import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

// The Share dialog: a link to a frozen copy of the conversation; and the page that link opens.
export const share = {
  heading: "Share this conversation",
  explanation: "Anyone with the link can read this conversation as it is now. Your email is not shown.",
  /** Not shown: the link field's name, read by a screen reader. */
  linkLabel: "Share link",
  copy: "Copy",
  copied: "Copied",
  /** `date` is written by lib/i18n/dates.ts; `turns` counts the person's messages with their replies. */
  snapshot: (date: string, turns: number) => `Snapshot taken ${date} · ${commaInt(turns)} ${plural("en", turns, { one: "turn", other: "turns" })}`,
  update: "Update snapshot",
  stop: "Stop sharing",
  create: "Create link",
  nothingYet: "Nothing to share yet.",
  failed: "Something went wrong. Please try again.",
  /** The page the link opens (/s/…), for anyone who has it: the conversation and the Dashboard's sections, read-only. */
  page: {
    /** Beside EpiChat's name at the top: `date` is written by lib/i18n/dates.ts. */
    takenOn: (date: string) => `A frozen copy of an EpiChat conversation, shared by one of its users on ${date}`,
    viewReport: "View report",
    noReport: "No report was written.",
    footer: "EpiChat is a research prototype from Emory University.",
    /** The whole page, for a link that was stopped or never existed. */
    unavailable: "This shared conversation is no longer available.",
  },
};
