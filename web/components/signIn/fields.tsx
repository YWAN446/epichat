"use client";

import { useState, type ComponentProps } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_RULES } from "@/lib/password";
import { SIGN_IN_CODE_LENGTH, tidyCode } from "@/lib/signInCode";

export const INPUT = "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 focus-visible:border-accent";
export const BUTTON = "rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-deep disabled:bg-line disabled:text-ink-faint";
export const SECOND_BUTTON = "rounded-full border border-line bg-surface px-5 py-2.5 font-semibold text-ink hover:bg-paper-2 disabled:text-ink-faint";
export const LINK = "w-fit rounded text-left text-sm text-accent underline underline-offset-2 disabled:text-ink-faint disabled:no-underline";
export const ERROR = "rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink";
export const LABEL = "text-sm font-medium";
/** The rules list, which the password field it describes points at. */
export const RULES_ID = "password-rules";

/** Which password field: each has its own label and its own words for the Show / Hide button. */
export type PasswordFieldName = keyof Catalogue["signIn"]["passwordFields"];
type PasswordProps = Omit<ComponentProps<"input">, "type" | "className"> & { id: string; field: PasswordFieldName };

/** A password field with its label and a Show / Hide button. Each field keeps its own visibility. */
export function PasswordField({ id, field, ...input }: PasswordProps) {
  const [visible, setVisible] = useState(false);
  const t = useTexts().signIn;
  const words = t.passwordFields[field];
  return (
    <>
      <label htmlFor={id} className={LABEL}>
        {words.label}
      </label>
      <div className="relative">
        <input {...input} id={id} type={visible ? "text" : "password"} maxLength={PASSWORD_MAX_LENGTH} className={`${INPUT} pr-16`} />
        <button
          type="button"
          aria-label={visible ? words.hide : words.show}
          onClick={() => setVisible((shown) => !shown)}
          className="absolute inset-y-0 right-0 w-16 rounded-xl text-sm text-ink-soft hover:text-ink"
        >
          {visible ? t.hide : t.show}
        </button>
      </div>
    </>
  );
}

/** The password rules, each marked as met or not while the person types. */
export function PasswordRules({ password }: { password: string }) {
  const rules = useTexts().signIn.passwordRules;
  return (
    <ul id={RULES_ID} aria-label={rules.label} className="flex flex-col gap-0.5 text-sm">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li key={rule.id} className={`flex items-center gap-2 ${met ? "text-ink" : "text-ink-faint"}`}>
            <span aria-hidden className={met ? "text-accent" : ""}>
              {met ? "✓" : "○"}
            </span>
            {rule.id === "length" ? rules.length(PASSWORD_MIN_LENGTH) : rules[rule.id]}
            <span className="sr-only">{met ? rules.met : rules.notMet}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The eight-digit code from an email; the label says which email when the form knows. */
export function CodeField({ value, onChange, label }: { value: string; onChange: (code: string) => void; label?: string }) {
  const t = useTexts().signIn;
  return (
    <>
      <label htmlFor="code" className={LABEL}>
        {label ?? t.emailCodeLabel}
      </label>
      <input
        id="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        maxLength={SIGN_IN_CODE_LENGTH + 3}
        placeholder={t.codePlaceholder}
        value={value}
        onChange={(event) => onChange(tidyCode(event.target.value))}
        className={`${INPUT} font-mono tracking-[0.3em] placeholder:tracking-normal`}
      />
    </>
  );
}

/** "or" between Google and the email ways in. */
export function Divider() {
  const t = useTexts().signIn;
  return (
    <div className="my-1 flex items-center gap-3 text-sm text-ink-faint">
      <span aria-hidden className="h-px flex-1 bg-line" />
      {t.or}
      <span aria-hidden className="h-px flex-1 bg-line" />
    </div>
  );
}

/** Google's mark, as its sign-in guidelines ask for beside the words. */
export function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 18 18" width="18" height="18">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.96 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}
