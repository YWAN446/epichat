import { redirect } from "next/navigation";
import { CALLBACK_PATH, GOOGLE_FAILED_PATH } from "@/lib/signIn/flows";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ code?: string | string[]; error?: string | string[] }> };

/** A signed-in visitor goes to the chat (which checks consent); anyone else signs in. */
export default async function Home({ searchParams }: Props) {
  // Google sign-in lands here, and not on the callback route, when that address is missing from Supabase's
  // list of redirect addresses: Supabase then falls back to the Site URL. Pass it on to where it belongs.
  const { code, error } = await searchParams;
  if (typeof code === "string" && code) redirect(`${CALLBACK_PATH}?code=${encodeURIComponent(code)}`);
  if (error) redirect(GOOGLE_FAILED_PATH);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  redirect(user ? "/chat" : "/sign-in");
}
