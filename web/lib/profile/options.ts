/**
 * The diseases of the questionnaire's and the Profile tab's suggestion lists, by their names in the page's language
 * (t.names.diseases, which a test holds to the disease database's keys). The forms keep and send a disease's key.
 */
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { foldName } from "./homeCountry";

export type DiseaseOption = { key: string; name: string };

/** Every disease by its name in `t`'s language, in that language's order. */
export function diseaseOptions(t: Catalogue): DiseaseOption[] {
  const order = new Intl.Collator(t.locale);
  return Object.entries(t.names.diseases)
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => order.compare(a.name, b.name));
}

/**
 * The key of the disease a text names: its key, or its name on the page or in English, whatever the capitals and accents
 * ("sarampion" is Sarampión); null when it names none of them.
 */
export function diseaseKeyFor(t: Catalogue, text: string): string | null {
  const wanted = foldName(text);
  if (wanted.length === 0) return null;
  const names = (Object.keys(en.names.diseases) as (keyof Catalogue["names"]["diseases"])[]).map((key) => ({ key, names: [key, t.names.diseases[key], en.names.diseases[key]] }));
  return names.find((disease) => disease.names.some((name) => foldName(name) === wanted))?.key ?? null;
}

/** A stored disease by its name in `t`'s language: a key the list knows by its name, other text as it was written; "" for none. */
export function diseaseLabel(t: Catalogue, value: string | null): string {
  if (!value) return "";
  return Object.hasOwn(t.names.diseases, value) ? t.names.diseases[value as keyof Catalogue["names"]["diseases"]] : value;
}
