import { catalogueFor } from "./catalogue";
import type { Catalogue } from "./catalogue/en";
import { requestLocale } from "./server";

/**
 * What a route tells a person past its gate when something fails, in their language (lib/i18n/catalogue/en/problems.ts). The
 * gate knows who is signed in, so nobody is looked up again. Server only.
 */
export async function problemsFor(user: { email: string | null }): Promise<Catalogue["problems"]> {
  return catalogueFor(await requestLocale(user)).problems;
}
