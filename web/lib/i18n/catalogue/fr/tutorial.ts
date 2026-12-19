import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

// "Exercice" is the practice run (the glossary's term), never "simulation", which is a run of the model. A part of the
// screen is named by its label, passed in: a section after "la section", the Profile tab after "l'onglet", a button
// between « and ».
export const tutorial: Catalogue["tutorial"] = {
  cards: {
    start: "Un exercice de 5 minutes. Vous allez mettre en place une petite flambée, la simuler et trouver les résultats. Rien n'est envoyé ni enregistré ici.",
    list: "Vos conversations apparaissent ici. Chacune garde son propre scénario, ses simulations et son rapport.",
    listFolded: "Derrière ce bouton se trouvent vos conversations. Chacune garde son propre scénario, ses simulations et son rapport.",
    conversation: "C'est ici que vous échangez avec l'assistant : posez vos questions en langage courant, ou appuyez sur une réponse suggérée.",
    dashboard: (dashboard: string, profile: string) =>
      `Le ${dashboard} garde la trace de cette conversation : le scénario, ses données, chaque simulation et le rapport. L'onglet ${profile} contient vos propres réglages.`,
    dashboardFolded: (dashboard: string, profile: string) =>
      `Derrière ce bouton se trouve le ${dashboard}, qui garde la trace de cette conversation : le scénario, ses données, chaque simulation et le rapport. L'onglet ${profile} contient vos propres réglages.`,
    example: "Commencez par poser une question. Les exemples comme celui-ci permettent de démarrer vite ; ensuite, vous pourrez écrire ce que vous voulez.",
    proposal: "L'assistant propose une configuration et vous demande votre accord avant de continuer. Des réponses suggérées s'affichent sous sa réponse.",
    openScenario: (dashboard: string, scenario: string) =>
      `Dans la conversation, vous posez vos questions ; le ${dashboard} en garde la trace. Ouvrez la section ${scenario} pour voir la configuration que l'assistant vient de proposer.`,
    scenario: "La configuration jusqu'ici : la maladie, le lieu et ce qui sera simulé.",
    dataReply: "L'assistant vous demande avant de chercher quoi que ce soit. Appuyez sur cette réponse pour récupérer les données réelles du Kenya.",
    dataFetched: "L'assistant a récupéré les données et dit ce qu'il a trouvé.",
    openData: (data: string) => `Chaque nombre a une source. Ouvrez la section ${data} pour voir d'où viennent la population, le taux de natalité et la couverture vaccinale.`,
    data: "Chaque valeur, avec sa source et son année.",
    runReply: "Les réponses suggérées vous évitent de taper. Appuyez sur celle-ci pour lancer la simulation.",
    runDone: "La simulation est terminée. La réponse donne les chiffres principaux.",
    openRuns: (dashboard: string, runs: string) => `La simulation se trouve aussi dans le ${dashboard}. Ouvrez la section ${runs}.`,
    runs: "Les chiffres clés de chaque simulation, et un graphique de la flambée.",
    incidence: (incidence: string) => `La même simulation, vue autrement. Passez le graphique en vue « ${incidence} ».`,
    chart: "Les nouvelles infections par jour. Les autres boutons montrent la même simulation sous d'autres angles.",
    option: "Essayez une variante : elle ajoute une campagne de vaccination et relance la simulation.",
    bothRuns: "Les deux simulations sont maintenant ici, l'une au-dessus de l'autre, pour que vous puissiez les comparer.",
    openParameters: (parameters: string) => `Ouvrez la section ${parameters} pour voir les valeurs exactes utilisées par les simulations.`,
    parameters: "Les valeurs exactes utilisées par les simulations sont ici, avec l'origine de chacune.",
    reportReply: "Demandez un rapport quand vous avez terminé.",
    reportWritten: "L'assistant a rédigé le rapport.",
    openReport: (dashboard: string, report: string) => `Votre rapport et ses téléchargements se trouvent dans le ${dashboard}. Ouvrez la section ${report}.`,
    downloads: (next: string) => `Ouvrez le rapport de l'exercice en HTML ou en Markdown si vous le souhaitez, puis appuyez sur « ${next} ».`,
    openProfile: (profile: string) => `Votre profil oriente les réponses de l'assistant. Ouvrez l'onglet ${profile}.`,
    profile: "Les réponses que vous avez données à l'inscription. Modifiez-les ici et l'assistant s'adaptera.",
    finish: (dashboard: string) => `Voilà pour la visite guidée. Le ${dashboard} se remplira au fur et à mesure.`,
    openDashboard: (dashboard: string) => `Appuyez sur « ${dashboard} » pour l'ouvrir.`,
    question: "L'assistant vous pose la question plutôt que de supposer. Appuyez sur cette réponse pour la lui donner.",
  },
  band: {
    practice: "Exercice",
    step: (step: number, last: number) => `Étape ${step} sur ${commaInt(last)}`,
    finished: "Terminé",
  },
  buttons: {
    start: "Commencer",
    next: "Suivant",
    skipStep: "Passer l'étape",
    end: "Quitter le tutoriel",
    skipTutorial: "Passer le tutoriel",
    ownConversation: "Commencer ma propre conversation",
  },
  answering: "L'assistant répond…",
  name: "Tutoriel",
  list: {
    title: "Exercice",
    note: "Un exemple enregistré. Vos propres conversations apparaîtront ici.",
  },
  placeholder: "La saisie est désactivée pendant l'exercice.",
  noReportYet: "Demandez un rapport à l'assistant : il apparaîtra ici, avec ses téléchargements.",
  practiceReport: "Word et PDF sont disponibles dans vos propres conversations.",
  reportNotFound: "Le rapport de l'exercice est disponible en HTML ou en Markdown.",
  profile: {
    note: "Vous pouvez modifier votre profil dans vos propres conversations.",
    experience: "Expérience en modélisation",
    goals: "Objectifs",
    notSet: "Non renseigné",
  },
  conversationInEnglish: "La conversation de l'exercice est en anglais pour le moment.",
};
