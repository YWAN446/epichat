import type { Catalogue } from "../en";

export const sidebar: Catalogue["sidebar"] = {
  newConversation: "Nueva conversación",
  empty: "Aquí aparece una conversación después de tu primer mensaje.",
  today: "Hoy",
  yesterday: "Ayer",
  delete: "Eliminar",
  confirmDelete: "¿Eliminar?",
  deleteLabel: (title: string) => `Eliminar la conversación «${title}»`,
  confirmDeleteLabel: (title: string) => `Confirmar la eliminación de la conversación «${title}»`,
  deleteFailed: "No se pudo eliminar esa conversación. Vuelve a intentarlo.",
  account: {
    label: "Cuenta",
    profile: "Perfil",
    password: "Contraseña",
    tutorial: "Tutorial",
    contactSupport: "Contactar con el soporte",
    usabilityStudy: "Estudio de usabilidad",
    homepage: "Sitio web",
    researcherView: "Vista de investigadores",
  },
};
