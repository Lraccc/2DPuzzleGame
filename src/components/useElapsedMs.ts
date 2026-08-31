"use client";

import { useEffect, useState } from "react";

/** Stable fallback so a caller that has not wired up `getElapsedMs` yet still renders inertly at 0. */
const zeroElapsedMs = () => 0;

/**
 * Polls `getElapsedMs` on a light interval and returns the latest value, for
 * any on-screen clock display -- the HUD's "Time" stat and the on-canvas
 * timer badge both use this. A whole-second clock does not need a consumer
 * re-rendering every time something else in the snapshot changes, and does
 * not need the question countdown's rAF smoothness either, so a plain
 * interval is enough. Same poll-not-push contract as
 * `getQuestionRemainingMs` in QuestionModal: the engine's own tick loop
 * remains the sole authority on elapsed time, this only ever renders it.
 */
export function useElapsedMs(getElapsedMs: () => number = zeroElapsedMs): number {
  const [ms, setMs] = useState(getElapsedMs);

  useEffect(() => {
    const id = setInterval(() => setMs(getElapsedMs()), 250);
    return () => clearInterval(id);
  }, [getElapsedMs]);

  return ms;
}
