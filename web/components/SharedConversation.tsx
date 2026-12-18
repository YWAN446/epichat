"use client";

import { useState } from "react";
import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { useStoredIn, useWritten } from "@/components/i18n/useEnglish";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { longDate } from "@/lib/i18n/dates";
import type { Locale } from "@/lib/i18n/locales";
import { languageOf } from "@/lib/report/document";
import type { ShareSnapshot } from "@/lib/share/snapshot";
import { Brand } from "./Brand";
import { LanguageMenu } from "./LanguageMenu";
import { ActivitySection } from "./panel/ActivitySection";
import { DataSection } from "./panel/DataSection";
import { ParametersSection } from "./panel/ParametersSection";
import { RunsSection } from "./panel/RunsSection";
import { ScenarioSection } from "./panel/ScenarioSection";
import { Section } from "./panel/Section";
import { Turn } from "./Turn";

const LINK = "inline-block rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash";

type Props = {
  snapshot: ShareSnapshot;
  token: string;
  takenAt: string;
  /** The languages the public is offered: the reader has no account, so never a researcher's. */
  languages?: Locale[];
};
type Open = Record<"scenario" | "data" | "parameters" | "runs" | "report" | "activity", boolean>;

/**
 * A shared conversation, read-only: the turns without thumbs or chips, the
 * panel's sections without their events, the report behind its own link.
 * Nothing to type, press, or sign in to (share spec, section 7).
 */
export function SharedConversation({ snapshot, token, takenAt, languages = [] }: Props) {
  const texts = useTexts();
  const locale = useLocale();
  const t = texts.share.page;
  const sections = texts.dashboard.sections;
  const written = useWritten();
  const storedIn = useStoredIn();
  const [open, setOpen] = useState<Open>({ scenario: true, data: false, parameters: false, runs: true, report: true, activity: false });
  const artifacts = deriveArtifacts(snapshot.turns);
  const toggle = (key: keyof Open) => (next: boolean) => setOpen((state) => ({ ...state, [key]: next }));
  const report = snapshot.report;
  // the report's title and its own line are in the language it was written in: English for one stored before stage 4
  const reportLanguage = report ? storedIn(languageOf(report)) : {};

  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-paper/90 px-4 py-3">
        <div className="mx-auto flex max-w-[76rem] flex-wrap items-center gap-x-4 gap-y-1">
          <Brand />
          <p className="text-xs text-ink-faint">{t.takenOn(longDate(locale, new Date(takenAt)))}</p>
          {languages.length > 1 && (
            <div className="ml-auto">
              <LanguageMenu offered={languages} />
            </div>
          )}
        </div>
      </header>
      <div className="mx-auto grid max-w-[76rem] gap-6 px-4 py-6 xl:grid-cols-[minmax(0,46rem)_24rem]">
        <main className="min-w-0">
          <h1 {...written} className="mb-4 text-xl font-semibold">
            {snapshot.title}
          </h1>
          {snapshot.turns.map((turn) => (
            // a snapshot's notice is only ever the length limit's (lib/share/snapshot.ts), stored in English: worded here, in the
            // page's language, so that every snapshot, old or new, reads as the page does
            <Turn key={turn.id} turn={turn.notice === null ? turn : { ...turn, notice: texts.problems.cutOff, noticeLanguage: locale }} status={null} />
          ))}
        </main>
        <aside aria-label={texts.header.dashboard} className="text-sm">
          <Section id="shared-scenario" title={sections.scenario} open={open.scenario} onToggle={toggle("scenario")}>
            <ScenarioSection config={artifacts.config} disease={artifacts.disease} population={artifacts.population} />
          </Section>
          <Section id="shared-data" title={sections.data} count={artifacts.data.length} open={open.data} onToggle={toggle("data")}>
            <DataSection data={artifacts.data} chosen={artifacts.chosen} disease={artifacts.disease} references={false} population={artifacts.population} countryIso3={artifacts.config?.config.country ?? null} />
          </Section>
          <Section id="shared-parameters" title={sections.parameters} open={open.parameters} onToggle={toggle("parameters")}>
            <ParametersSection params={artifacts.params} sources={artifacts.sources} references={artifacts.references} configured={artifacts.config !== null} />
          </Section>
          <Section id="shared-runs" title={sections.runs} count={artifacts.runs.length} open={open.runs} onToggle={toggle("runs")}>
            <RunsSection runs={artifacts.runs} onChartView={() => {}} />
          </Section>
          <Section id="shared-report" title={sections.report} open={open.report} onToggle={toggle("report")}>
            {report ? (
              <div className="space-y-2">
                <p {...reportLanguage} className="font-medium">
                  {report.title}
                </p>
                {/* "EpiChat report · version 2 · 9 October 2026": the report's own line, in the report's language */}
                <p {...reportLanguage} className="text-xs text-ink-faint">
                  {report.subtitle}
                </p>
                <a href={`/s/${token}/report`} target="_blank" rel="noreferrer" className={LINK}>
                  {t.viewReport}
                </a>
              </div>
            ) : (
              <p className="text-ink-faint">{t.noReport}</p>
            )}
          </Section>
          <Section id="shared-activity" title={sections.activity} count={artifacts.activity.length} open={open.activity} onToggle={toggle("activity")}>
            <ActivitySection items={artifacts.activity} />
          </Section>
        </aside>
      </div>
      <footer className="border-t border-line px-4 py-4 text-center text-xs text-ink-faint">{t.footer}</footer>
    </div>
  );
}
