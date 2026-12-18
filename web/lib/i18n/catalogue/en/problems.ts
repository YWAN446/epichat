import type { NoticeCode } from "../../../chat/events";
import type { TurnStop } from "../../../chat/runTurn";
import type { ParticipantStatus } from "../../../participant";
import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

// What a person is told when something fails or is cut short: the chat's notices and messages, the limits, and the routes'
// answers. What the assistant reads back (a tool's error, the marks that end a stopped reply) stays English and is not here
// (lib/chat/runTurn.ts). The box's own check of a message's length is chat.composer.tooLong, which the chat's route also
// answers with, and a reply stopped before it did anything is chat.reply.stoppedNothing. The English of the chat's technical
// failure, refusal and exhausted pause is the Python agent's; the rest of the chat's is CampusOtter's.
export const problems = {
  /** Under a reply that was stopped with something done, by the notice's code: the Stop button, or the time one reply can take. */
  notices: {
    stopped: "This reply was stopped before it finished. What it had done up to here is kept.",
    time_limit: "This reply ran out of time and was cut off: one reply can take five minutes at most. What it had done up to here is kept. Ask me to continue.",
  } satisfies Record<NoticeCode, string>,
  /** Under a reply cut off by the length limit. */
  cutOff: "This reply reached the length limit and was cut off. Ask me to continue.",
  /** Under a reply whose web search or page fetch failed: `code` is the search service's own (max_uses_exceeded), as it came. */
  webError: (code: string) => `WEB ERROR: ${code}`,
  /** Above the message box when a reply ended with nothing to keep, by why it ended. */
  discards: {
    refusal: "I'm unable to help with that request. Let's get back to epidemic simulations — what would you like to model?",
    paused: "That search ran longer than I can continue in one turn. Ask me again and I'll pick it up.",
    tool_limit: "That needed more steps than one message allows. Try a narrower question.",
    max_tokens: "That reply ran past the length limit before it finished. Try asking for less at once.",
    empty: "No reply came back. Please try again.",
  } satisfies Record<Exclude<TurnStop, "end_turn" | "aborted">, string>,
  /** Above the message box when a reply ran out of time before it had done anything. */
  timeLimitNothing: "That took longer than one reply can (five minutes), and nothing of it could be kept. Try a smaller step, such as a shorter or smaller run.",
  /** Above the message box when the chat cannot take a message or cannot answer it. */
  chat: {
    unreadable: "The request could not be read. Please reload the page.",
    empty: "Type a message first.",
    unavailable: "Something went wrong while processing that (a technical error, not a problem with your request). Please try again — the conversation is intact.",
    conversationInvalid: "This conversation can no longer be continued. Please start a new one.",
    conversationNotFound: "That conversation is no longer available. Please start a new one.",
  },
  /** The limits on messages: a person's for the day, and EpiChat's spending for the month. A picture of counts read counts as a message. */
  limits: {
    daily: (messages: number) => `You have reached today's limit of ${commaInt(messages)} ${plural("en", messages, { one: "message", other: "messages" })}. It resets at midnight Eastern time.`,
    monthlyBudget: "EpiChat has used its budget for this month. It will be available again on the 1st.",
  },
  /** A request refused before it is read, by where the person stands (lib/participant.ts). */
  refusals: {
    sign_in: "Please sign in.",
    forbidden: "This account cannot use EpiChat.",
    consent: "Please finish the first steps before continuing.",
    profile: "Please tell us about yourself before continuing.",
  } satisfies Record<Exclude<ParticipantStatus, "ok">, string>,
  /** A picture of counts that was not read into a table. */
  picture: {
    unreadable: "The picture could not be read. Try a PNG or JPEG file under 3 MB.",
    noTable: "No table of counts was found in the picture. EpiChat reads a table of numbers, not a chart: type or paste the counts instead.",
    notRead: "The picture could not be read into a table. Try a sharper picture of the table alone, or type or paste the counts.",
    unavailable: "The picture could not be read just now. Try again in a moment, or type or paste the counts.",
  },
  /** The other routes' answers: the profile, memories, references, reports, runs and their code, shares, and Stop. */
  routes: {
    failed: "Something went wrong. Please try again.",
    tryAgain: "Please try again.",
    noSuchDisease: "No such disease.",
    memoryFull: (cap: number) => `Your memory list is full (${commaInt(cap)}). Remove one to add another.`,
    memoryGone: "That memory is no longer there.",
    badFormat: "format must be md, html, docx, or pdf.",
    reportGone: "That report is no longer available.",
    exportsUnavailable: "Word and PDF exports are temporarily unavailable. Markdown and HTML still work.",
    runGone: "That run is no longer available.",
    scriptUnsupported: "This run was stored in a form its Starsim code can no longer be written from. Run the scenario again to download its code.",
    scriptUnavailable: "The Starsim code for this run is temporarily unavailable. Please try again.",
    conversationRequired: "conversationId is required.",
    conversationGone: "That conversation is no longer available.",
    nothingToShare: "Nothing to share yet.",
    noSuchReply: "No such reply.",
    notStopped: "The reply could not be stopped.",
  },
  /** Above a failed step's detail in the Activity section, on a page in another language: the detail stays English. */
  technicalDetail: "Technical detail",
};
