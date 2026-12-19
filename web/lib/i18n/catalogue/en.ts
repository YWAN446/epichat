// English is the source of every text and the shape the other languages must match. Browser-safe.
// A text with a value in it is a function of that value, and returns the whole sentence: no language's sentence is
// joined from pieces. Where a sentence holds a link or a word in bold, the page calls the entry with marks and puts the
// element in the mark's place (components/i18n/placed.ts), so each language keeps its own word order.
// An entry takes its values as separate arguments: strings, numbers and lists of strings, never an object.
// An entry writes a number with commaInt or fmtValue, never as it is; a run, a day, a version and a year are bare, and
// are listed in BARE_NUMBERS (tests/helpers/i18n.ts), by entry and argument. A number written another way, such as
// "12.0%", is a string argument, already written by the caller. A counted noun takes its form from plural(), and the
// examples of a count reach each plural class (0, 1, 2 and 1,000,000 do).
// An area of the screen is a file of its own, en/<area>.ts, which each language repeats in its folder (es/<area>.ts,
// typed Catalogue["<area>"]) and its catalogue file names; examplesFor (lib/i18n/examples.ts) fills its functions.
import type { Locale } from "../locales";
import { plural } from "../plural";
import { commaInt } from "../../sim/pyformat";
import { activity } from "./en/activity";
import { charts } from "./en/charts";
import { results } from "./en/results";
import { report } from "./en/report";
import { profile } from "./en/profile";
import { firstSteps } from "./en/firstSteps";
import { tutorial } from "./en/tutorial";
import { chat } from "./en/chat";
import { suggestions } from "./en/suggestions";
import { data } from "./en/data";
import { common } from "./en/common";
import { dashboard } from "./en/dashboard";
import { interventions } from "./en/interventions";
import { parameters } from "./en/parameters";
import { quantities } from "./en/quantities";
import { share } from "./en/share";
import { sidebar } from "./en/sidebar";
import { names } from "./en/names";
import { notes } from "./en/notes";
import { problems } from "./en/problems";

export const en = {
  locale: "en" as Locale,
  common,
  languageMenu: {
    label: "Language",
    /** Asked by the browser when the chat's menu is used while the Dashboard's Profile tab holds something not yet saved. */
    unsavedProfile: "Changing the language reloads the page. Unsaved changes in your profile will be lost. Change it anyway?",
  },
  header: {
    conversations: "Conversations",
    /** The name of the top bar's group of buttons, for a screen reader. */
    chat: "Chat",
    share: "Share",
    dashboard: "Dashboard",
    /** On the Dashboard button below 640 px, where the bar is narrow; the button keeps `dashboard` as its name. */
    dashboardShort: "Dashboard",
  },
  chat,
  suggestions,
  sidebar,
  share,
  dashboard,
  activity,
  quantities,
  interventions,
  parameters,
  data,
  charts,
  results,
  report,
  notes,
  problems,
  profile,
  firstSteps,
  tutorial,
  signIn: {
    tagline: "Ask an epidemiological question in plain language and get a validated Starsim simulation, grounded in real data. A research prototype from Emory University.",
    googleDidNotFinish: "Google sign-in did not finish. Try again, or use your email address.",
    aboutHeading: "About EpiChat and its study",
    openToAnyone: "EpiChat is free to use for anyone aged 18 or older.",
    openToInstitutions: "EpiChat is free to use for people aged 18 or older with an email address at a participating institution.",
    // Translators: the article before ${privacy} and before ${terms} must agree in gender and number with the nouns in privacyNotice and termsOfUse.
    /** `who` is openToAnyone or openToInstitutions; `privacy` and `terms` are the two links, worded privacyNotice and termsOfUse. */
    about: (who: string, privacy: string, terms: string) =>
      `${who} Your conversations and records of how you use the app are kept and used to improve EpiChat, as the ${privacy} says. EpiChat is also the subject of a usability study. Taking part in it is optional: after you sign in for the first time you agree to the ${terms} and choose whether to join the study.`,
    // Translators: about puts an article before each of these two links; it must agree with the noun here in gender and number.
    privacyNotice: "privacy notice",
    termsOfUse: "terms of use",
    questions: (address: string) => `Questions: ${address}`,

    // The notice for an account that may not use EpiChat: `reason` is one of the two sentences, and the team is named by
    // its address when there is one (two entries, since a language may word "write to" differently for each).
    unconfirmedAccount: "This account's email address is not confirmed yet, so you were signed out. Sign in with a code sent to that address to confirm it.",
    ineligibleAccount: "This account cannot use EpiChat, so you were signed out. EpiChat is open to addresses at the participating institutions only.",
    ifMistakenWriteTo: (reason: string, address: string) => `${reason} If you think this is a mistake, write to ${address}.`,
    ifMistakenWriteToTeam: (reason: string) => `${reason} If you think this is a mistake, write to the EpiChat team.`,

    // The forms
    signInHeading: "Sign in",
    signUpHeading: "Create your account",
    resetHeading: "Set or reset your password",
    codeHeading: "Enter your sign-in code",
    confirmHeading: "Confirm your email address",
    continueWithGoogle: "Continue with Google",
    /** Between Google and the email ways in. */
    or: "or",
    emailLabel: "Email address",
    passwordsDiffer: "The two passwords are not the same.",
    codeAccepted: "The code was accepted and you are signed in. Choose the password.",
    codeSentTo: (email: string) => `We sent an eight-digit code to ${email}.`,
    codeSentIfAccount: (email: string) => `If there is an account for ${email}, we sent it an eight-digit code.`,
    /** `sent` is codeSentTo or codeSentIfAccount. */
    codeArrives: (sent: string) => `${sent} It can take a minute to arrive. Look in the spam folder too.`,
    signInCodeLabel: "Sign-in code",
    emailCodeLabel: "Code from the email",
    codePlaceholder: "8 digits",
    checking: "Checking…",
    signInButton: "Sign in",
    confirmAndSignIn: "Confirm and sign in",
    savePasswordAndSignIn: "Save the password and sign in",
    continueWithoutPassword: "Continue without a new password",
    resendCode: "Send a new code",
    resendCodeIn: (seconds: number) => `Send a new code (in ${commaInt(seconds)} s)`,
    differentAddress: "Use a different address",
    creating: "Creating…",
    createAccount: "Create account",
    haveAccount: "Have an account? Sign in",
    resetExplained: "We email you a code, and with it you choose a new password. This is also how to set a first password if you have only signed in with emailed codes.",
    sending: "Sending…",
    emailMeCode: "Email me a code",
    backToSignIn: "Back to sign in",
    signingIn: "Signing in…",
    /** Quoted in problems.noPasswordYet: the two must match. */
    emailMeSignInCode: "Email me a sign-in code instead",
    /** Quoted in problems.noPasswordYet and problems.alreadyAnAccount: they must match. */
    forgotPassword: "Forgot password?",
    newHere: "New here? Create an account",
    show: "Show",
    hide: "Hide",
    /** Each password field's label, and what its Show and Hide button does, for a screen reader. */
    passwordFields: {
      password: { label: "Password", show: "Show password", hide: "Hide password" },
      newPassword: { label: "New password", show: "Show new password", hide: "Hide new password" },
      again: { label: "The same password again", show: "Show the same password again", hide: "Hide the same password again" },
    },
    passwordRules: {
      label: "Password rules",
      length: (min: number) => `At least ${commaInt(min)} ${plural("en", min, { one: "character", other: "characters" })}`,
      letter: "A letter (a to z)",
      digit: "A number",
      special: "A special character, such as ! @ # -",
      met: "(met)",
      notMet: "(not met yet)",
    },
    humanCheckAsking: "Please confirm in the box below that you are a person.",

    // What the form says about the address before it sends anything
    enterAddress: "Enter your email address first.",
    fullAddress: "Enter a full email address, like name@example.org.",
    useDomain: (domain: string) => `Use your @${domain} address.`,
    // The notes that come with a code sent to an address that was never confirmed
    notConfirmedNewCode: "This address is not confirmed yet. We emailed a new code to confirm it.",
    notConfirmedOldCode: "This address is not confirmed yet. Enter the code we emailed when you created the account, or ask for a new one in a minute.",
    /** What a refused step is called, by EpiChat's name for it (lib/signIn/flows.ts messageFor), never Supabase's English. */
    problems: {
      tooMany: "Too many tries just now. Wait a minute and try again.",
      unreachable: "We could not reach the sign-in service. Check your connection and try again.",
      codeExpired: "That code did not work or has expired. Check it, or ask for a new one.",
      weakPassword: "That password was not accepted. Choose a longer or less common one that meets the rules.",
      samePassword: "That is the password you already have. Choose a different one.",
      alreadyAnAccount: "There is already an account for this address. Sign in instead. If you have only signed in with emailed codes, “Forgot password?” sets a password.",
      signupClosed: "New accounts are closed at the moment.",
      addressRefused: "That email address was not accepted. Check it for typing mistakes.",
      cannotEmailAddress: "We cannot send email to that address at the moment.",
      accountOff: "This account has been turned off. Write to the team if you think this is a mistake.",
      googleNotSetUp: "Google sign-in is not set up yet. Use your email address.",
      humanCheckFailed: "We could not confirm that a person is at this form. Reload the page and try again. A content blocker can stop the check: allow it for this page.",
      noPasswordYet:
        "That email and password do not match an account. If you have only signed in with emailed codes, you have no password yet: use “Email me a sign-in code instead”, or “Forgot password?” to set one.",
      signInFailed: "We could not sign you in. Try again.",
      createFailed: "We could not create the account. Try again.",
      cannotConfirm: "New accounts cannot be confirmed at the moment. Write to the team.",
      sendFailed: "We could not send the code. Wait a minute and try again.",
      saveFailed: "We could not save the password. Try again.",
      googleDidNotStart: "Google sign-in did not start. Try again, or use your email address.",
    },
  },
  legal: {
    /** Above a part that stays in English (the consent and the terms), from stage 2 on. */
    englishOnly: "This part is in English.",
  },
  names,
};

export type Catalogue = typeof en;
