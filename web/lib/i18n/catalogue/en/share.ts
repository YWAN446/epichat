import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

// The Share dialog: a link to a frozen copy of the conversation.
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
};
