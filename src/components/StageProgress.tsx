"use client";

import type { StageStatus } from "@/game/engine";

/**
 * Replaces the old free-for-all level picker.
 *
 * The three regions are joined by carved passages now, so this is a progress
 * readout first and a convenience second: a stage you have already opened can
 * be jumped back to, but a sealed one cannot be skipped into.
 */
export default function StageProgress({
  stages,
  current,
  onWarp,
  disabled,
}: {
  stages: StageStatus[];
  current: number;
  onWarp: (levelId: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {stages.map((stage, i) => (
        <div key={stage.id} className="flex items-center gap-2">
          {i > 0 && (
            <span className={stage.unlocked ? "text-accent" : "text-border"} aria-hidden>
              →
            </span>
          )}
          <button
            type="button"
            disabled={disabled || !stage.unlocked}
            onClick={() => onWarp(stage.id)}
            title={
              stage.unlocked
                ? `Return to ${stage.name}`
                : `Sealed — finish the previous region first`
            }
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
              !stage.unlocked
                ? "border-border/60 text-border"
                : current === stage.id
                  ? "border-accent text-accent bg-accent-dim/30"
                  : "border-border text-muted hover:text-foreground hover:border-muted"
            }`}
          >
            <span className="mr-1.5" aria-hidden>
              {stage.complete ? "✔" : stage.unlocked ? "◆" : "🔒"}
            </span>
            {stage.name}
            <span className="ml-1.5 tabular-nums opacity-70">
              {stage.solved}/{stage.total}
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}
