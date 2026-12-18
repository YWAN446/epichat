import { plural } from "../../plural";
import { commaInt } from "../../../sim/pyformat";
import type { Catalogue } from "../en";

const lignes = (n: number) => `${commaInt(n)} ${plural("fr", n, { one: "ligne", many: "de lignes", other: "lignes" })}`;

export const suggestions: Catalogue["suggestions"] = {
  introQuestions: {
    what: "Qu'est-ce qu'EpiChat ?",
    can: "Que peut faire EpiChat ?",
    how: "Comment fonctionne une simulation ?",
    data: "Quelles données utilise-t-il ?",
  },
  drafts: {
    understand: {
      measles: "Modélisez une flambée de rougeole au Kenya",
      influenza: "Simulez la grippe au Brésil avec une couverture vaccinale de 60 %",
      dengue: "Quel est le R₀ de la dengue ?",
    },
    configure: {
      fetch: "Oui, récupérez les données",
      population: "Utilisez une population de 2 millions",
      campaign: "Ajoutez une campagne de vaccination avec une couverture de 80 %",
    },
    ground: {
      run: "Lancez la simulation",
      sources: "Quelles sources de données ont été utilisées ?",
      contacts: "Réduisez le taux de contact de 20 %",
    },
    interpret: {
      hospitals: "Que signifie le pic pour les hôpitaux ?",
      compare: "Comparez avec une couverture vaccinale de 90 %",
      report: "Rédigez un rapport",
    },
    report: {
      shorten: "Raccourcissez le résumé",
      another: "Simulez un autre scénario pour comparer",
      restart: "Commencez un nouveau scénario",
    },
  },
  options: {
    campaign: (percent: number, start: number, end: number) => `Vaccinez ${commaInt(percent)} % de la population lors d'une campagne du jour ${start} au jour ${end} et relancez`,
    closeSchools: (start: number) => `Fermez les écoles à partir du jour ${start} pendant six semaines et relancez`,
    cutContacts: (percent: number, start: number) => `Réduisez les contacts de ${commaInt(percent)} % à partir du jour ${start} pendant huit semaines et relancez`,
    cutCommunityContacts: (percent: number, start: number) =>
      `Réduisez les contacts dans la communauté de ${commaInt(percent)} % à partir du jour ${start} pendant huit semaines et relancez`,
    masks: (percent: number, start: number) => `Ajoutez le port du masque (${commaInt(percent)} % de transmission en moins) à partir du jour ${start} pendant 90 jours et relancez`,
    careful: "Laissez la population devenir plus prudente à mesure que les cas augmentent et relancez",
  },
  // the disease in brackets: a name before which "de" would change with its gender and its first letter
  reference: {
    use: (disease: string, index: number, parameter: string, value: string, paper: string) => `Utilisez la référence ${index} (${disease}) pour ${parameter} : ${value} (${paper}).`,
    useWithoutDisease: (index: number, parameter: string, value: string, paper: string) => `Utilisez la référence ${index} pour ${parameter} : ${value} (${paper}).`,
  },
  counts: {
    fromFile: (name: string, n: number) => `Décomptes du fichier « ${name} » (${lignes(n)}) :`,
    fromPicture: (name: string, n: number) => `Décomptes lus dans l'image « ${name} » (${lignes(n)}) :`,
    unnamedFile: "sans nom",
    unnamedPicture: "sans nom",
    column: (n: number) => `colonne ${n}`,
    span: (first: string, last: string) => `${first} à ${last}`,
    line: (name: string, values: string) => `${name} : ${values}`,
    gaps: "(« ? » est une cellule vide.)",
    odd: "(Une cellule qui n'est pas un simple nombre est écrite telle quelle.)",
  },
};
