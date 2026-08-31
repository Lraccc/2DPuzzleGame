"use client";

import { useState } from "react";
import { EXIT_DIRECTION } from "@/game/levels";
import type { StageStatus } from "@/game/engine";
import type { BadgeTier } from "@/game/progress";
import { formatDuration } from "@/lib/time";

export type { BadgeTier };

/**
 * The reward the player picks from the Gift Box. Values mirror the
 * `inventoryHints` / `inventoryTimeBoosts` / `inventorySkipTokens` naming
 * already used by `Hud`'s inventory props, and match `GameEngine`'s
 * `InventoryReward` one-for-one, so a choice here maps straight onto the
 * pool `claimGift` grants.
 */
export type RewardChoice = "hints" | "timeBoosts" | "skipTokens";

const GIFT_OPTIONS: ReadonlyArray<{
  choice: RewardChoice;
  letter: string;
  label: string;
  blurb: string;
}> = [
  {
    choice: "hints",
    letter: "A",
    label: "+2 Hints",
    blurb: "Two free letter reveals, on the house — no score penalty.",
  },
  {
    choice: "timeBoosts",
    letter: "B",
    label: "+2 Time Boosts",
    blurb: "Two shots of +5 seconds for the next clock that's running out.",
  },
  {
    choice: "skipTokens",
    letter: "C",
    label: "+1 Skip Token",
    blurb: "One instant clear — no correct answer required.",
  },
];

const BADGE_INFO: Record<BadgeTier, { name: string; blurb: string }> = {
  0: { name: "Unranked", blurb: "Finish all three regions to earn a badge." },
  1: { name: "Bronze", blurb: "All three regions cleared." },
  2: { name: "Silver", blurb: "Cleared without spending a single reward item." },
  3: { name: "Gold", blurb: "Flawless — zero wrong or timed-out answers, start to finish." },
};

/**
 * Shown the moment the last word of a region falls and its door swings open.
 *
 * Doubles as two other screens along the same run, discriminated by the
 * existing `isFinal` prop rather than a new mode flag — it already tells us
 * exactly which of the two occasions this is, since a Gift Box only ever
 * fires on the non-final region clears and a badge only ever fires on the
 * final one:
 *  - Region 1 / region 2 clear (`isFinal` false): if `onClaimGift` is given,
 *    shows the 3-choice Gift Box (pick exactly one of +2 Hints / +2 Time
 *    Boosts / +1 Skip Token) above the Continue button.
 *  - Region 3 / final clear (`isFinal` true): if `runBadgeTier` is given,
 *    shows the badge tier this run earned plus the best-ever tier, above the
 *    "Claim badge" button. The player is already standing with the princess
 *    by the time this fires, so the copy and button read as arrival, not
 *    a trip still ahead.
 * Both additions are optional and inert when omitted, so this still renders
 * exactly as before wherever it isn't (yet) wired up to reward/badge state.
 */
export default function StageCleared({
  stage,
  score,
  bestStreak,
  isFinal,
  cheated,
  onDismiss,
  onClaimGift,
  runBadgeTier,
  bestBadgeTier,
  timeMs,
  bestTimeMs,
}: {
  stage: StageStatus;
  score: number;
  bestStreak: number;
  isFinal: boolean;
  /** The run reached here on the cheat, so it cannot claim the words were solved. */
  cheated: boolean;
  onDismiss: () => void;
  /**
   * Present only on region 1->2 and region 2->3 completion, never on the
   * final one. When given, StageCleared shows the Gift Box picker instead of
   * a bare Continue button; confirming a pick calls this with the chosen
   * reward, then calls `onDismiss()`. Omit to keep the plain Continue button.
   */
  onClaimGift?: (choice: RewardChoice) => void;
  /** Badge tier this playthrough earned. Only shown when `isFinal` is true. */
  runBadgeTier?: BadgeTier;
  /** Highest badge tier ever earned across sessions. Only shown alongside `runBadgeTier`. */
  bestBadgeTier?: BadgeTier;
  /**
   * Elapsed play time at the moment this banner went up (the run clock is
   * frozen for as long as the banner stays open, so this is a plain value,
   * not something that needs to tick on screen). Omit to hide the Time stat
   * entirely, e.g. for a caller not yet wired up to it.
   */
  timeMs?: number | null;
  /** Fastest finish ever recorded. Only shown -- alongside a "New best!" tag when this run matched or beat it -- when `isFinal` is true. */
  bestTimeMs?: number | null;
}) {
  const direction = EXIT_DIRECTION[stage.id];
  const [selected, setSelected] = useState<RewardChoice | null>(null);

  const showGiftBox = !isFinal && onClaimGift != null;
  const showBadge = isFinal && runBadgeTier != null;
  // Cheat guarded explicitly rather than relying on `bestTimeMs` having gone
  // unrecorded for it -- see `finishRun()`'s comment on why a cheated run
  // never gets to set the record.
  const isNewBestTime =
    isFinal && !cheated && timeMs != null && bestTimeMs != null && timeMs <= bestTimeMs;

  const handlePrimaryAction = () => {
    if (showGiftBox && selected) {
      onClaimGift?.(selected);
    }
    onDismiss();
  };

  const primaryDisabled = showGiftBox && !selected;
  const primaryLabel = isFinal
    ? showBadge
      ? "Claim badge"
      : "Finish"
    : showGiftBox
      ? "Claim & continue"
      : "Continue";

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-background/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-cleared-title"
    >
      <div className="w-full max-w-sm rounded-lg border border-accent-dim bg-surface p-5 text-center shadow-2xl">
        <div className="text-[11px] uppercase tracking-wider text-muted mb-1">
          {isFinal ? "The princess is saved" : `Region ${stage.id} complete`}
        </div>
        <h2 id="stage-cleared-title" className="text-lg font-semibold text-accent mb-2">
          {stage.name}
        </h2>
        <p className="text-sm text-muted mb-4">
          {cheated
            ? `You walked through the walls and reached her — ${stage.solved} of ${stage.total} words actually solved. She is not going to ask how you got here.`
            : isFinal
              ? `Congratulations — every word solved, every gate down, and the princess is free. Time to claim your badge.`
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

        {timeMs != null && (
          <div className="mb-4 rounded-md border border-border bg-background/50 px-3 py-2 text-left">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] uppercase tracking-wider text-muted">
                {isFinal ? "Time" : "Time so far"}
              </span>
              {isNewBestTime && (
                <span className="text-[11px] font-semibold text-accent">New best!</span>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium tabular-nums">{formatDuration(timeMs)}</span>
              {isFinal && bestTimeMs != null && (
                <span className="text-xs text-muted">Best {formatDuration(bestTimeMs)}</span>
              )}
            </div>
          </div>
        )}

        {showBadge && runBadgeTier !== undefined && (
          <div className="mb-4 rounded-md border border-accent-dim bg-background/50 p-3 text-left">
            <div className="text-[11px] uppercase tracking-wider text-muted mb-2">
              Badge earned
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted">This run</span>
              <span className="text-sm font-semibold text-accent">
                {BADGE_INFO[runBadgeTier].name}
              </span>
            </div>
            {bestBadgeTier != null && (
              <div className="flex items-center justify-between gap-3 mt-1">
                <span className="text-sm text-muted">Best ever</span>
                <span className="text-sm font-semibold">{BADGE_INFO[bestBadgeTier].name}</span>
              </div>
            )}
            <p className="text-xs text-muted mt-2">{BADGE_INFO[runBadgeTier].blurb}</p>
          </div>
        )}

        {showGiftBox && (
          <div className="mb-4 text-left">
            <div className="text-[11px] uppercase tracking-wider text-muted mb-2">
              Gift box — pick one
            </div>
            <div className="flex flex-col gap-2">
              {GIFT_OPTIONS.map((opt) => {
                const active = selected === opt.choice;
                return (
                  <button
                    key={opt.choice}
                    type="button"
                    onClick={() => setSelected(opt.choice)}
                    aria-pressed={active}
                    className={`rounded-md border px-3 py-2 text-left transition-colors ${
                      active
                        ? "border-accent bg-accent-dim/40"
                        : "border-border bg-background/50 hover:border-accent-dim"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                          active ? "bg-accent text-background" : "bg-border/60 text-muted"
                        }`}
                      >
                        {opt.letter}
                      </span>
                      <span className="text-sm font-medium">{opt.label}</span>
                    </div>
                    <p className="text-xs text-muted mt-1 pl-7">{opt.blurb}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          autoFocus={!showGiftBox}
          onClick={handlePrimaryAction}
          disabled={primaryDisabled}
          className="w-full rounded-md bg-accent px-3 py-2 text-sm font-semibold text-background disabled:opacity-40"
        >
          {primaryLabel}
        </button>
      </div>
    </div>
  );
}
