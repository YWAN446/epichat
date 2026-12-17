import type { Catalogue } from "../en";
import { countries } from "./countries";

// Chinese writes a name the same inside a sentence as alone.
const diseases = {
  measles: "麻疹",
  covid19: "新冠病毒感染",
  mumps: "流行性腮腺炎",
  rubella: "风疹",
  varicella: "水痘",
  pertussis: "百日咳",
  influenza: "流感",
  meningococcal: "脑膜炎球菌病",
  hepatitis_a: "甲型肝炎",
  ebola: "埃博拉病毒病",
  dengue: "登革热",
  rsv: "呼吸道合胞病毒",
  cholera: "霍乱",
  polio: "脊髓灰质炎",
  tuberculosis: "结核病",
  mpox: "猴痘",
};

export const names: Catalogue["names"] = { diseases, diseasesInText: { ...diseases }, countries };
