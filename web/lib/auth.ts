export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** In `ALLOWED_EMAIL_DOMAINS`: any address may use EpiChat. */
export const ANY_DOMAIN = "*";

/** True when the allowed domains admit every address (the list holds `*`). */
export function anyEmailAllowed(domains: string[]): boolean {
  return domains.includes(ANY_DOMAIN);
}

/**
 * True when the address may use EpiChat: its domain is exactly one of the
 * allowed domains, or the list holds `*`, which admits any address that has a
 * name and a domain.
 */
export function isAllowedEmail(email: string | null | undefined, domains: string[]): boolean {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  const at = normalized.lastIndexOf("@");
  if (at <= 0 || at === normalized.length - 1) return false;
  return anyEmailAllowed(domains) || domains.includes(normalized.slice(at + 1));
}
