import { NextResponse } from "next/server";
import { GOOGLE_FAILED_PATH } from "@/lib/signIn/flows";
import { createClient } from "@/lib/supabase/server";

/**
 * Where Google sign-in comes back to. Supabase adds a one-time code, which
 * only the browser that started the sign-in can trade for a session (it holds
 * the other half in a cookie). The chat page then applies the same checks as
 * for every other way in (lib/participant.ts). No email points here: EpiChat's
 * emails carry codes and no links.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/chat`);
  }
  // No code (the person pressed Cancel at Google, or Supabase reported an error) or a code that did not work.
  return NextResponse.redirect(`${origin}${GOOGLE_FAILED_PATH}`);
}
