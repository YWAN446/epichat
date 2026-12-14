/**
 * The terms of use and the privacy notice live on the website (docs/terms.html,
 * docs/privacy.html). The version is their effective date: change it here when
 * the published text changes in a way people must agree to again, and everyone
 * is asked on their next visit.
 */
export const TERMS_VERSION = "2026-12-14";

/** The youngest age at which a person may use EpiChat (terms, section 2). */
export const MINIMUM_AGE = 18;

function page(websiteUrl: string, name: string): string {
  return `${websiteUrl.replace(/\/+$/, "")}/${name}`;
}

export function termsUrl(websiteUrl: string): string {
  return page(websiteUrl, "terms.html");
}

export function privacyUrl(websiteUrl: string): string {
  return page(websiteUrl, "privacy.html");
}
