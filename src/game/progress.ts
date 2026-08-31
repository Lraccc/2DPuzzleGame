/**
 * Cross-session persistence for the two "best ever" records: the highest
 * badge tier and the fastest finish, both kept in localStorage.
 *
 * Everything else the timed-quiz feature tracks (inventory, the open
 * question's timer, the current run's flawless flag, the current run's
 * elapsed clock) lives in engine instance state and is intentionally lost on
 * a hard reload, exactly like the existing score/streak/hints-remaining state
 * already is -- only these two best-ever values are meant to outlive the tab.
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

const TIME_STORAGE_KEY = "crossword-adventure:best-time-ms";

/** Read the persisted fastest completion time in ms, or null if none is recorded yet. Safe to call during SSR. */
export function storedBestTimeMs(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TIME_STORAGE_KEY);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    // Private-mode Safari throws on localStorage access. Silence is not worth
    // taking the game down for.
    return null;
  }
}

/**
 * Record a finish time just earned. Never raises what is already stored -- a
 * slow run played after a fast one must not erase the fast one. Lower always
 * wins, the opposite comparison from `recordBadgeTier`'s `Math.max`.
 *
 * @returns the resulting best-ever time (what is now persisted, or would be
 * were storage available).
 */
export function recordBestTime(ms: number): number {
  const previous = storedBestTimeMs();
  const best = previous === null ? ms : Math.min(previous, ms);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TIME_STORAGE_KEY, String(best));
    } catch {
      // Preference simply will not persist; not worth surfacing.
    }
  }
  return best;
}
