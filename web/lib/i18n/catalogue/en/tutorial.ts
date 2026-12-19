import { commaInt } from "../../../sim/pyformat";

// The first-use tutorial (/tutorial): the cards that walk a person through a recorded practice conversation on the real
// chat screen, their buttons, and the words the practice screen holds itself. A card that names a part of the screen takes
// that part's label as a value, from the catalogue's own entry for it (lib/tutorial/steps.ts cardText), so it names a
// button by the very words the button shows.
export const tutorial = {
  /** What each card says, in the order the steps show them (lib/tutorial/steps.ts); a folded card is the same card while its column is folded behind its button. */
  cards: {
    start: "A 5-minute practice run. You'll set up a small outbreak, run it, and find the results. Nothing here is sent or saved.",
    list: "Your conversations are listed here. Each one keeps its own scenario, runs and report.",
    listFolded: "Behind this button: your conversations are listed here. Each one keeps its own scenario, runs and report.",
    conversation: "This is where you talk to the assistant: ask in plain words, or press a suggested reply.",
    /** `dashboard` is the Dashboard's name (header.dashboard), `profile` its Profile tab's (dashboard.tabs.profile). */
    dashboard: (dashboard: string, profile: string) => `The ${dashboard} keeps the record of this conversation: the scenario, its data, every run and the report. ${profile} holds your own settings.`,
    dashboardFolded: (dashboard: string, profile: string) =>
      `Behind this button: the ${dashboard} keeps the record of this conversation: the scenario, its data, every run and the report. ${profile} holds your own settings.`,
    example: "Start by asking. Examples like this one are a quick way in; later you can type anything.",
    proposal: "The assistant proposes a setup and asks before going on. Suggested replies are below the answer.",
    /** `scenario` is the Scenario section's title (dashboard.sections.scenario). */
    openScenario: (dashboard: string, scenario: string) => `The conversation is where you ask; the ${dashboard} keeps the record. Open ${scenario} to see the setup the assistant just proposed.`,
    scenario: "The setup so far: disease, place, and what will be simulated.",
    dataReply: "The assistant asks before it looks anything up. Press this reply to fetch real data for Kenya.",
    dataFetched: "The assistant fetched the data and says what it found.",
    openData: (data: string) => `Every number has a source. Open ${data} to see where the population, birth rate and vaccine coverage came from.`,
    data: "Each figure with its source and year.",
    runReply: "Suggested replies save typing. Press this one to run the simulation.",
    runDone: "The run is done. The answer gives the headline numbers.",
    openRuns: (dashboard: string, runs: string) => `The run is in the ${dashboard} too. Open ${runs}.`,
    runs: "Each run's key numbers, and a chart of the outbreak.",
    /** `incidence` is the label of the chart's button (charts.views.incidence). */
    incidence: (incidence: string) => `The same run, seen another way. Switch the chart to ${incidence}.`,
    chart: "New cases per day. The other buttons show the same run in other ways.",
    option: "Try a what-if. This adds a vaccination campaign and runs again.",
    bothRuns: "Both runs are here now, one above the other, so you can compare them.",
    openParameters: (parameters: string) => `Open ${parameters} to see the exact values the runs used.`,
    parameters: "The exact values the runs used are here, with where each came from.",
    reportReply: "Ask for a report when you're done.",
    reportWritten: "The assistant wrote the report.",
    openReport: (dashboard: string, report: string) => `Your report and its downloads live in the ${dashboard}. Open ${report}.`,
    /** `next` is the card's Next button (buttons.next). */
    downloads: (next: string) => `Open the practice report as HTML or Markdown if you like, then press ${next}.`,
    openProfile: (profile: string) => `Your profile shapes how the assistant answers. Open ${profile}.`,
    profile: "Your answers from sign-up. Change them here and the assistant adapts.",
    finish: (dashboard: string) => `That's the tour. The ${dashboard} will fill in as you go.`,
    /** On a narrow screen, in place of a card whose target is in the Dashboard while it is folded away. */
    openDashboard: (dashboard: string) => `Press ${dashboard} to open it.`,
    /** For a reply to a question the assistant asks before the run; the English practice conversation has none. */
    question: "The assistant asks before it assumes. Press this reply to answer.",
  },
  /** The coloured band at the top of a card, in capitals by its style. */
  band: {
    practice: "Practice run",
    /** `step` is the card's step, 1 to 9; `last` is the last step's number, 10. */
    step: (step: number, last: number) => `Step ${step} of ${commaInt(last)}`,
    finished: "Finished",
  },
  buttons: {
    start: "Start",
    next: "Next",
    skipStep: "Skip step",
    end: "End tutorial",
    skipTutorial: "Skip the tutorial",
    ownConversation: "Start my own conversation",
  },
  /** On the card while a recorded answer appears. */
  answering: "The assistant is answering…",
  /** Not shown: the card's name, read by a screen reader. */
  name: "Tutorial",
  /** The left column, in place of the person's conversations. */
  list: {
    title: "Practice run",
    note: "A recorded example. Your own conversations will be listed here.",
  },
  placeholder: "Typing is off in the practice run.",
  noReportYet: "Ask the assistant for a report and it appears here, with downloads.",
  /** Under the practice report's downloads. */
  practiceReport: "Word and PDF are available in your own conversations.",
  /** What the practice report's address answers for a format it does not have. */
  reportNotFound: "The practice report is available as HTML or Markdown.",
  /** The practice run's Profile tab: its line, the labels the questionnaire has no entry of the same English for, and an empty answer. */
  profile: {
    note: "You can edit your profile in your own conversations.",
    experience: "Modelling experience",
    goals: "Goals",
    notSet: "Not set",
  },
  /** Above the tutorial, on a page in a language its practice conversation is not recorded in. */
  conversationInEnglish: "The practice conversation is in English for now.",
};
