"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** A plain "Sign out" for pages without the account menu, so nobody is held on a page they will not answer. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();

  async function signOut() {
    await createClient().auth.signOut().catch(() => {});
    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <button type="button" onClick={() => void signOut()} className={className ?? "text-accent underline underline-offset-2"}>
      Sign out
    </button>
  );
}
