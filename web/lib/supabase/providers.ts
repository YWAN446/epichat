/**
 * Whether Google sign-in is switched on in the Supabase project. The sign-in
 * page offers the button only then: with the provider off, pressing it would
 * leave the person on an error page of Supabase's. Supabase's own settings are
 * the one switch, so turning Google on in its dashboard needs no new release
 * (docs/DEPLOY.md 1.8).
 */

type Fetcher = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; cache: "no-store" }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

const FRESH_MS = 60_000;
/** A failed read is asked again sooner, and meanwhile the button stays hidden. */
const RETRY_MS = 15_000;
const TIMEOUT_MS = 2_500;

let memo: { until: number; google: boolean } | null = null;

export function forgetProviders(): void {
  memo = null;
}

/** Server only. Never throws: a settings read that fails counts as "off". */
export async function googleSignInEnabled(fetcher: Fetcher = fetch, now: () => number = Date.now): Promise<boolean> {
  if (memo && now() < memo.until) return memo.google;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let google = false;
  let read = false;
  if (url && key) {
    try {
      const response = await fetcher(`${url}/auth/v1/settings`, { headers: { apikey: key }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
      if (response.ok) {
        const settings = (await response.json()) as { external?: { google?: unknown } } | null;
        google = settings?.external?.google === true;
        read = true;
      }
    } catch {
      // Unreachable or slow: the email ways in still work.
    }
  }
  memo = { until: now() + (read ? FRESH_MS : RETRY_MS), google };
  return google;
}
