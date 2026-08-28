/**
 * Badge/trophy persistence: the single highest tier the player has ever
 * earned, kept in localStorage across browser sessions.
 *
 * Everything else the timed-quiz feature tracks (inventory, the open
 * question's timer, the current run's flawless flag) lives in engine
 * instance state and is intentionally lost on a hard reload, exactly like the
 * existing score/streak/hints-remaining state already is -- only the
 * best-ever badge tier is meant to outlive the tab. This module owns that one
 * value and nothing else.
 *
 * Follows the exact pattern already used for audio mute in src/game/audio.ts:
 * a namespaced key, an SSR-safe `typeof window === "undefined"` guard, and a
 * try/catch around every access since private-mode Safari throws on
 * localStorage rather than merely no-op'ing. React-free, per AGENTS.md's rule
 * that src/game/ stays that way.
 */

/** 0 = none, 1 = Bronze, 2 = Silver, 3 = Gold. */
export type BadgeTier = 0 | 1 | 2 | 3;

const STORAGE_KEY = "crossword-adventure:badge-tier";

const isBadgeTier = (n: number): n is BadgeTier => n === 0 || n === 1 || n === 2 || n === 3;

/** Read the persisted best-ever badge tier. Safe to call during SSR. */
export function storedBadgeTier(): BadgeTier {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return 0;
    const n = Number(raw);
    return isBadgeTier(n) ? n : 0;
  } catch {
    // Private-mode Safari throws on localStorage access. Silence is not worth
    // taking the game down for.
    return 0;
  }
}

/**
 * Record a tier just earned. Never downgrades what is already stored -- a
 * Bronze run played after a Gold one must not erase the Gold.
 *
 * @returns the resulting best-ever tier (what is now persisted, or would be
 * were storage available).
 */
export function recordBadgeTier(tier: BadgeTier): BadgeTier {
  const best = Math.max(storedBadgeTier(), tier) as BadgeTier;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(best));
    } catch {
      // Preference simply will not persist; not worth surfacing.
    }
  }
  return best;
}
