"use client";

import { Fragment, useState } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { diseaseName, formatQuantity, formatRange, parameterLabel } from "@/lib/client/format";
import { referenceButtonLabel } from "@/lib/client/references";
import { entryOf } from "@/lib/records";
import type { DiseasePayload } from "@/lib/tools/types";
import { ReferenceList } from "./ReferenceList";

const COUNT = "rounded-full border border-line px-2 py-0.5 text-xs font-medium text-accent hover:border-accent hover:bg-accent-wash";

type Props = {
  disease: DiseasePayload;
  onReferencesOpen?: (parameter: string) => void;
  /** False on the public share page, where the references route is out of reach. */
  references?: boolean;
  /** Follow-up spec 9.2: sends the message that applies one estimate; absent on the share page. */
  onUseReference?: (message: string) => void;
  /** A reply is streaming. */
  busy?: boolean;
};

/** The literature parameters behind the disease, each with its references a press away. The top of the Data section. */
export function LiteratureTable({ disease, onReferencesOpen, references = true, onUseReference, busy }: Props) {
  const texts = useTexts();
  const t = texts.data.literature;
  const [open, setOpen] = useState<string | null>(null);

  function toggle(parameter: string) {
    const next = open === parameter ? null : parameter;
    setOpen(next);
    if (next) onReferencesOpen?.(parameter);
  }

  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold tracking-wide text-ink-faint uppercase">{t.heading(diseaseName(texts, disease.canonical_name, disease.display_name))}</h4>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-ink-faint">
            <th className="py-1 pr-2 font-medium">{t.columns.parameter}</th>
            <th className="py-1 pr-2 font-medium">{t.columns.typical}</th>
            <th className="py-1 pr-2 font-medium">{t.columns.range}</th>
            <th className="py-1 font-medium">{t.columns.references}</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(disease.parameters).map(([name, p]) => {
            // a parameter whose values are settled ("ok") says nothing; a status the catalogue does not name is shown by its code
            const status = entryOf<string>(t.status, p.status);
            const label = referenceButtonLabel(texts, p);
            return (
            <Fragment key={name}>
              <tr className="border-t border-line">
                <td className="py-1 pr-2">{parameterLabel(texts, name)}</td>
                <td className="py-1 pr-2 font-mono">{p.typical !== undefined ? formatQuantity(texts, p.typical, p.unit) : "—"}</td>
                <td className="py-1 pr-2 font-mono">{p.min !== undefined && p.max !== undefined ? formatRange(texts, p.min, p.max, p.unit) : "—"}</td>
                <td className="py-1 text-ink-soft">
                  {p.status === "ok" ? "" : (status ?? p.status)}
                  {references && label && (
                    <button type="button" aria-expanded={open === name} aria-controls={`refs-${name}`} onClick={() => toggle(name)} className={`${status ? "ml-1 " : ""}${COUNT}`}>
                      {label}
                    </button>
                  )}
                </td>
              </tr>
              {open === name && (
                <tr>
                  <td colSpan={4} id={`refs-${name}`} className="pb-2 pl-2">
                    <ReferenceList key={disease.canonical_name} diseaseKey={disease.canonical_name} parameter={name} unit={p.unit} onUse={onUseReference} busy={busy} />
                  </td>
                </tr>
              )}
            </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
