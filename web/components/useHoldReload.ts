"use client";

import { createContext, useContext, useEffect } from "react";

/** The chat's `reloadHolds().hold` (lib/client/staleTab.ts). Outside the chat, nothing reloads by itself, so nothing is held. */
export const HoldReloadContext = createContext<() => () => void>(() => () => {});

/**
 * While `unsaved`, a tab left in another language does not reload by itself when it comes back: it would throw away what is
 * typed here, or cut a save. The chat's language menu, used by the person, asks first (languageMenu.unsavedProfile).
 */
export function useHoldReload(unsaved: boolean): void {
  const hold = useContext(HoldReloadContext);
  useEffect(() => {
    if (unsaved) return hold();
  }, [unsaved, hold]);
}
