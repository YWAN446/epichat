"use client";

import { useRouter } from "next/navigation";
import { useTexts } from "@/components/i18n/TextsContext";
import { dropDraft } from "@/lib/client/draftText";
import { createClient } from "@/lib/supabase/client";

/** A plain "Sign out" for pages without the account menu, so nobody is held on a page they will not answer. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const t = useTexts().common;

  async function signOut() {
    dropDraft();
    await createClient().auth.signOut().catch(() => {});
    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <button type="button" onClick={() => void signOut()} className={className ?? "text-accent underline underline-offset-2"}>
      {t.signOut}
    </button>
  );
}
