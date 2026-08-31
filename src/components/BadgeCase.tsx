"use client";

import { useEffect, useRef } from "react";
import type { BadgeTier } from "./StageCleared";
import { formatDuration } from "@/lib/time";

interface TierInfo {
  tier: Exclude<BadgeTier, 0>;
  name: string;
  medal: string;
  criteria: string;
  /** Unlocked-state border/background wash, one per medal color. */
  ring: string;
  /** Unlocked-state name/medal text color. */
  text: string;
}

const TIERS: readonly TierInfo[] = [
  {
    tier: 1,
    name: "Bronze",
    medal: "🥉",
    criteria: "Complete all three regions.",
    ring: "border-orange-400/60 bg-orange-400/10",
    text: "text-orange-300",
  },
  {
    tier: 2,
    name: "Silver",
    medal: "🥈",
    criteria:
      "Complete a run without ever using an inventory item — no Hints, Time Boosts, or Skip Tokens spent.",
    ring: "border-slate-300/60 bg-slate-300/10",
    text: "text-slate-200",
  },
  {
    tier: 3,
    name: "Gold",
    medal: "🥇",
    criteria: "Complete flawlessly — no wrong answers and no timeouts, start to finish.",
    ring: "border-yellow-300/60 bg-yellow-300/10",
    text: "text-yellow-300",
  },
];

/**
 * The trophy/badge-case screen: shows all three badge tiers, each clearly
 * locked (grayed medal, criteria text visible so the player knows what to aim
 * for) or unlocked (colored medal, "Earned" tag), driven purely by the
 * `bestTier` prop.
 *
 * Reachable at any time from a toolbar button (wired up separately in
 * GameCanvas.tsx) and safe to view mid-run -- it neither reads engine state
 * nor suspends anything itself. Self-contained: the only coupling to the rest
 * of the app is the `BadgeTier` type, re-used from StageCleared (which
 * re-exports it from `src/game/progress.ts`, this codebase's single source
 * of truth for the 0/1/2/3 = none/Bronze/Silver/Gold convention) so every
 * component that shows a tier agrees on the same shape.
 *
 * Unlock is ordinal against the single persisted `bestTier` number -- i.e.
 * "tier N is unlocked iff bestTier >= N" -- matching how the design spec
 * persists it ("the HIGHEST tier ever achieved"), not by re-deriving each
 * tier's own criteria from run history. A run that reached Gold without
 * meeting Silver's separate "no items used" condition still raises the
 * stored number to 3, so Silver correctly shows unlocked here too.
 */
export default function BadgeCase({
  bestTier,
  bestTimeMs,
  onClose,
}: {
  /** Highest badge tier ever achieved, persisted across sessions: 0=none, 1=Bronze, 2=Silver, 3=Gold. */
  bestTier: BadgeTier;
  /**
   * Fastest finish ever recorded, in ms, persisted across sessions
   * (src/game/progress.ts). Null if no non-cheated run has finished yet.
   * Optional, defaulting to omitted, so a caller not wired up to it still
   * renders exactly as before.
   */
  bestTimeMs?: number | null;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  // On the window, not the dialog: matches every other modal in this game
  // (QuestionModal, CheatModal, StageCleared has none but follows the same
  // house style) so Escape closes this even if focus has left the button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      // z-40: strictly above every modal already stacked in GameCanvas
      // (QuestionModal z-10, StageCleared/TitleScreen z-20, CheatModal z-30),
      // so opening the badge case from the toolbar always lands on top
      // instead of colliding with whichever of those is also mounted.
      className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-background/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="badge-case-title"
    >
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-2xl">
        <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Trophy Room</div>
        <h2 id="badge-case-title" className="text-lg font-semibold text-accent mb-1">
          Badge Case
        </h2>
        <p className="text-sm text-muted mb-4">
          {bestTier === 0
            ? "No badge earned yet. Finish all three regions to claim your first."
            : `Best earned so far: ${TIERS[bestTier - 1].name}.`}
        </p>

        {bestTimeMs != null && (
          <div className="mb-4 rounded-md border border-border bg-background/50 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted">Fastest finish</div>
            <div className="text-sm font-semibold tabular-nums text-accent">
              {formatDuration(bestTimeMs)}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 mb-4">
          {TIERS.map((info) => {
            const unlocked = bestTier >= info.tier;
            return (
              <div
                key={info.tier}
                className={`rounded-md border p-3 transition-colors ${
                  unlocked ? info.ring : "border-border bg-background/50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl ${
                      unlocked ? "" : "grayscale opacity-30"
                    }`}
                    aria-hidden="true"
                  >
                    {info.medal}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-semibold ${unlocked ? info.text : "text-muted"}`}
                      >
                        {info.name}
                      </span>
                      {unlocked ? (
                        <span className="rounded-full bg-accent-dim/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">
                          Earned
                        </span>
                      ) : (
                        <span
                          className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted"
                          title="Locked"
                        >
                          🔒 Locked
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{info.criteria}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="w-full rounded-md bg-accent px-3 py-2 text-sm font-semibold text-background"
        >
          Close
        </button>
      </div>
    </div>
  );
}
