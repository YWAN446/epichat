import { Brand } from "@/components/Brand";
import { ForbiddenNotice } from "@/components/ForbiddenNotice";
import { placed } from "@/components/i18n/placed";
import { LanguageMenu } from "@/components/LanguageMenu";
import { SignInForm } from "@/components/SignInForm";
import { anyEmailAllowed } from "@/lib/auth";
import { loadSettings } from "@/lib/config";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { offeredLocales } from "@/lib/i18n/locales";
import { requestLocale } from "@/lib/i18n/server";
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
  const t = catalogueFor(await requestLocale()).signIn;
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      {languages.length > 1 && (
        <div className="absolute top-4 right-4">
          <LanguageMenu offered={languages} />
        </div>
      )}
      <Brand size="large" />
      <p className="mt-5 text-lg text-ink-soft">{t.tagline}</p>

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
            error: googleReturn === "failed" ? t.googleDidNotFinish : undefined,
          }}
        />
      </div>

      <section className="mt-12 border-t border-line pt-5 text-sm text-ink-soft">
        <h2 className="font-semibold text-ink">{t.aboutHeading}</h2>
        <p className="mt-1.5 leading-relaxed">
          {placed(
            t.about,
            open ? t.openToAnyone : t.openToInstitutions,
            <a className="text-accent underline underline-offset-2" href={privacyUrl(settings.websiteUrl)} target="_blank" rel="noreferrer">
              {t.privacyNotice}
            </a>,
            <a className="text-accent underline underline-offset-2" href={termsUrl(settings.websiteUrl)} target="_blank" rel="noreferrer">
              {t.termsOfUse}
            </a>,
          )}
        </p>
        {settings.contactEmail && (
          <p className="mt-3 leading-relaxed">
            {placed(
              t.questions,
              <a className="text-accent underline underline-offset-2" href={`mailto:${settings.contactEmail}`}>
                {settings.contactEmail}
              </a>,
            )}
          </p>
        )}
      </section>
    </main>
  );
}
