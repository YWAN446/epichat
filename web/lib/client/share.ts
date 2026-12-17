/** The Share dialog's state and its two requests (share spec, section 8). */
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";

export type ShareState = { token: string; url: string; takenAt: string; turnCount: number };

/** "Snapshot taken 9 October 2026 · 3 turns". */
export function describeShare(t: Catalogue, share: ShareState): string {
  return t.share.snapshot(longDate(t.locale, new Date(share.takenAt)), share.turnCount);
}

function isShare(value: unknown): value is ShareState & { created?: boolean } {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.token === "string" && typeof v.url === "string" && typeof v.takenAt === "string" && typeof v.turnCount === "number";
}

/** Create the share, or refresh its snapshot when one is active. The messages are EpiChat's own, in the page's language. */
export async function requestShare(t: Catalogue, conversationId: string, send: typeof fetch = fetch): Promise<{ ok: true; share: ShareState; created: boolean } | { ok: false; message: string }> {
  try {
    const response = await send("/api/shares", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId }) });
    const body = (await response.json().catch(() => null)) as unknown;
    if (response.status === 400 && body && typeof (body as { code?: unknown }).code === "string" && (body as { code: string }).code === "nothing_to_share") {
      return { ok: false, message: t.share.nothingYet };
    }
    if (!response.ok || !isShare(body)) return { ok: false, message: t.share.failed };
    return { ok: true, share: { token: body.token, url: body.url, takenAt: body.takenAt, turnCount: body.turnCount }, created: body.created === true };
  } catch {
    return { ok: false, message: t.share.failed };
  }
}

/** Stop sharing. Nothing to revoke counts as done. */
export async function revokeShare(t: Catalogue, conversationId: string, send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const response = await send("/api/shares", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId }) });
    if (response.ok || response.status === 404) return { ok: true };
    return { ok: false, message: t.share.failed };
  } catch {
    return { ok: false, message: t.share.failed };
  }
}
