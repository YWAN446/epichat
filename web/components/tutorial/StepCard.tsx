import { useId, type CSSProperties, type Ref } from "react";
import { TUTORIAL_LAST_STEP } from "@/lib/enums";
import { CARD_WIDTH } from "@/lib/tutorial/spotlight";

export type StepCardProps = {
  step: number;
  text: string;
  /** Skip step: does the step for the participant. Absent on the first and last cards. */
  onSkip?: () => void;
  onEnd: () => void;
  /** The way out's wording; "End tutorial" unless the card says otherwise. */
  endLabel?: string;
  /** The card's own button: Start, Next when a target cannot be found, Start my own conversation. */
  primary?: { label: string; onPress: () => void };
};

/** The card's own button labels. */
export const END_LABEL = "End tutorial";
export const SKIP_STEP_LABEL = "Skip step";
export const NEXT_LABEL = "Next";

const OUTLINE = "rounded-full border border-accent px-3 py-1 text-xs font-semibold text-accent hover:bg-accent-wash";
const WAY_OUT = "rounded-full px-2.5 py-1 text-xs font-medium text-accent underline-offset-2 hover:text-accent-deep hover:underline";

/** One tutorial card: a coloured band with the step count, what to do, and always a way out. */
export function StepCard({ step, text, onSkip, onEnd, endLabel = END_LABEL, primary, style, cardRef }: StepCardProps & { style?: CSSProperties; cardRef?: Ref<HTMLDivElement> }) {
  const textId = useId();
  const band = step === 0 ? "Practice run" : step < TUTORIAL_LAST_STEP ? `Step ${step} of ${TUTORIAL_LAST_STEP}` : "Finished";
  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Tutorial"
      aria-describedby={textId}
      tabIndex={-1}
      style={{ width: CARD_WIDTH, maxWidth: "calc(100vw - 16px)", ...style }}
      className="fixed z-50 overflow-hidden rounded-xl border-2 border-accent bg-surface text-sm shadow-xl focus:outline-none"
    >
      <p className="bg-accent px-4 py-1.5 text-xs font-semibold tracking-wide text-white uppercase">{band}</p>
      <p id={textId} aria-live="polite" className="px-4 pt-3 text-ink">
        {text}
      </p>
      <div className="flex flex-wrap items-center gap-1 px-4 pt-3 pb-4">
        {primary && (
          <button type="button" onClick={primary.onPress} className="mr-1 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-white hover:bg-accent-deep">
            {primary.label}
          </button>
        )}
        {onSkip && (
          <button type="button" onClick={onSkip} className={OUTLINE}>
            {SKIP_STEP_LABEL}
          </button>
        )}
        <button type="button" onClick={onEnd} className={WAY_OUT}>
          {endLabel}
        </button>
      </div>
    </div>
  );
}
