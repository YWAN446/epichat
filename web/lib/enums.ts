export const MODEL_IDS = ["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"] as const;
export type ModelId = (typeof MODEL_IDS)[number];

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export const THINKING_DISPLAYS = ["summarized", "omitted"] as const;
export type ThinkingDisplay = (typeof THINKING_DISPLAYS)[number];

export const PARTICIPANT_TYPES = [
  "graduate_student",
  "faculty_or_researcher",
  "public_health_practitioner",
  "other",
] as const;
export type ParticipantType = (typeof PARTICIPANT_TYPES)[number];
/** Whether a person takes part in the usability study. The study is optional: both are answers. */
export const STUDY_CHOICES = ["joined", "declined"] as const;
export type StudyChoice = (typeof STUDY_CHOICES)[number];

export const PARTICIPANT_LABEL: Record<ParticipantType, string> = {
  graduate_student: "Graduate student",
  faculty_or_researcher: "Faculty or researcher",
  public_health_practitioner: "Public health practitioner",
  other: "Other",
};

/** The profile questionnaire (profile spec, section 4). */
export const ROLES = ["student", "modeler", "epidemiologist", "clinician", "public_health_practitioner", "policy_maker", "communicator", "general_public", "other"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  student: "Student",
  modeler: "Modeler",
  epidemiologist: "Epidemiologist",
  clinician: "Clinician",
  public_health_practitioner: "Public health practitioner",
  policy_maker: "Policy maker",
  communicator: "Journalist or communicator",
  general_public: "General public",
  other: "Other",
};
export const EXPERIENCES = ["none", "some", "a_lot"] as const;
export type Experience = (typeof EXPERIENCES)[number];
export const EXPERIENCE_LABELS: Record<Experience, string> = { none: "None", some: "Some", a_lot: "A lot" };
export const GOALS = ["learning", "exploring", "deciding", "communicating"] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_LABELS: Record<Goal, string> = { learning: "Learning", exploring: "Exploring scenarios", deciding: "Making decisions", communicating: "Communicating to others" };
export const RESULTS_PREFS = ["summary", "tables", "charts", "all"] as const;
export type ResultsPref = (typeof RESULTS_PREFS)[number];
export const RESULTS_PREF_LABELS: Record<ResultsPref, string> = { summary: "Plain-language summary", tables: "Tables and numbers", charts: "Charts", all: "All of them" };
/** What the assistant may remember (profile spec, section 5). */
export const MEMORY_KINDS = ["role", "situation", "preference", "decision", "solution", "other"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];
export const MEMORY_KIND_LABELS: Record<MemoryKind, string> = {
  role: "Role",
  situation: "Situation",
  preference: "Preference",
  decision: "Decision they can make",
  solution: "Solution they already use",
  other: "Other",
};

/** The simulation workflow, in order (spec 10.1). */
export const STAGES = ["understand", "configure", "ground", "run", "interpret", "report"] as const;
export type Stage = (typeof STAGES)[number];

/** Step events the server writes (spec section 7). */
export const SERVER_EVENT_KINDS = [
  "conversation_started",
  "turn",
  "stage_reached",
  "tool_called",
  "tool_failed",
  "run_completed",
  "run_failed",
  "refusal",
  "new_scenario",
  // Joining the usability study, and saying no to it when first asked.
  "consent_given",
  "consent_declined",
  // Leaving the study after having joined, and agreeing to the terms of use.
  "study_left",
  "terms_agreed",
  "web_search",
  "web_fetch",
  "share_created",
  "share_updated",
  "share_revoked",
  "share_opened",
  "profile_completed",
  "profile_updated",
  "memory_added",
  "memory_updated",
  "memory_removed",
  "memory_toggled",
  "diagnostic_shown",
  "option_chosen",
] as const;

/** Step events the browser reports through /api/event. */
export const CLIENT_EVENT_KINDS = [
  "session_start",
  "session_end",
  "conversation_opened",
  "conversation_resumed",
  "suggestion_used",
  "card_expanded",
  "chart_view_changed",
  "series_downloaded",
  "export",
  "feedback_given",
  "scenario_panel_opened",
  "tutorial_started",
  "tutorial_step",
  "tutorial_finished",
  "tutorial_ended",
  "tutorial_offer_declined",
] as const;

/** The first-use tutorial's countable events (tutorial spec, "Researcher counts"). */
export const TUTORIAL_EVENT_KINDS = ["tutorial_started", "tutorial_step", "tutorial_finished", "tutorial_ended", "tutorial_offer_declined"] as const;
/** How a participant came to the tutorial. */
export const TUTORIAL_ENTRIES = ["first_visit", "offer", "menu"] as const;
export type TutorialEntry = (typeof TUTORIAL_ENTRIES)[number];
/** A step was done by the participant, or skipped. */
export const TUTORIAL_HOWS = ["done", "skipped"] as const;
export type TutorialHow = (typeof TUTORIAL_HOWS)[number];
export const TUTORIAL_LAST_STEP = 10;

export const STEP_EVENT_KINDS = [...SERVER_EVENT_KINDS, ...CLIENT_EVENT_KINDS] as const;
export type StepEventKind = (typeof STEP_EVENT_KINDS)[number];

export const CARD_KINDS = ["disease", "config", "data", "run", "tool_error", "activity", "recap", "references", "report", "memory", "parameters"] as const;
/** The details panel's sections, for scenario_panel_opened. */
export const PANEL_SECTIONS = ["scenario", "data", "parameters", "runs", "report", "activity", "profile"] as const;
export type PanelSection = (typeof PANEL_SECTIONS)[number];
/** Where a pressed chip came from. */
/** Where a pressed reply came from; option is a Try next button under a run, reference a "Use this value" button (follow-up spec 7.4, 9.2). */
export const SUGGESTION_SOURCES = ["model", "draft", "intro", "option", "reference"] as const;
/** The Dashboard chart's views, in button order; a run opens on the first. */
export const CHART_VIEWS = ["infected", "compartments", "incidence", "cumulative", "deaths", "hospital", "rt", "age", "replicates"] as const;
/** The longest institution or organization of a profile (the column's check in migration 0011). */
export const AFFILIATION_MAX = 120;
export const EXPORT_FORMATS = ["md", "html", "docx", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const RATINGS = ["up", "down"] as const;
