import type { Catalogue } from "../en";

export const sidebar: Catalogue["sidebar"] = {
  newConversation: "Nouvelle conversation",
  empty: "Une conversation apparaît ici après votre premier message.",
  today: "Aujourd'hui",
  yesterday: "Hier",
  delete: "Supprimer",
  confirmDelete: "Supprimer ?",
  deleteLabel: (title: string) => `Supprimer la conversation « ${title} »`,
  confirmDeleteLabel: (title: string) => `Confirmer la suppression de la conversation « ${title} »`,
  deleteFailed: "Impossible de supprimer cette conversation. Veuillez réessayer.",
  account: {
    label: "Compte",
    profile: "Profil",
    password: "Mot de passe",
    tutorial: "Tutoriel",
    contactSupport: "Contacter l'assistance",
    usabilityStudy: "Étude d'utilisabilité",
    homepage: "Site web",
    researcherView: "Vue des chercheurs",
  },
};
