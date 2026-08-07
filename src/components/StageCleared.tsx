"use client";

import { EXIT_DIRECTION } from "@/game/levels";
import type { StageStatus } from "@/game/engine";

/** Shown the moment the last word of a region falls and its door swings open. */
export default function StageCleared({
  stage,
  score,
  bestStreak,
  isFinal,
  cheated,
  onDismiss,
}: {
  stage: StageStatus;
  score: number;
  bestStreak: number;
  isFinal: boolean;
  /** The run reached here on the cheat, so it cannot claim the words were solved. */
  cheated: boolean;
  onDismiss: () => void;
}) {
  const direction = EXIT_DIRECTION[stage.id];

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-background/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-cleared-title"
    >
      <div className="w-full max-w-sm rounded-lg border border-accent-dim bg-surface p-5 text-center shadow-2xl">
        <div className="text-[11px] uppercase tracking-wider text-muted mb-1">
          {isFinal ? "The princess is free" : `Region ${stage.id} complete`}
        </div>
        <h2 id="stage-cleared-title" className="text-lg font-semibold text-accent mb-2">
          {stage.name}
        </h2>
        <p className="text-sm text-muted mb-4">
          {cheated
            ? `You walked through the walls and reached her — ${stage.solved} of ${stage.total} words actually solved. She is not going to ask how you got here.`
            : isFinal
              ? `All ${stage.total} words solved, and nothing on the map is left sealed. The vines fall away — she is waiting at the end of the last corridor.`
              : `All ${stage.total} words solved. The way ${direction} has opened.`}
        </p>

        <div className="grid grid-cols-2 gap-2 mb-4 text-left">
          <div className="rounded-md border border-border bg-background/50 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted">Score</div>
            <div className="text-sm font-medium tabular-nums">{score.toLocaleString()}</div>
          </div>
          <div className="rounded-md border border-border bg-background/50 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted">Best streak</div>
            <div className="text-sm font-medium tabular-nums">{bestStreak}</div>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          onClick={onDismiss}
          className="w-full rounded-md bg-accent px-3 py-2 text-sm font-semibold text-background"
        >
          {isFinal ? "Go to her" : "Continue"}
        </button>
      </div>
    </div>
  );
}
