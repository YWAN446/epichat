/**
 * The password rules shown while a person types, at sign-up and when setting a
 * new password. The same minimum length and character kinds are set in the
 * Supabase project (docs/DEPLOY.md 1.3), which is the check that counts: this
 * list only saves a round trip.
 */

export const PASSWORD_MIN_LENGTH = 8;

export type PasswordRule = {
  id: "length" | "letter" | "digit" | "special";
  label: string;
  test: (password: string) => boolean;
};

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, test: (p) => p.length >= PASSWORD_MIN_LENGTH },
  { id: "letter", label: "A letter", test: (p) => /\p{L}/u.test(p) },
  { id: "digit", label: "A number", test: (p) => /\d/.test(p) },
  // Anything that is not a letter, a number or a space: punctuation and symbols.
  { id: "special", label: "A special character, such as ! @ # -", test: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
];

/** True when the password meets every rule. */
export function isAcceptablePassword(password: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password));
}
