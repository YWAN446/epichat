"use client";

import { useEffect } from "react";
import { placed } from "@/components/i18n/placed";
import { useTexts } from "@/components/i18n/TextsContext";
import { dropDraft } from "@/lib/client/draftText";
import { createClient } from "@/lib/supabase/client";

/**
 * Shown when a signed-in account may not use EpiChat: the address is
 * unconfirmed, or its domain is not allowed (while EpiChat is limited to some
 * domains). Signs the account out so the visitor is not sent back and forth
 * between the home page and the chat. `open` is true when any address is
 * allowed, which leaves the unconfirmed address as the only reason.
 */
export function ForbiddenNotice({ contactEmail, open }: { contactEmail: string; open: boolean }) {
  const t = useTexts().signIn;
  useEffect(() => {
    dropDraft();
    void createClient().auth.signOut().catch(() => {});
  }, []);

  const reason = open ? t.unconfirmedAccount : t.ineligibleAccount;
  return (
    <p role="alert" className="mt-6 rounded-r-lg border-l-[3px] border-warn bg-warn-wash px-3.5 py-2.5 text-sm text-warn-ink">
      {contactEmail
        ? placed(
            t.ifMistakenWriteTo,
            reason,
            <a className="underline underline-offset-2" href={`mailto:${contactEmail}`}>
              {contactEmail}
            </a>,
          )
        : t.ifMistakenWriteToTeam(reason)}
    </p>
  );
}
