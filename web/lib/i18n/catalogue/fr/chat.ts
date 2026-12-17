import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const lignes = (n: number) => plural("fr", n, { one: "ligne", many: "de lignes", other: "lignes" });
const decomptes = (n: number) => plural("fr", n, { one: "décompte", many: "de décomptes", other: "décomptes" });
const caracteres = (n: number) => plural("fr", n, { one: "caractère", many: "de caractères", other: "caractères" });

export const chat: Catalogue["chat"] = {
  stages: {
    understand: "Comprendre",
    configure: "Configurer",
    ground: "Intégrer les données",
    run: "Simuler",
    interpret: "Interpréter",
    report: "Rédiger le rapport",
  },
  stageHints: {
    understand: "Décrivez la flambée que vous voulez modéliser : une maladie, un lieu et ce que vous voulez savoir.",
    configure: "Vérifiez la configuration. Si elle vous convient, intégrez-y des données réelles.",
    ground: "Les données réelles sont appliquées. Lancez la simulation quand vous le souhaitez.",
    run: "La simulation est en cours. Cela prend en général une à deux minutes.",
    interpret: "Explorez les résultats, modifiez quelque chose et relancez la simulation, ou demandez un rapport.",
    report: "Le rapport est prêt. Téléchargez-le depuis la section Rapport du Tableau de bord, ou demandez des modifications.",
  },
  stagesLabel: "Étape du déroulement",

  welcome: {
    heading: "Quel scénario de maladie infectieuse souhaitez-vous explorer aujourd'hui ?",
    tutorialOffer: "Première visite, ou besoin d'un rappel ? Suivez une visite guidée de 5 minutes.",
    takeTutorial: "Suivre le tutoriel",
    notNow: "Pas maintenant",
    tryAnExample: "Ou essayez un exemple",
    questions: (address: string) => `Des questions sur EpiChat : ${address}.`,
    profileHint: "Votre profil oriente les réponses. Modifiez-le dans l'onglet Profil du Tableau de bord.",
  },

  recap: {
    label: "Décisions prises",
    more: (n: number) => `+${commaInt(n)} ${plural("fr", n, { one: "autre", other: "autres" })}`,
  },
  suggestedReplies: "Réponses suggérées",

  composer: {
    label: "Message",
    placeholder: "Écrire à EpiChat",
    working: "En cours…",
    send: "Envoyer",
    stop: "Arrêter",
    stopping: "Arrêt…",
    stopReply: "Arrêter la réponse",
    stoppingReply: "Arrêt de la réponse en cours",
    tooLong: (max: number) => `Ce message est trop long. Il doit faire moins de ${max} ${caracteres(max)}.`,
  },

  reply: {
    interrupted: "La réponse a été interrompue. Veuillez réessayer.",
    stopFailed: "Impossible d'arrêter la réponse. Elle ira jusqu'à son terme.",
    stopSlow: "L'arrêt de la réponse a été demandé, mais elle n'a pas répondu. Rechargez la page pour voir ce qui en a été conservé.",
    stoppedNothing: "Réponse arrêtée avant toute action.",
    backInTheBox: (stopped: string) => `${stopped} Votre message est de nouveau dans la zone de saisie.`,
  },

  attach: {
    label: "Joindre des décomptes : un fichier CSV ou texte, ou l'image d'un tableau",
    reading: "Lecture de la pièce jointe",
    readingPicture: "Lecture de l'image. Cela peut prendre une demi-minute.",
    addedFromFile: (rows: number, name: string) =>
      `${commaInt(rows)} ${plural("fr", rows, { one: "ligne ajoutée", many: "de lignes ajoutées", other: "lignes ajoutées" })} depuis ${name}. Indiquez de quoi il s'agit (cas ou décès, où, par jour ou par semaine), puis envoyez.`,
    readFromPicture: (rows: number, name: string) =>
      `${commaInt(rows)} ${plural("fr", rows, { one: "ligne lue", many: "de lignes lues", other: "lignes lues" })} dans ${name}. La lecture peut comporter des erreurs : vérifiez chaque nombre par rapport à l'image avant d'envoyer.`,
    readFromUnnamedPicture: (rows: number) =>
      `${commaInt(rows)} ${plural("fr", rows, { one: "ligne lue", many: "de lignes lues", other: "lignes lues" })} dans l'image. La lecture peut comporter des erreurs : vérifiez chaque nombre par rapport à l'image avant d'envoyer.`,
    unsupported: "EpiChat lit des décomptes depuis un fichier CSV ou texte, ou depuis l'image d'un tableau (PNG ou JPEG). Enregistrez d'abord la feuille de calcul au format CSV.",
    pictureFailed: "L'image n'a pas pu être lue pour le moment. Réessayez dans un instant, ou tapez ou collez les décomptes.",
    pictureTooNarrow: "L'image est trop longue et étroite pour être lue d'un coup. Découpez-la en parties d'environ 50 lignes et joignez-les une par une.",
    signedOut: "Votre session a expiré. Rechargez la page et reconnectez-vous.",
    pictureUnopened: "Impossible d'ouvrir l'image. Essayez un fichier PNG ou JPEG.",
    fileUnopened: (name: string) => `Impossible d'ouvrir ${name}. Choisissez de nouveau le fichier.`,
    pictureTooLarge: (name: string) => `${name} est trop volumineux. Utilisez une image de moins de 12 Mo.`,
    fileUnreadable: (name: string) => `Impossible de lire ${name}. Réessayez, ou tapez ou collez les décomptes.`,
    unnamedFileUnreadable: "Impossible de lire le fichier. Réessayez, ou tapez ou collez les décomptes.",
    raggedLine: (line: number, name: string) =>
      `La ligne ${line} de ${name} ne s'aligne pas sur les autres lignes : ses nombres ne peuvent pas être placés. Utilisez un fichier CSV avec les mêmes colonnes à chaque ligne (un nombre comme 1,234 doit être entre guillemets, ou s'écrire sans virgule).`,
    tooManyColumns: (name: string, max: number) =>
      `${name} a plus de ${commaInt(max)} ${plural("fr", max, { one: "colonne", many: "de colonnes", other: "colonnes" })}. Gardez la date et les décomptes, puis joignez le fichier de nouveau.`,
    tooLargeForTable: (name: string, max: number) => `${name} est trop volumineux pour être un tableau de décomptes. Un ajustement accepte au plus ${commaInt(max)} ${decomptes(max)}.`,
    notATable: (name: string) => `Impossible de lire ${name} comme un tableau. Utilisez un fichier CSV avec une ligne par jour ou par semaine.`,
    noNumbers: (name: string) => `Aucune colonne de nombres n'a été trouvée dans ${name}.`,
    tooManyRows: (name: string, rows: number, max: number) =>
      `${name} a ${rows} ${lignes(rows)}. Un ajustement accepte au plus ${commaInt(max)} ${decomptes(max)} : raccourcissez le tableau, ou regroupez les jours par semaine, puis joignez le fichier de nouveau.`,
    unnamedPictureNoNumbers: "Aucune colonne de nombres n'a été trouvée dans l'image.",
    unnamedPictureTooManyRows: (rows: number, max: number) =>
      `L'image a ${rows} ${lignes(rows)}. Un ajustement accepte au plus ${commaInt(max)} ${decomptes(max)} : raccourcissez le tableau, ou regroupez les jours par semaine, puis joignez l'image de nouveau.`,
    countsTooLong: (length: number, max: number) =>
      `Avec ces décomptes, le message ferait ${length} ${caracteres(length)}, et un message en contient au plus ${max}. Raccourcissez le tableau ou le texte saisi, puis joignez le fichier de nouveau.`,
  },

  shell: {
    resizeConversations: "Redimensionner la colonne des conversations",
    resizeDashboard: "Redimensionner la colonne du Tableau de bord",
  },
};
