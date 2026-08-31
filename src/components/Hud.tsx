"use client";

import { LEVELS } from "@/game/levels";
import type { GameSnapshot, WordStatus } from "@/game/engine";
import { formatDuration } from "@/lib/time";
import { useElapsedMs } from "./useElapsedMs";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-background/50 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="text-sm font-medium tabular-nums">{value}</div>
    </div>
  );
}

/** The live "Time" stat -- see `useElapsedMs` for the polling contract. */
function RunTimer({ getElapsedMs }: { getElapsedMs: () => number }) {
  const ms = useElapsedMs(getElapsedMs);
  return <Stat label="Time" value={formatDuration(ms)} />;
}

/** Stable fallback for `getElapsedMs`, same reasoning as `noRemainingMs` in QuestionModal.tsx. */
const zeroElapsedMs = () => 0;

/**
 * Three states, because solving and uncovering are separate steps: answering
 * the question unlocks a word, but its letters only appear as you walk them.
 */
function WordChip({ word }: { word: WordStatus }) {
  if (word.found) {
    return (
      <span
        className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-accent-dim text-accent"
        title="Uncovered"
      >
        {word.text}
      </span>
    );
  }
  if (word.solved) {
    return (
      <span
        className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-accent-dim text-accent/70"
        title="Solved — walk the tiles to uncover it"
      >
        {word.text}
      </span>
    );
  }
  return (
    <span
      className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-border/60 text-muted"
      title={`Not solved — ${word.length} letters`}
    >
      {"?".repeat(Math.min(word.length, 12))}
    </span>
  );
}

/**
 * Inventory counts for the timed-quiz reward system (speed-bonus earns /
 * Gift Box grants these; QuestionModal spends them). Separate from
 * `hintsSpent` above, which tracks the pre-existing per-word hint budget.
 *
 * Plain, optional props rather than being read straight off `snapshot`
 * inside this component, so a caller that has not wired them up (or a test
 * rendering `Hud` in isolation) still compiles and renders inertly at 0.
 * `GameCanvas` sources the real counts from `snapshot.inventoryHints` /
 * `inventoryTimeBoosts` / `inventorySkipTokens`.
 */
export interface HudInventoryProps {
  /** Count of unused Hint items in inventory (earned via speed bonus / Gift Box). */
  inventoryHints?: number;
  /** Count of unused Time Boost items in inventory (+5s each when activated). */
  inventoryTimeBoosts?: number;
  /** Count of unused Skip Token items in inventory. */
  inventorySkipTokens?: number;
}

export default function Hud({
  snapshot,
  inventoryHints = 0,
  inventoryTimeBoosts = 0,
  inventorySkipTokens = 0,
  getElapsedMs = zeroElapsedMs,
}: {
  snapshot: GameSnapshot;
  /**
   * Read (not push) this run's elapsed play time in ms, polled locally by
   * `RunTimer` -- see its doc comment. Optional, defaulting to a stable 0, for
   * the same reason as the inventory props below: a caller that has not wired
   * this up yet still compiles and renders inertly. `GameCanvas` sources the
   * real value from `engine.getElapsedMs()`.
   */
  getElapsedMs?: () => number;
} & HudInventoryProps) {
  const { words, level, levelName, wordsFound, wordsTotal, solvedCount } = snapshot;
  const { objectsRemaining, objectsTotal } = snapshot;
  const cleared = objectsTotal - objectsRemaining;

  return (
    <aside className="w-full lg:w-72 shrink-0 rounded-lg border border-border bg-surface p-4">
      <div className="mb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] uppercase tracking-wider text-muted">
            Region {level} of 3
          </div>
          {/* A cheated run still counts score and words, so say so plainly. */}
          {snapshot.cheat && (
            <span
              className="rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-300"
              title="Every tile is walkable"
            >
              Cheat
            </span>
          )}
        </div>
        <div className="text-base font-semibold text-accent">{levelName}</div>
      </div>

      <div className="rounded-md border border-accent-dim bg-accent-dim/15 px-3 py-2 mb-2">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] uppercase tracking-wider text-muted">Score</span>
          {snapshot.streak > 1 && (
            <span className="text-[11px] font-semibold text-accent">
              {snapshot.streak}× streak
            </span>
          )}
        </div>
        <div className="text-lg font-semibold tabular-nums text-accent">
          {snapshot.score.toLocaleString()}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-2">
        <RunTimer getElapsedMs={getElapsedMs} />
        <Stat
          label="Best time"
          value={snapshot.bestTimeMs != null ? formatDuration(snapshot.bestTimeMs) : "—"}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <Stat label="Solved" value={`${solvedCount}/${wordsTotal}`} />
        <Stat label="Uncovered" value={`${wordsFound}/${wordsTotal}`} />
      </div>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <Stat label="Gates" value={`${cleared}/${objectsTotal}`} />
        <Stat label="Hints used" value={String(snapshot.hintsSpent)} />
      </div>
      <div className="grid grid-cols-3 gap-2 mb-4">
        <Stat label="Hints" value={String(inventoryHints)} />
        <Stat label="Time Boosts" value={String(inventoryTimeBoosts)} />
        <Stat label="Skip Tokens" value={String(inventorySkipTokens)} />
      </div>

      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
        {LEVELS.map((lvl) => {
          const inLevel = words.filter((w) => w.level === lvl.id);
          if (inLevel.length === 0) return null;
          const found = inLevel.filter((w) => w.found).length;
          return (
            <div key={lvl.id}>
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-[11px] uppercase tracking-wider text-muted">
                  {lvl.name}
                </span>
                <span className="text-[11px] tabular-nums text-muted">
                  {found}/{inLevel.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {inLevel.map((w) => (
                  <WordChip key={w.index} word={w} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
