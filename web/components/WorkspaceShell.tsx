"use client";

import { useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { useTexts } from "@/components/i18n/TextsContext";
import { BOUNDS, dragWidth, nudgeWidth, type Layout, type Side } from "@/lib/client/layout";

type Props = {
  header: ReactNode;
  sidebar: ReactNode;
  panel: ReactNode;
  children: ReactNode;
  drawerOpen: boolean;
  sheetOpen: boolean;
  onClose: () => void;
  /** The middle column, which scrolls on its own. */
  columnRef: RefObject<HTMLElement | null>;
  /** Which side columns are open on wide screens, and how wide. */
  layout: Layout;
  onResize: (side: Side, width: number) => void;
};

// Each column that scrolls is positioned (manual testing, 2026-12-09): a label for screen readers inside it (sr-only, which is
// position: absolute) then stays in the column. Left static, such a label far down a long Dashboard was laid out against the
// row and made the whole page scroll into blank space; the shell clips, too, so the page itself cannot scroll (clip, not hidden:
// a clipped box is not a scroll container, so focus cannot scroll it to somewhere with no scrollbar to come back by).
const DRAWER = "absolute inset-y-0 left-0 z-20 w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-line bg-paper xl:relative xl:z-auto xl:w-(--column) xl:max-w-none";
const SHEET = "absolute inset-y-0 right-0 z-20 w-96 max-w-[92vw] flex-col overflow-y-auto border-l border-line bg-paper lg:relative lg:z-auto lg:w-(--column) lg:max-w-[calc(100vw-30rem)]";
const HANDLE_BASE = "hidden w-1.5 shrink-0 cursor-col-resize hover:bg-accent-wash focus-visible:bg-accent-wash focus-visible:outline-none";
/** Each handle appears where its column does. */
const HANDLE: Record<Side, string> = { left: `${HANDLE_BASE} xl:block`, right: `${HANDLE_BASE} lg:block` };

type HandleProps = {
  side: Side;
  width: number;
  label: string;
  /** Every pointer move while dragging: the shell shows the width without committing it. */
  onDrag: (side: Side, width: number) => void;
  /** The release, and every key press: the width is committed. */
  onDrop: (side: Side, width: number) => void;
};

/** A focusable splitter between a side column and the middle: drag it, or press the arrow keys, Home, or End. */
function Handle({ side, width, label, onDrag, onDrop }: HandleProps) {
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    const startX = event.clientX;
    const startWidth = width;
    let latest = width;
    const move = (pointer: globalThis.PointerEvent) => {
      latest = dragWidth(side, startWidth, startX, pointer.clientX);
      onDrag(side, latest);
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
      onDrop(side, latest);
    };
    target.setPointerCapture(event.pointerId);
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
    event.preventDefault();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = nudgeWidth(side, width, event.key);
    if (next === null) return;
    event.preventDefault();
    onDrop(side, next);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={BOUNDS[side].min}
      aria-valuemax={BOUNDS[side].max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={HANDLE[side]}
    />
  );
}

/**
 * The Dashboard is a column from lg and the conversation list from xl, each
 * collapsible and resizable; below that each is an overlay with a backdrop,
 * closed by Escape or a press outside.
 */
export function WorkspaceShell({ header, sidebar, panel, children, drawerOpen, sheetOpen, onClose, columnRef, layout, onResize }: Props) {
  const t = useTexts();
  const overlay = drawerOpen || sheetOpen;
  // A drag in progress lives here, not in the store: the shell re-renders, but the columns' elements are the same, so the conversation does not.
  const [dragging, setDragging] = useState<{ side: Side; width: number } | null>(null);

  useEffect(() => {
    if (!overlay) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlay, onClose]);

  const widthOf = (side: Side) => (dragging?.side === side ? dragging.width : layout[side].width);
  const onDrag = (side: Side, width: number) => setDragging({ side, width });
  const onDrop = (side: Side, width: number) => {
    setDragging(null);
    onResize(side, width);
  };
  const leftStyle = { "--column": `${widthOf("left")}px` } as CSSProperties;
  const rightStyle = { "--column": `${widthOf("right")}px` } as CSSProperties;

  return (
    <div className="flex h-dvh flex-col overflow-clip">
      {header}
      <div className="relative flex min-h-0 flex-1">
        <aside aria-label={t.header.conversations} data-tutorial="column-list" style={leftStyle} className={`${drawerOpen ? "flex" : "hidden"} ${layout.left.open ? "xl:flex" : "xl:hidden"} ${DRAWER}`}>
          {sidebar}
        </aside>
        {layout.left.open && <Handle side="left" width={widthOf("left")} label={t.chat.shell.resizeConversations} onDrag={onDrag} onDrop={onDrop} />}
        <main ref={columnRef} data-tutorial="column-conversation" className="relative flex min-w-0 flex-1 flex-col overflow-y-auto">
          {children}
        </main>
        {layout.right.open && <Handle side="right" width={widthOf("right")} label={t.chat.shell.resizeDashboard} onDrag={onDrag} onDrop={onDrop} />}
        <aside aria-label={t.header.dashboard} data-tutorial="column-dashboard" style={rightStyle} className={`${sheetOpen ? "flex" : "hidden"} ${layout.right.open ? "lg:flex" : "lg:hidden"} ${SHEET}`}>
          {panel}
        </aside>
        {overlay && <button type="button" aria-label={t.common.close} onClick={onClose} className={`absolute inset-0 z-10 bg-ink/20 ${drawerOpen ? "xl:hidden" : "lg:hidden"}`} />}
      </div>
    </div>
  );
}
