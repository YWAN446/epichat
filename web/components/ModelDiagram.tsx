"use client";

import { useId, type ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { placed } from "@/components/i18n/placed";
import { useEnglish } from "@/components/i18n/useEnglish";
import { NODE, flowWords, isBackgroundDeath, labelAnchor, layoutDiagram } from "@/lib/client/diagram";
import type { ModelDiagram as Diagram } from "@/lib/sim/client";

/** The model's states and transitions, as Starsim's own diagram gives them: boxes top to bottom, an arrow per transition (dashed: transmission), and under it each transition's rate or duration in Starsim's words. */
export function ModelDiagram({ diagram }: { diagram: Diagram }) {
  const id = useId();
  const texts = useTexts();
  const english = useEnglish();
  const d = texts.charts.diagram;
  const layout = layoutDiagram(texts, diagram);
  // a state or an arrow the catalogue has no words for is shown by Starsim's own name, which is English
  const own = (starsim: boolean) => (starsim ? english : {});
  const kept = (text: string, starsim: boolean): ReactNode => (starsim && english.lang ? <span {...english}>{text}</span> : text);
  return (
    <figure>
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="w-full" style={{ maxWidth: layout.width * 1.15 }} role="img" aria-label={d.statesLabel(texts.quantities.names(layout.nodes.map((node) => node.label)))}>
        <defs>
          <marker id={`${id}arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="var(--color-ink-soft)" />
          </marker>
        </defs>
        {layout.flows.map((flow, i) => (
          <path key={i} data-flow={`${flow.from}>${flow.to ?? "death"}`} d={flow.d} fill="none" stroke="var(--color-ink-soft)" strokeWidth={1.2} strokeDasharray={flow.transmission ? "5 3" : undefined} markerEnd={`url(#${id}arrow)`} />
        ))}
        {layout.nodes.map((node) => (
          <g key={node.id} data-state={node.id}>
            <rect x={node.x - NODE.w / 2} y={node.y - NODE.h / 2} width={NODE.w} height={NODE.h} rx={8} fill="var(--color-surface)" stroke="var(--color-ink-soft)" />
            <text x={node.x} y={node.y + 4} textAnchor="middle" fontSize={11.5} fill="var(--color-ink)" {...own(node.starsim)}>
              {node.label}
            </text>
          </g>
        ))}
        {layout.flows.map((flow, i) => (
          <text key={i} x={flow.lx} y={flow.ly} textAnchor={labelAnchor(flow, layout.width)} fontSize={10} fill="var(--color-ink-soft)" stroke="var(--color-paper)" strokeWidth={3} paintOrder="stroke" {...own(flow.starsim)}>
            {flow.label}
          </text>
        ))}
      </svg>
      <figcaption className="mt-1 text-xs text-ink-soft">
        {diagram.flows.some(isBackgroundDeath) ? d.captionWithBackground : d.caption}
        <details className="mt-1">
          <summary className="cursor-pointer">{d.rates}</summary>
          <ul className="mt-1 space-y-0.5">
            {diagram.flows.map((flow, i) => {
              const words = flowWords(texts, flow);
              // the rate or duration is Starsim's own English
              return (
                <li key={i}>
                  {placed(
                    d.transition,
                    kept(words.name, words.starsim.name),
                    kept(words.from, words.starsim.from),
                    kept(words.to, words.starsim.to),
                    <span className="font-mono" {...english}>
                      {flow.detail}
                    </span>,
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      </figcaption>
    </figure>
  );
}
