import { catalogueFor } from "@/lib/i18n/catalogue";
import { requestLocale } from "@/lib/i18n/server";
import { requireParticipant } from "@/lib/participant.server";
import { renderHtml } from "@/lib/report/html";
import { renderMarkdown } from "@/lib/report/markdown";
import { recordingFor } from "@/lib/tutorial/recordings";

/**
 * The report of the practice conversation the tutorial plays in the person's language (its own recording, else the English
 * one), rendered by the app's own renderers. Nothing is read from the database. A format it does not have is answered in the
 * person's language.
 */
export async function GET(request: Request): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const locale = await requestLocale({ email: gate.user.email });
  const format = new URL(request.url).searchParams.get("format");
  const played = recordingFor(locale);
  if (!played || (format !== "html" && format !== "md")) return Response.json({ code: "not_found", message: catalogueFor(locale).tutorial.reportNotFound }, { status: 404 });
  const { report } = played.recording;
  if (format === "md") return new Response(renderMarkdown(report), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": "inline" } });
  return new Response(renderHtml(report), { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": "inline" } });
}
