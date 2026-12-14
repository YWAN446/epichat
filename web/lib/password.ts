/**
 * The password rules shown while a person types, at sign-up and when setting a
 * new password. The Supabase project sets the same minimum length and asks
 * for letters and digits (docs/DEPLOY.md 1.3), and that is the check that
 * counts. The special character is asked for by this form only: Supabase has
 * no setting for it without also asking for both upper and lower case.
 */

export const PASSWORD_MIN_LENGTH = 8;
/** Supabase refuses anything longer; the fields stop there. */
export const PASSWORD_MAX_LENGTH = 72;

export type PasswordRule = {
  id: "length" | "letter" | "digit" | "special";
  label: string;
  test: (password: string) => boolean;
};

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, test: (p) => p.length >= PASSWORD_MIN_LENGTH },
  // The letters and digits Supabase counts: a to z in either case, and 0 to 9.
  { id: "letter", label: "A letter (a to z)", test: (p) => /[A-Za-z]/.test(p) },
  { id: "digit", label: "A number", test: (p) => /[0-9]/.test(p) },
  // Anything that is not a letter of any alphabet, a number or a space: punctuation and symbols.
  { id: "special", label: "A special character, such as ! @ # -", test: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
];

/** True when the password meets every rule and is not too long to store. */
export function isAcceptablePassword(password: string): boolean {
  return password.length <= PASSWORD_MAX_LENGTH && PASSWORD_RULES.every((rule) => rule.test(password));
}
