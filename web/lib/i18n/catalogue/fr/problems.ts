import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const messages = (n: number) => plural("fr", n, { one: "message", many: "de messages", other: "messages" });

export const problems: Catalogue["problems"] = {
  notices: {
    stopped: "Cette réponse a été arrêtée avant la fin. Ce qu'elle avait fait jusqu'ici est conservé.",
    time_limit: "Cette réponse a manqué de temps et a été interrompue : une réponse peut durer cinq minutes au plus. Ce qu'elle avait fait jusqu'ici est conservé. Demandez-moi de continuer.",
  },
  cutOff: "Cette réponse a atteint la limite de longueur et a été interrompue. Demandez-moi de continuer.",
  webError: (code: string) => `ERREUR WEB : ${code}`,
  discards: {
    refusal: "Je ne peux pas vous aider avec cette demande. Revenons aux simulations d'épidémies : que souhaitez-vous modéliser ?",
    paused: "Cette recherche a pris plus de temps que je ne peux en consacrer en une seule réponse. Reposez-moi la question et je la reprendrai.",
    tool_limit: "Cela demandait plus d'étapes qu'un seul message ne le permet. Essayez une question plus précise.",
    max_tokens: "Cette réponse a dépassé la limite de longueur avant d'être terminée. Essayez d'en demander moins à la fois.",
    empty: "Aucune réponse n'est arrivée. Veuillez réessayer.",
  },
  timeLimitNothing: "Cela a pris plus de temps que ne peut en prendre une réponse (cinq minutes), et rien n'a pu en être conservé. Essayez une étape plus petite, comme une simulation plus courte ou plus petite.",
  chat: {
    unreadable: "La requête n'a pas pu être lue. Veuillez recharger la page.",
    empty: "Tapez d'abord un message.",
    unavailable: "Une erreur s'est produite pendant le traitement (une erreur technique, pas un problème lié à votre demande). Veuillez réessayer : la conversation est intacte.",
    conversationInvalid: "Cette conversation ne peut plus être poursuivie. Veuillez en commencer une nouvelle.",
    conversationNotFound: "Cette conversation n'est plus disponible. Veuillez en commencer une nouvelle.",
  },
  limits: {
    daily: (count: number) => `Vous avez atteint la limite quotidienne de ${commaInt(count)} ${messages(count)}. Elle est remise à zéro à minuit, heure de l'Est des États-Unis.`,
    monthlyBudget: "EpiChat a utilisé son budget pour ce mois-ci. Le service sera de nouveau disponible le 1er du mois prochain.",
  },
  refusals: {
    sign_in: "Veuillez vous connecter.",
    forbidden: "Ce compte ne peut pas utiliser EpiChat.",
    consent: "Veuillez terminer les premières étapes avant de continuer.",
    profile: "Veuillez nous parler de vous avant de continuer.",
  },
  picture: {
    unreadable: "L'image n'a pas pu être lue. Essayez un fichier PNG ou JPEG de moins de 3 Mo.",
    noTable: "Aucun tableau de décomptes n'a été trouvé dans l'image. EpiChat lit un tableau de nombres, pas un graphique : tapez ou collez plutôt les décomptes.",
    notRead: "L'image n'a pas pu être lue sous forme de tableau. Essayez une image plus nette du tableau seul, ou tapez ou collez les décomptes.",
    unavailable: "L'image n'a pas pu être lue pour le moment. Réessayez dans un instant, ou tapez ou collez les décomptes.",
  },
  routes: {
    failed: "Une erreur s'est produite. Veuillez réessayer.",
    tryAgain: "Veuillez réessayer.",
    noSuchDisease: "Maladie introuvable.",
    memoryFull: (cap: number) => `Votre liste d'éléments mémorisés est pleine (${commaInt(cap)}). Retirez-en un pour en ajouter un autre.`,
    memoryGone: "Cet élément mémorisé n'existe plus.",
    badFormat: "format doit valoir md, html, docx ou pdf.",
    reportGone: "Ce rapport n'est plus disponible.",
    exportsUnavailable: "Les exports Word et PDF sont temporairement indisponibles. Markdown et HTML fonctionnent toujours.",
    runGone: "Cette simulation n'est plus disponible.",
    scriptUnsupported: "Cette simulation a été enregistrée sous une forme à partir de laquelle son code Starsim ne peut plus être écrit. Simulez à nouveau le scénario pour télécharger son code.",
    scriptUnavailable: "Le code Starsim de cette simulation est temporairement indisponible. Veuillez réessayer.",
    conversationRequired: "conversationId est obligatoire.",
    conversationGone: "Cette conversation n'est plus disponible.",
    nothingToShare: "Rien à partager pour l'instant.",
    noSuchReply: "Cette réponse n'existe pas.",
    notStopped: "La réponse n'a pas pu être arrêtée.",
  },
  technicalDetail: "Détail technique",
};
