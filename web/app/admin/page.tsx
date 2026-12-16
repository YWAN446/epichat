import { notFound, redirect } from "next/navigation";
import { AffiliationTable, HOME_COUNTRY, LANGUAGE } from "@/components/admin/AffiliationTable";
import { CostTable } from "@/components/admin/CostTable";
import { SuggestionUseTable } from "@/components/admin/SuggestionUseTable";
import { TutorialTable } from "@/components/admin/TutorialTable";
import { Brand } from "@/components/Brand";
import { loadAffiliations, summarizeAffiliations, summarizeHomeCountries, summarizeLanguages } from "@/lib/admin/affiliations";
import { loadTurnCosts, loadUsageDays, previousMonthStart, summarizeCost } from "@/lib/admin/cost";
import { loadUseEvents, researcherUserIds, sinceFor, weeklySuggestionUse } from "@/lib/admin/suggestionUse";
import { loadTutorialEvents, summarizeTutorial } from "@/lib/admin/tutorialUse";
import { isResearcher } from "@/lib/config";
import { loadParticipant, redirectFor } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";
import { easternMonthStart } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const participant = await loadParticipant();
  const destination = redirectFor(participant.status);
  if (destination || !participant.user) redirect(destination ?? "/sign-in");
  if (!isResearcher(participant.settings, participant.user.email)) notFound();

  const admin = adminClient();
  const now = new Date();
  const monthStart = easternMonthStart(now);
  // The cost reads are the page's heaviest: when one fails, its section says so and the rest of the page stands.
  const costRead = Promise.all([loadUsageDays(admin, previousMonthStart(monthStart)), loadTurnCosts(admin, monthStart)]).catch((error: unknown) => {
    console.error("cost read failed", error instanceof Error ? error.message : "unknown error");
    return null;
  });
  // As the cost: when this read fails (the columns come with migrations 0011 and 0013), its sections say so and the rest stands.
  const affiliationRead = loadAffiliations(admin).catch((error: unknown) => {
    console.error("affiliation read failed", error instanceof Error ? error.message : "unknown error");
    return null;
  });
  const [{ count }, { count: inStudy }, events, researchers, tutorialEvents, costRows, affiliationRows] = await Promise.all([
    admin.from("profiles").select("user_id", { count: "exact", head: true }),
    // Only these people's conversations and usage records may be studied, published from or quoted (the consent form).
    admin.from("profiles").select("user_id", { count: "exact", head: true }).eq("study_choice", "joined"),
    loadUseEvents(admin, sinceFor(now)),
    researcherUserIds(admin, participant.settings.researcherEmails),
    loadTutorialEvents(admin),
    costRead,
    affiliationRead,
  ]);
  const weeks = weeklySuggestionUse(events, now, researchers);
  const cost = costRows && summarizeCost(costRows[0], costRows[1], { monthStart, budgetUsd: participant.settings.monthlyBudgetUsd, model: participant.settings.model, researcherIds: researchers });

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6 py-10">
      <Brand />
      <h2 className="mt-8 text-2xl font-semibold">Researcher view</h2>
      <p className="mt-2 text-ink-soft">
        Accounts so far: <span className="font-mono">{count ?? 0}</span>, of which in the usability study:{" "}
        <span className="font-mono">{inStudy ?? 0}</span>. The tables below count every account; only people in the study may be studied or quoted. Replay and export come later.
      </p>
      <h3 className="mt-8 text-lg font-semibold">Cost of the model calls, {monthStart.slice(0, 7)}</h3>
      <p className="mt-1 mb-3 text-sm text-ink-soft">
        What the chat model and the web searches cost at list prices, every account included, against the monthly budget. What it went to and the conversations are of the turns that finished. Days and months are in US Eastern time. Conversations are named by the start of their id only.
      </p>
      {cost ? <CostTable summary={cost} /> : <p className="text-sm font-semibold">The cost could not be read just now. Reload the page to try again.</p>}
      <h3 className="mt-10 text-lg font-semibold">Suggested replies, by week</h3>
      <p className="mt-1 mb-3 text-sm text-ink-soft">
        Turns sent, and how many of them came from pressing a button rather than typing. Weeks start on Monday (UTC). Researcher accounts are left out.
      </p>
      <SuggestionUseTable rows={weeks} />
      <h3 className="mt-10 text-lg font-semibold">Tutorial</h3>
      <p className="mt-1 mb-3 text-sm text-ink-soft">People on their first run-through. Researcher accounts are left out. A person reaches a step by completing the one before it.</p>
      <TutorialTable summary={summarizeTutorial(tutorialEvents, researchers)} />
      <h3 className="mt-10 text-lg font-semibold">Institutions and organizations</h3>
      <p className="mt-1 mb-3 text-sm text-ink-soft">
        What people answered to the questionnaire&apos;s optional question, every account included except researcher accounts. Answers that differ only in capitals or spacing are counted together; different names for one place are not. The question was added in December 2026: people who saved the questionnaire before then were not asked, and can answer in the Profile tab, so the people without an answer are not all people who chose to give none.
      </p>
      {affiliationRows ? <AffiliationTable summary={summarizeAffiliations(affiliationRows, researchers)} /> : <p className="text-sm font-semibold">The answers could not be read just now. Reload the page to try again.</p>}
      <h3 className="mt-10 text-lg font-semibold">Countries and preferred languages</h3>
      <p className="mt-1 mb-3 text-sm text-ink-soft">
        The country people say they are based in and the language they prefer: two more optional questions of the questionnaire, counted as the institutions are. They were added later in December 2026, so people who saved the questionnaire before then were not asked either. A language outside the questionnaire&apos;s list is shown as the person typed it.
      </p>
      {affiliationRows ? (
        <div className="grid gap-8 md:grid-cols-2">
          <AffiliationTable summary={summarizeHomeCountries(affiliationRows, researchers)} labels={HOME_COUNTRY} />
          <AffiliationTable summary={summarizeLanguages(affiliationRows, researchers)} labels={LANGUAGE} />
        </div>
      ) : (
        <p className="text-sm font-semibold">The answers could not be read just now. Reload the page to try again.</p>
      )}
    </main>
  );
}
