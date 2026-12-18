"use client";

import { useEffect, useState, type ReactNode } from "react";
import { placed } from "@/components/i18n/placed";
import { useTexts } from "@/components/i18n/TextsContext";
import { useEnglish } from "@/components/i18n/useEnglish";
import { diseaseNameInText } from "@/lib/client/format";
import { loadReferences, referenceDetail, referenceHref, referenceMessage, referenceUsable, type DetailPart, type DiseaseReferences, type ParameterReferences } from "@/lib/client/references";

type Use = {
  /** Follow-up spec 9.2: sends the message that applies an estimate; absent where nothing can be applied (the share page). */
  onUse?: (message: string) => void;
  /** A reply is streaming: the buttons wait. */
  busy?: boolean;
};
type Props = { diseaseKey: string; parameter: string; unit?: string } & Use;

const LINK = "underline underline-offset-2 hover:text-accent";
const USE = "mt-0.5 rounded-full border border-line px-2 py-0.5 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash disabled:opacity-50";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * The line under a study, its parts joined by " · ". On an English page it is one text, as it always was; on another, the
 * study's own words are marked English and the page's words between them are one text each.
 */
function detailLine(parts: DetailPart[], english: { lang?: string }): ReactNode {
  if (!english.lang) return parts.map((part) => part.text).join(" · ");
  const nodes: ReactNode[] = [];
  let words = "";
  parts.forEach((part, index) => {
    if (index > 0) words += " · ";
    if (!part.english) {
      words += part.text;
      return;
    }
    if (words) nodes.push(words);
    words = "";
    nodes.push(
      <span key={index} {...english}>
        {part.text}
      </span>,
    );
  });
  if (words) nodes.push(words);
  return nodes;
}

/**
 * The loaded references of one parameter: the consensus source, then the numbered estimates, each with a "Use this value" button
 * when it is one number and something can be applied. A study's title and notes stay as published; the message a button sends
 * is in the page's language, the study's title in it as published (referenceMessage).
 */
export function ReferenceItems({ param, parameter, unit, disease, onUse, busy }: { param: ParameterReferences; parameter: string; unit?: string; /** The name of the disease whose list this is, as a sentence of the page writes it. */ disease?: string } & Use) {
  const texts = useTexts();
  const english = useEnglish();
  const r = texts.data.references;
  return (
    <div className="space-y-1.5 text-xs">
      {param.source && (
        <p className="text-ink-faint">
          {placed(
            r.consensusFrom,
            <a href={param.source} target="_blank" rel="noreferrer" className={`${LINK} text-ink`}>
              {hostOf(param.source)}
            </a>,
          )}
        </p>
      )}
      {param.estimates.length > 0 && (
        <ol className="list-decimal space-y-1 pl-4">
          {param.estimates.map((ref, index) => {
            const href = referenceHref(ref);
            const parts = referenceDetail(texts, ref, unit);
            return (
              <li key={index}>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className={LINK} {...english}>
                    {ref.title}
                  </a>
                ) : english.lang ? (
                  <span {...english}>{ref.title}</span>
                ) : (
                  ref.title
                )}
                {parts.length > 0 && <span className="block text-ink-faint">{detailLine(parts, english)}</span>}
                {ref.notes && <span {...english} className="block text-ink-faint">{ref.notes}</span>}
                {onUse && referenceUsable(ref) && (
                  <button type="button" disabled={busy} onClick={() => onUse(referenceMessage(texts, parameter, index + 1, ref, unit, disease))} className={USE}>
                    {r.use}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** The consensus source first, then every literature estimate behind one parameter, each linked to its paper. Mount with a key per disease. */
export function ReferenceList({ diseaseKey, parameter, unit, onUse, busy }: Props) {
  const texts = useTexts();
  const r = texts.data.references;
  const [refs, setRefs] = useState<DiseaseReferences | null | "loading">("loading");

  useEffect(() => {
    let active = true;
    void loadReferences(diseaseKey).then((result) => {
      if (active) setRefs(result);
    });
    return () => {
      active = false;
    };
  }, [diseaseKey]);

  if (refs === "loading") return <p className="text-ink-faint">{r.loading}</p>;
  if (!refs) return <p className="text-ink-faint">{r.unavailable}</p>;
  const param = refs.parameters[parameter];
  if (!param || (param.estimates.length === 0 && !param.source)) return <p className="text-ink-faint">{r.none}</p>;

  return <ReferenceItems param={param} parameter={parameter} unit={unit} disease={diseaseNameInText(texts, diseaseKey, refs.display_name)} onUse={onUse} busy={busy} />;
}
