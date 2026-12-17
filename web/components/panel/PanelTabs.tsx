"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { useTexts } from "@/components/i18n/TextsContext";

export type PanelTab = "details" | "profile";

const ORDER: PanelTab[] = ["details", "profile"];

type TabProps = { id: PanelTab; selected: boolean; onSelect: (id: PanelTab) => void; setRef: (id: PanelTab, element: HTMLButtonElement | null) => void; children: ReactNode };

function Tab({ id, selected, onSelect, setRef, children }: TabProps) {
  return (
    <button
      ref={(element) => setRef(id, element)}
      type="button"
      role="tab"
      id={`tab-${id}`}
      aria-selected={selected}
      aria-controls={`panel-${id}`}
      tabIndex={selected ? 0 : -1}
      onClick={() => onSelect(id)}
      className={`-mb-px px-3 py-2 text-sm font-semibold ${selected ? "border-b-2 border-accent text-ink" : "text-ink-soft hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

type Props = {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  details: ReactNode;
  profile: ReactNode;
};

/** The Dashboard's two tabs (profile spec, section 11): a real tab list, the arrow keys moving the selection. */
export function PanelTabs({ tab, onTab, details, profile }: Props) {
  const texts = useTexts();
  const buttons = useRef<Record<PanelTab, HTMLButtonElement | null>>({ details: null, profile: null });
  const setRef = (id: PanelTab, element: HTMLButtonElement | null) => {
    buttons.current[id] = element;
  };

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = ORDER.indexOf(tab);
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % ORDER.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + ORDER.length) % ORDER.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = ORDER.length - 1;
    if (next === null) return;
    event.preventDefault();
    const id = ORDER[next];
    onTab(id);
    buttons.current[id]?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label={texts.header.dashboard} onKeyDown={onKeyDown} className="flex shrink-0 border-b border-line px-2 pt-1">
        {ORDER.map((id) => (
          <Tab key={id} id={id} selected={tab === id} onSelect={onTab} setRef={setRef}>
            {texts.dashboard.tabs[id]}
          </Tab>
        ))}
      </div>
      {/* Both panels stay mounted: a half-edited profile and the This conversation sections survive a tab switch. */}
      <div role="tabpanel" id="panel-details" aria-labelledby="tab-details" hidden={tab !== "details"} className="min-h-0 flex-1">
        {details}
      </div>
      <div role="tabpanel" id="panel-profile" aria-labelledby="tab-profile" hidden={tab !== "profile"} className="min-h-0 flex-1">
        {profile}
      </div>
    </div>
  );
}
