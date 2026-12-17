import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

export const share: Catalogue["share"] = {
  heading: "Compartir esta conversación",
  explanation: "Cualquier persona con el enlace puede leer esta conversación tal como está ahora. Tu correo no se muestra.",
  linkLabel: "Enlace para compartir",
  copy: "Copiar",
  copied: "Copiado",
  snapshot: (date: string, turns: number) => `Instantánea del ${date} · ${commaInt(turns)} ${plural("es", turns, { one: "turno", many: "de turnos", other: "turnos" })}`,
  update: "Actualizar la instantánea",
  stop: "Dejar de compartir",
  create: "Crear enlace",
  nothingYet: "Aún no hay nada que compartir.",
  failed: "Algo salió mal. Vuelve a intentarlo.",
};
