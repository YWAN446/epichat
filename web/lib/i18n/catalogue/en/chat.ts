import type { Stage } from "../../../enums";
import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";

// The middle column and what frames it: the welcome, the decisions so far, the stages, the suggested replies, the message
// box and its notes, and the handles between the columns.
export const chat = {
  /** The six stages above the message box, as the glossary names them. */
  stages: {
    understand: "Understand",
    configure: "Configure",
    ground: "Ground in data",
    run: "Run",
    interpret: "Interpret",
    report: "Report",
  } satisfies Record<Stage, string>,
  /** The line under the stages: what happens at the current one. */
  stageHints: {
    understand: "Describe the outbreak you want to model: a disease, a place, and what you want to find out.",
    configure: "Check the configuration. When it looks right, ground it in real data.",
    ground: "Real data is applied. Run the simulation when you are ready.",
    run: "The simulation is running. This usually takes one to two minutes.",
    interpret: "Explore the results, change something and run again, or ask for a report.",
    report: "The report is ready. Download it from the Dashboard's Report section, or ask for changes.",
  } satisfies Record<Stage, string>,
  stagesLabel: "Workflow stage",

  welcome: {
    heading: "Which infectious disease scenario would you like to explore today?",
    tutorialOffer: "First time here, or want a refresher? Take a 5-minute tour.",
    takeTutorial: "Take the tutorial",
    notNow: "Not now",
    tryAnExample: "Or try an example",
    questions: (address: string) => `Questions about EpiChat: ${address}.`,
    profileHint: "Your profile shapes the answers. Edit it in the Dashboard's Profile tab.",
  },

  recap: {
    label: "Decisions so far",
    /** After the first decision while the list is closed: how many more there are. */
    more: (n: number) => `+${commaInt(n)} more`,
  },
  suggestedReplies: "Suggested replies",

  composer: {
    label: "Message",
    placeholder: "Message EpiChat",
    working: "Working…",
    send: "Send",
    stop: "Stop",
    stopping: "Stopping…",
    stopReply: "Stop the reply",
    stoppingReply: "Stopping the reply",
    tooLong: (max: number) => `That message is too long. Keep it under ${max} ${plural("en", max, { one: "character", other: "characters" })}.`,
  },

  /** What is said when a reply fails or will not stop. */
  reply: {
    interrupted: "The reply was interrupted. Please try again.",
    stopFailed: "The reply could not be stopped. It will go on to its end.",
    stopSlow: "The reply was asked to stop but has not answered. Reload the page to see what was kept of it.",
    stoppedNothing: "Stopped before anything was done.",
    /** `stopped` is stoppedNothing. */
    backInTheBox: (stopped: string) => `${stopped} Your message is back in the box.`,
  },

  /** Counts attached from a file or a picture: the button, the note under the box, and why nothing was added. The lines added to the message stay English. */
  attach: {
    label: "Attach counts: a CSV or text file, or a picture of a table",
    reading: "Reading what was attached",
    readingPicture: "Reading the picture. This can take half a minute.",
    addedFromFile: (rows: number, name: string) =>
      `Added ${commaInt(rows)} ${plural("en", rows, { one: "row", other: "rows" })} from ${name}. Say what they are (cases or deaths, where, by day or by week) and send.`,
    readFromPicture: (rows: number, name: string) =>
      `Read ${commaInt(rows)} ${plural("en", rows, { one: "row", other: "rows" })} from ${name}. A reading can be wrong: check every number against the picture before you send.`,
    readFromUnnamedPicture: (rows: number) =>
      `Read ${commaInt(rows)} ${plural("en", rows, { one: "row", other: "rows" })} from the picture. A reading can be wrong: check every number against the picture before you send.`,
    unsupported: "EpiChat reads counts from a CSV or text file, or from a picture of a table (PNG or JPEG). Save a spreadsheet as CSV first.",
    pictureFailed: "The picture could not be read just now. Try again in a moment, or type or paste the counts.",
    pictureTooNarrow: "The picture is too long and narrow to read at once. Cut it into parts of about 50 rows and attach them one at a time.",
    signedOut: "Your sign-in has ended. Reload the page and sign in again.",
    pictureUnopened: "The picture could not be opened. Try a PNG or JPEG file.",
    fileUnopened: (name: string) => `${name} could not be opened. Choose the file again.`,
    pictureTooLarge: (name: string) => `${name} is too large. Use a picture under 12 MB.`,
    fileUnreadable: (name: string) => `${name} could not be read. Try again, or type or paste the counts.`,
    unnamedFileUnreadable: "The file could not be read. Try again, or type or paste the counts.",
    raggedLine: (line: number, name: string) =>
      `Line ${line} of ${name} does not line up with the other rows, so its numbers cannot be placed. Use a CSV file with the same columns in every row (a number such as 1,234 needs quotes, or no comma).`,
    tooManyColumns: (name: string, max: number) =>
      `${name} has more than ${commaInt(max)} ${plural("en", max, { one: "column", other: "columns" })}. Keep the date and the counts, and attach it again.`,
    tooLargeForTable: (name: string, max: number) => `${name} is too large to be a table of counts. A fit takes at most ${commaInt(max)} ${plural("en", max, { one: "count", other: "counts" })}.`,
    notATable: (name: string) => `${name} could not be read as a table. Use a CSV file with one row for each day or week.`,
    noNumbers: (name: string) => `No column of numbers was found in ${name}.`,
    tooManyRows: (name: string, rows: number, max: number) =>
      `${name} has ${rows} ${plural("en", rows, { one: "row", other: "rows" })}. A fit takes at most ${commaInt(max)} ${plural("en", max, { one: "count", other: "counts" })}: shorten the table, or add the days up into weeks, and attach it again.`,
    /** The two refusals above for a picture without a name (some pasted ones), worded as English always has. */
    unnamedPictureNoNumbers: "No column of numbers was found in picture.",
    unnamedPictureTooManyRows: (rows: number, max: number) =>
      `picture has ${rows} ${plural("en", rows, { one: "row", other: "rows" })}. A fit takes at most ${commaInt(max)} ${plural("en", max, { one: "count", other: "counts" })}: shorten the table, or add the days up into weeks, and attach it again.`,
    countsTooLong: (length: number, max: number) =>
      `These counts make the message ${length} ${plural("en", length, { one: "character", other: "characters" })} long, and a message holds ${max}. Shorten the table or what is typed, and attach it again.`,
  },

  /** Not shown: the handles between the columns, read by a screen reader. */
  shell: {
    resizeConversations: "Resize the conversations column",
    resizeDashboard: "Resize the dashboard column",
  },
};
