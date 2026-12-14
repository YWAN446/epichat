"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Shown when a signed-in account may not use EpiChat: the address is
 * unconfirmed, or its domain is not allowed (while EpiChat is limited to some
 * domains). Signs the account out so the visitor is not sent back and forth
 * between the home page and the chat. `open` is true when any address is
 * allowed, which leaves the unconfirmed address as the only reason.
 */
export function ForbiddenNotice({ contactEmail, open }: { contactEmail: string; open: boolean }) {
  useEffect(() => {
    void createClient().auth.signOut().catch(() => {});
  }, []);

  return (
    <p role="alert" className="mt-6 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink">
      {open
        ? "This account's email address is not confirmed yet, so you were signed out. Sign in with a code sent to that address to confirm it."
        : "This account cannot use EpiChat, so you were signed out. EpiChat is open to addresses at the participating institutions only."}{" "}
      If you think this is a mistake, write to{" "}
      {contactEmail ? (
        <a className="underline underline-offset-2" href={`mailto:${contactEmail}`}>
          {contactEmail}
        </a>
      ) : (
        "the EpiChat team"
      )}
      .
    </p>
  );
}
