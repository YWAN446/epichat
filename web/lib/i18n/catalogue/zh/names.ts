import type { Catalogue } from "../en";
import { countries } from "./countries";

// In the language's order (Intl.Collator), which the lists keep as written: a test holds it. Chinese writes a name the same
// inside a sentence as alone.
const diseases = {
  ebola: "埃博拉病毒病",
  pertussis: "百日咳",
  dengue: "登革热",
  rubella: "风疹",
  mpox: "猴痘",
  rsv: "呼吸道合胞病毒",
  cholera: "霍乱",
  polio: "脊髓灰质炎",
  hepatitis_a: "甲型肝炎",
  tuberculosis: "结核病",
  influenza: "流感",
  mumps: "流行性腮腺炎",
  measles: "麻疹",
  meningococcal: "脑膜炎球菌病",
  varicella: "水痘",
  covid19: "新冠病毒感染",
};

export const names: Catalogue["names"] = { diseases, diseasesInText: { ...diseases }, countries };
