"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import type { Artifacts } from "@/lib/client/artifacts";
import type { ChartView } from "@/lib/client/chart";
import { canUseReferences } from "@/lib/client/references";
import type { ExportFormat, PanelSection } from "@/lib/enums";
import { ActivitySection } from "./ActivitySection";
import { DataSection } from "./DataSection";
import { ParametersSection } from "./ParametersSection";
import { ReportSection } from "./ReportSection";
import { RunsSection } from "./RunsSection";
import { ScenarioSection } from "./ScenarioSection";
import { Section } from "./Section";

/** The sections of this panel; the Profile tab reports its own. */
export type DetailsSection = Exclude<PanelSection, "profile">;

/** The tools that change the parameters the next run uses. */
const PARAMETER_TOOLS = new Set(["configure_simulation", "fetch_demographics", "fetch_vaccination_coverage", "fetch_health_system"]);

type Props = {
  artifacts: Artifacts;
  onSectionOpen: (section: PanelSection) => void;
  onChartView: (view: ChartView, turnId: string) => void;
  onReferencesOpen: (parameter: string) => void;
  /** Follow-up spec 9.2: a "Use this value" button of the reference list sends this message in the participant's name. */
  onUseReference: (message: string) => void;
  /** A reply is streaming: the buttons that send a message wait. */
  busy: boolean;
  onExport: (format: ExportFormat) => void;
  /** The participant's preferred report format, offered first. */
  preferredFormat: ExportFormat;
  /**
   * The tutorial's practice run: the sections are open exactly as given and never open by themselves, a press is
   * reported instead of acted on, and the report block is the practice one (nothing here reaches the database).
   */
  practice?: { open: Record<DetailsSection, boolean>; onToggle: (section: DetailsSection, next: boolean) => void; report: ReactNode; /** The chart view every run shows, set by the tutorial. */ view?: ChartView };
};

/** The Details tab: the present scenario, the literature and the data applied, the current parameters, every run, the report, and every step. The newest run opens its section. */
export function DetailsPanel({ artifacts, onSectionOpen, onChartView, onReferencesOpen, onUseReference, busy, onExport, preferredFormat, practice }: Props) {
  const t = useTexts().dashboard;
  const [ownOpen, setOpen] = useState<Record<DetailsSection, boolean>>({ scenario: true, data: false, parameters: false, runs: true, report: false, activity: false });
  const open = practice ? practice.open : ownOpen;
  const runCount = useRef(artifacts.runs.length);
  const reportId = useRef(artifacts.report?.report_id ?? null);
  const revisions = artifacts.activity.filter((step) => step.ok && PARAMETER_TOOLS.has(step.name)).length;
  const revisionCount = useRef(revisions);

  useEffect(() => {
    if (artifacts.runs.length > runCount.current) setOpen((state) => ({ ...state, runs: true }));
    runCount.current = artifacts.runs.length;
  }, [artifacts.runs.length]);

  // A parameter change after a run opens Parameters, so the next run can be reviewed before it starts.
  useEffect(() => {
    if (revisions > revisionCount.current && artifacts.runs.length > 0) setOpen((state) => ({ ...state, parameters: true }));
    revisionCount.current = revisions;
  }, [revisions, artifacts.runs.length]);

  // A new report (a first one, or a new version) opens its section the way a new run opens Runs.
  useEffect(() => {
    const id = artifacts.report?.report_id ?? null;
    if (id && id !== reportId.current) setOpen((state) => ({ ...state, report: true }));
    reportId.current = id;
  }, [artifacts.report]);

  const toggle = (section: DetailsSection) => (next: boolean) => {
    if (practice) return practice.onToggle(section, next);
    setOpen((state) => ({ ...state, [section]: next }));
    if (next) onSectionOpen(section);
  };

  return (
    <div className="text-sm">
      <p className="border-b border-line px-4 py-2.5 text-xs text-ink-faint">{t.intro}</p>
      <Section id="panel-scenario" title={t.sections.scenario} open={open.scenario} onToggle={toggle("scenario")}>
        <ScenarioSection config={artifacts.config} disease={artifacts.disease} population={artifacts.population} />
      </Section>
      <Section id="panel-data" title={t.sections.data} count={artifacts.data.length} open={open.data} onToggle={toggle("data")}>
        <DataSection
          data={artifacts.data}
          chosen={artifacts.chosen}
          disease={artifacts.disease}
          population={artifacts.population}
          countryIso3={artifacts.config?.config.country ?? null}
          onReferencesOpen={onReferencesOpen}
          // the list on show is the last disease looked up; its values are this scenario's to apply only when that is the scenario's disease
          onUseReference={canUseReferences(artifacts.disease?.canonical_name ?? null, artifacts.config?.config.disease ?? null) ? onUseReference : undefined}
          busy={busy}
        />
      </Section>
      <Section id="panel-parameters" title={t.sections.parameters} open={open.parameters} onToggle={toggle("parameters")}>
        <ParametersSection params={artifacts.params} sources={artifacts.sources} references={artifacts.references} configured={artifacts.config !== null} />
      </Section>
      <Section id="panel-runs" title={t.sections.runs} count={artifacts.runs.length} open={open.runs} onToggle={toggle("runs")}>
        <RunsSection runs={artifacts.runs} onChartView={onChartView} view={practice?.view} />
      </Section>
      <Section id="panel-report" title={t.sections.report} open={open.report} onToggle={toggle("report")}>
        {practice ? practice.report : <ReportSection report={artifacts.report} onExport={onExport} preferredFormat={preferredFormat} />}
      </Section>
      <Section id="panel-activity" title={t.sections.activity} count={artifacts.activity.length} open={open.activity} onToggle={toggle("activity")}>
        <ActivitySection items={artifacts.activity} />
      </Section>
    </div>
  );
}
