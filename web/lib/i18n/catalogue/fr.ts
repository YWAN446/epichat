// Register: "vous". A non-breaking space ( ) goes before : ; ? ! and inside « », and between a number and its unit.
import { plural } from "../plural";
import { commaInt } from "../../sim/pyformat";
import type { Catalogue } from "./en";
import { activity } from "./fr/activity";
import { charts } from "./fr/charts";
import { results } from "./fr/results";
import { report } from "./fr/report";
import { profile } from "./fr/profile";
import { firstSteps } from "./fr/firstSteps";
import { tutorial } from "./fr/tutorial";
import { chat } from "./fr/chat";
import { suggestions } from "./fr/suggestions";
import { data } from "./fr/data";
import { common } from "./fr/common";
import { dashboard } from "./fr/dashboard";
import { interventions } from "./fr/interventions";
import { parameters } from "./fr/parameters";
import { quantities } from "./fr/quantities";
import { share } from "./fr/share";
import { sidebar } from "./fr/sidebar";
import { names } from "./fr/names";
import { notes } from "./fr/notes";
import { problems } from "./fr/problems";

export const fr: Catalogue = {
  locale: "fr",
  common,
  languageMenu: {
    label: "Langue",
    unsavedProfile: "Changer de langue recharge la page. Les modifications non enregistrées de votre profil seront perdues. Voulez-vous quand même changer de langue ?",
  },
  header: {
    conversations: "Conversations",
    chat: "Conversation",
    share: "Partager",
    dashboard: "Tableau de bord",
    dashboardShort: "Tableau",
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
    tagline: "Posez une question d'épidémiologie en langage courant et obtenez une simulation Starsim validée, fondée sur des données réelles. Un prototype de recherche d'Emory University.",
    googleDidNotFinish: "La connexion avec Google n'a pas abouti. Réessayez ou utilisez votre adresse e-mail.",
    aboutHeading: "À propos d'EpiChat et de son étude",
    openToAnyone: "EpiChat est gratuit pour toute personne âgée de 18 ans ou plus.",
    openToInstitutions: "EpiChat est gratuit pour les personnes âgées de 18 ans ou plus disposant d'une adresse e-mail d'un établissement participant.",
    about: (who: string, privacy: string, terms: string) =>
      `${who} Vos conversations et les données sur votre utilisation de l'application sont conservées et servent à améliorer EpiChat, comme l'indique la ${privacy}. EpiChat fait aussi l'objet d'une étude d'utilisabilité. Y participer est facultatif : après votre première connexion, vous acceptez les ${terms} et choisissez de rejoindre l'étude ou non.`,
    privacyNotice: "politique de confidentialité",
    termsOfUse: "conditions d'utilisation",
    questions: (address: string) => `Questions : ${address}`,

    unconfirmedAccount: "L'adresse e-mail de ce compte n'est pas encore confirmée, votre session a donc été fermée. Connectez-vous avec un code envoyé à cette adresse pour la confirmer.",
    ineligibleAccount: "Ce compte ne peut pas utiliser EpiChat, votre session a donc été fermée. EpiChat est réservé aux adresses des établissements participants.",
    ifMistakenWriteTo: (reason: string, address: string) => `${reason} Si vous pensez qu'il s'agit d'une erreur, écrivez à ${address}.`,
    ifMistakenWriteToTeam: (reason: string) => `${reason} Si vous pensez qu'il s'agit d'une erreur, écrivez à l'équipe EpiChat.`,

    signInHeading: "Connexion",
    signUpHeading: "Créez votre compte",
    resetHeading: "Définissez ou réinitialisez votre mot de passe",
    codeHeading: "Saisissez votre code de connexion",
    confirmHeading: "Confirmez votre adresse e-mail",
    continueWithGoogle: "Continuer avec Google",
    or: "ou",
    emailLabel: "Adresse e-mail",
    passwordsDiffer: "Les deux mots de passe ne sont pas identiques.",
    codeAccepted: "Le code a été accepté et votre session est ouverte. Choisissez le mot de passe.",
    codeSentTo: (email: string) => `Nous avons envoyé un code à huit chiffres à ${email}.`,
    codeSentIfAccount: (email: string) => `S'il existe un compte pour ${email}, nous avons envoyé un code à huit chiffres à cette adresse.`,
    codeArrives: (sent: string) => `${sent} Il peut mettre une minute à arriver. Regardez aussi dans le dossier des spams.`,
    signInCodeLabel: "Code de connexion",
    emailCodeLabel: "Code reçu par e-mail",
    codePlaceholder: "8 chiffres",
    checking: "Vérification…",
    signInButton: "Se connecter",
    confirmAndSignIn: "Confirmer et se connecter",
    savePasswordAndSignIn: "Enregistrer le mot de passe et se connecter",
    continueWithoutPassword: "Continuer sans nouveau mot de passe",
    resendCode: "Envoyer un nouveau code",
    resendCodeIn: (seconds: number) => `Envoyer un nouveau code (dans ${commaInt(seconds)} s)`,
    differentAddress: "Utiliser une autre adresse",
    creating: "Création…",
    createAccount: "Créer le compte",
    haveAccount: "Vous avez déjà un compte ? Connectez-vous",
    resetExplained: "Nous vous envoyons un code par e-mail, avec lequel vous choisissez un nouveau mot de passe. C'est aussi ainsi que vous définissez un premier mot de passe si vous n'avez utilisé jusqu'ici que des codes reçus par e-mail pour vous connecter.",
    sending: "Envoi…",
    emailMeCode: "M'envoyer un code",
    backToSignIn: "Retour à la connexion",
    signingIn: "Connexion…",
    emailMeSignInCode: "Recevoir plutôt un code par e-mail",
    forgotPassword: "Mot de passe oublié ?",
    newHere: "Pas encore de compte ? Créez-en un",
    show: "Afficher",
    hide: "Masquer",
    passwordFields: {
      password: { label: "Mot de passe", show: "Afficher le mot de passe", hide: "Masquer le mot de passe" },
      newPassword: { label: "Nouveau mot de passe", show: "Afficher le nouveau mot de passe", hide: "Masquer le nouveau mot de passe" },
      again: { label: "Confirmation du mot de passe", show: "Afficher la confirmation du mot de passe", hide: "Masquer la confirmation du mot de passe" },
    },
    passwordRules: {
      label: "Règles du mot de passe",
      length: (min: number) => `Au moins ${commaInt(min)} ${plural("fr", min, { one: "caractère", many: "de caractères", other: "caractères" })}`,
      letter: "Une lettre (de a à z)",
      digit: "Un chiffre",
      special: "Un caractère spécial, par exemple ! @ # -",
      met: "(respectée)",
      notMet: "(pas encore respectée)",
    },
    humanCheckAsking: "Veuillez confirmer dans le cadre ci-dessous que vous êtes une personne.",

    enterAddress: "Saisissez d'abord votre adresse e-mail.",
    fullAddress: "Saisissez une adresse e-mail complète, par exemple nom@example.org.",
    useDomain: (domain: string) => `Utilisez votre adresse @${domain}.`,
    notConfirmedNewCode: "Cette adresse n'est pas encore confirmée. Nous vous avons envoyé un nouveau code par e-mail pour la confirmer.",
    notConfirmedOldCode: "Cette adresse n'est pas encore confirmée. Saisissez le code envoyé par e-mail à la création du compte, ou demandez-en un nouveau dans une minute.",
    problems: {
      tooMany: "Trop de tentatives en peu de temps. Attendez une minute et réessayez.",
      unreachable: "Impossible de joindre le service de connexion. Vérifiez votre accès à Internet et réessayez.",
      codeExpired: "Ce code n'a pas fonctionné ou a expiré. Vérifiez-le, ou demandez-en un nouveau.",
      weakPassword: "Ce mot de passe n'a pas été accepté. Choisissez-en un plus long ou moins courant, qui respecte les règles.",
      samePassword: "C'est déjà votre mot de passe. Choisissez-en un autre.",
      alreadyAnAccount:
        "Il existe déjà un compte pour cette adresse. Connectez-vous plutôt. Si vous n'avez utilisé jusqu'ici que des codes reçus par e-mail, « Mot de passe oublié ? » vous permet de définir un mot de passe.",
      signupClosed: "Les inscriptions sont fermées pour le moment.",
      addressRefused: "Cette adresse e-mail n'a pas été acceptée. Vérifiez qu'elle ne contient pas de faute de frappe.",
      cannotEmailAddress: "Nous ne pouvons pas envoyer d'e-mail à cette adresse pour le moment.",
      accountOff: "Ce compte a été désactivé. Écrivez à l'équipe si vous pensez qu'il s'agit d'une erreur.",
      googleNotSetUp: "La connexion avec Google n'est pas encore configurée. Utilisez votre adresse e-mail.",
      humanCheckFailed:
        "Nous n'avons pas pu confirmer qu'une personne remplit ce formulaire. Rechargez la page et réessayez. Un bloqueur de contenu peut empêcher la vérification : autorisez-la pour cette page.",
      noPasswordYet:
        "Cette adresse e-mail et ce mot de passe ne correspondent à aucun compte. Si vous n'avez utilisé jusqu'ici que des codes reçus par e-mail, vous n'avez pas encore de mot de passe : utilisez « Recevoir plutôt un code par e-mail », ou « Mot de passe oublié ? » pour en définir un.",
      signInFailed: "La connexion n'a pas abouti. Réessayez.",
      createFailed: "Le compte n'a pas pu être créé. Réessayez.",
      cannotConfirm: "Les nouveaux comptes ne peuvent pas être confirmés pour le moment. Écrivez à l'équipe.",
      sendFailed: "Le code n'a pas pu être envoyé. Attendez une minute et réessayez.",
      saveFailed: "Le mot de passe n'a pas pu être enregistré. Réessayez.",
      googleDidNotStart: "La connexion avec Google n'a pas pu démarrer. Réessayez ou utilisez votre adresse e-mail.",
    },
  },
  legal: {
    englishOnly: "Cette partie est en anglais.",
  },
  names,
};
