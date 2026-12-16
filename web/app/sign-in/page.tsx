import { Brand } from "@/components/Brand";
import { ForbiddenNotice } from "@/components/ForbiddenNotice";
import { LanguageMenu } from "@/components/LanguageMenu";
import { SignInForm } from "@/components/SignInForm";
import { anyEmailAllowed } from "@/lib/auth";
import { loadSettings } from "@/lib/config";
import { offeredLocales } from "@/lib/i18n/locales";
import { googleSignInEnabled } from "@/lib/supabase/providers";
import { createClient } from "@/lib/supabase/server";
import { privacyUrl, termsUrl } from "@/lib/terms";

type Props = { searchParams: Promise<{ forbidden?: string; mode?: string | string[]; google?: string | string[] }> };

/** The address of whoever is signed in, if anyone. Never fails the page. */
async function signedInEmail(): Promise<string | undefined> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return data.user?.email ?? undefined;
  } catch {
    return undefined;
  }
}

export default async function SignInPage({ searchParams }: Props) {
  const settings = loadSettings();
  const { forbidden, mode, google: googleReturn } = await searchParams;
  const google = await googleSignInEnabled();
  // `?mode=signup` opens "Create your account", so the website can link straight to it. `?mode=reset` is the
  // account menu's "Password": the person is signed in, so the form starts with their address.
  const start = mode === "signup" || mode === "reset" ? mode : undefined;
  const open = anyEmailAllowed(settings.allowedEmailDomains);
  const languages = offeredLocales(settings.offeredLanguages, false);
  const email = start === "reset" ? await signedInEmail() : undefined;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      {languages.length > 1 && (
        <div className="absolute top-4 right-4">
          <LanguageMenu offered={languages} />
        </div>
      )}
      <Brand size="large" />
      <p className="mt-5 text-lg text-ink-soft">
        Ask an epidemiological question in plain language and get a validated Starsim simulation,
        grounded in real data. A research prototype from Emory University.
      </p>

      {forbidden && <ForbiddenNotice contactEmail={settings.contactEmail} open={open} />}

      <div className="mt-9">
        <SignInForm
          domains={settings.allowedEmailDomains}
          google={google}
          humanCheckKey={settings.turnstileSiteKey}
          initial={{
            mode: start,
            email,
            // Set by the callback route when Google sign-in came back without a session.
            error: googleReturn === "failed" ? "Google sign-in did not finish. Try again, or use your email address." : undefined,
          }}
        />
      </div>

      <section className="mt-12 border-t border-line pt-5 text-sm text-ink-soft">
        <h2 className="font-semibold text-ink">About EpiChat and its study</h2>
        <p className="mt-1.5 leading-relaxed">
          {open
            ? "EpiChat is free to use for anyone aged 18 or older."
            : "EpiChat is free to use for people aged 18 or older with an email address at a participating institution."}{" "}
          Your conversations and records of how you use
          the app are kept and used to improve EpiChat, as the{" "}
          <a className="text-accent underline underline-offset-2" href={privacyUrl(settings.websiteUrl)} target="_blank" rel="noreferrer">
            privacy notice
          </a>{" "}
          says. EpiChat is also the subject of a usability study. Taking part in it is optional: after you
          sign in for the first time you agree to the{" "}
          <a className="text-accent underline underline-offset-2" href={termsUrl(settings.websiteUrl)} target="_blank" rel="noreferrer">
            terms of use
          </a>{" "}
          and choose whether to join the study.
        </p>
        {settings.contactEmail && (
          <p className="mt-3 leading-relaxed">
            Questions:{" "}
            <a className="text-accent underline underline-offset-2" href={`mailto:${settings.contactEmail}`}>
              {settings.contactEmail}
            </a>
          </p>
        )}
      </section>
    </main>
  );
}
