"use client";

import { useEffect, useRef, useState } from "react";
import { LEVELS } from "@/game/levels";
import type { QuestionPrompt } from "@/game/engine";

/** Below this many milliseconds remaining, the countdown switches to its warning look. */
const TIMER_WARNING_MS = 5000;

/**
 * Stable fallbacks for the props below, so an integration step that hasn't
 * wired them up yet still compiles and renders inertly -- same philosophy as
 * `Hud`'s `inventoryHints = 0` defaults. Module-scope (not inline default
 * parameters) so the identity is stable across renders; an inline arrow
 * default is re-created every render and would restart the polling effect's
 * rAF loop each time.
 */
const noRemainingMs = () => null;
const noop = () => {};

/**
 * The reward a player picks after a fast, correct answer. Values match the
 * plural spelling of `StageCleared`'s `RewardChoice` ("hints" / "timeBoosts")
 * even though skip tokens are Gift-Box-only and have no speed-bonus member
 * here, so the two pick-a-reward vocabularies stay directly comparable.
 */
export type SpeedBonusReward = "hints" | "timeBoosts";

/**
 * Inventory counts this modal can spend from. Optional, defaulting to 0, for
 * the same reason as `Hud`'s `HudInventoryProps`: a caller that renders this
 * modal without wiring them up still compiles and renders inertly.
 * `GameCanvas` sources the real counts from `snapshot.inventoryHints` /
 * `inventoryTimeBoosts` / `inventorySkipTokens`.
 */
export interface QuestionModalInventoryProps {
  inventoryHints?: number;
  inventoryTimeBoosts?: number;
  inventorySkipTokens?: number;
}

/**
 * The answer as crossword blanks. Letters appear here either because their tile
 * is already uncovered on the map -- typically from a word that crosses this one
 * -- or because the player spent a hint.
 */
function Pattern({ pattern }: { pattern: (string | null)[] }) {
  return (
    <div className="flex flex-wrap gap-1 mb-4" aria-label="Known letters">
      {pattern.map((ch, i) => (
        <span
          key={i}
          className={`grid h-7 w-6 place-items-center rounded border font-mono text-sm font-semibold ${
            ch
              ? "border-accent-dim bg-accent-dim/40 text-accent"
              : "border-border bg-background text-muted"
          }`}
        >
          {ch ?? ""}
        </span>
      ))}
    </div>
  );
}

interface CountdownState {
  remainingMs: number | null;
  totalMs: number | null;
}

function initialCountdown(getRemainingMs: () => number | null): CountdownState {
  const remainingMs = getRemainingMs();
  return { remainingMs, totalMs: remainingMs };
}

/**
 * Folds one polled read into a countdown's state, deriving `totalMs` (for
 * sizing a progress bar) without a separate "duration" prop from the parent:
 * the first read of a fresh window is, within a frame, the full duration, so
 * the highest value seen since the last null is a good enough stand-in for
 * "total". Returns `prev` unchanged (same reference) when nothing changed,
 * so an idle poll -- no question timer running, not locked out -- does not
 * cause a render on every frame.
 */
function nextCountdown(prev: CountdownState, remainingMs: number | null): CountdownState {
  if (remainingMs === null) {
    return prev.remainingMs === null ? prev : { remainingMs: null, totalMs: null };
  }
  const totalMs = prev.totalMs === null ? remainingMs : Math.max(prev.totalMs, remainingMs);
  return { remainingMs, totalMs };
}

/** One inventory item's quick-use tile. Disabled at zero, same treatment as the built-in hint. */
function InventoryButton({
  label,
  count,
  title,
  onUse,
}: {
  label: string;
  count: number;
  title: string;
  onUse: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onUse}
      disabled={count <= 0}
      title={title}
      className="flex-1 rounded-md border border-border bg-background/50 px-2 py-1.5 text-left transition-colors hover:border-accent-dim disabled:opacity-40 disabled:hover:border-border"
    >
      <div className="text-[10px] uppercase tracking-wider text-muted">{label}</div>
      <div className="text-sm font-semibold tabular-nums text-accent">{count}</div>
    </button>
  );
}

export default function QuestionModal({
  question,
  onAnswer,
  onHint,
  onDismiss,
  getQuestionRemainingMs = noRemainingMs,
  getLockoutRemainingMs = noRemainingMs,
  inventoryHints = 0,
  inventoryTimeBoosts = 0,
  inventorySkipTokens = 0,
  onUseInventoryHint = noop,
  onUseTimeBoost = noop,
  onUseSkipToken = noop,
  speedBonusAvailable = false,
  onChooseSpeedBonus = noop,
}: {
  question: QuestionPrompt;
  /** @returns true if the answer was accepted. */
  onAnswer: (value: string) => boolean;
  onHint: () => void;
  onDismiss: () => void;

  /**
   * Read (not push) the open question's remaining time in ms, or null if no
   * countdown currently applies -- including "not wired up yet", which is the
   * default. Backed by the engine's own simulation-time accumulator, not
   * `Date.now()`, so headless verify scripts can advance it deterministically
   * by ticking the engine rather than sleeping. Polled locally -- pass a
   * stable identity (e.g. `useCallback`) or this effect restarts its rAF loop
   * every render.
   */
  getQuestionRemainingMs?: () => number | null;
  /**
   * Read (not push) the remaining full-lockout time in ms, or null when not
   * locked out (the default). Same sim-clock-backed, poll-only contract as
   * `getQuestionRemainingMs`. Non-null takes over the whole modal with the
   * blocking "Time's Up" overlay, per the full-lockout timeout behavior.
   */
  getLockoutRemainingMs?: () => number | null;

  /**
   * Hints / Time Boosts / Skip Tokens currently held. Optional, defaulting to
   * 0 -- see `QuestionModalInventoryProps` -- so the quick-use row simply
   * stays hidden until the integration step wires real counts through.
   */
  inventoryHints?: number;
  inventoryTimeBoosts?: number;
  inventorySkipTokens?: number;
  /**
   * Spend one inventory Hint: reveals a hint letter same as `onHint`, but
   * draws from the inventory pool instead of the per-word budget and costs no
   * score penalty. The per-word hint system (`onHint`) is untouched.
   */
  onUseInventoryHint?: () => void;
  /** Spend one Time Boost: adds to the current question's remaining time. */
  onUseTimeBoost?: () => void;
  /** Spend one Skip Token: solves the open question without a correct submission. */
  onUseSkipToken?: () => void;

  /**
   * True right after a correct answer submitted with time to spare, before
   * the player has picked a reward. While true, the answer form is replaced
   * by the choice prompt below and the question stays open. Defaults to
   * false, so an unwired caller sees exactly today's on-correct-answer behavior.
   */
  speedBonusAvailable?: boolean;
  onChooseSpeedBonus?: (reward: SpeedBonusReward) => void;
}) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const [timer, setTimer] = useState<CountdownState>(() =>
    initialCountdown(getQuestionRemainingMs),
  );
  const [lockout, setLockout] = useState<CountdownState>(() =>
    initialCountdown(getLockoutRemainingMs),
  );

  const inLockout = lockout.remainingMs !== null;
  const inBonus = !inLockout && speedBonusAvailable;
  const inQuestion = !inLockout && !inBonus;

  /**
   * Polls both engine read methods on a single rAF loop for smooth on-screen
   * display, without waiting on the snapshot's dirty-flag model -- see the
   * timer note in AGENT_SPEC.md / the quiz-feature design doc. The engine's
   * own tick loop remains the sole authority on when time actually runs out;
   * this only ever renders a number.
   *
   * `wasLockedOut` is a plain closure variable, not a ref -- it exists only to
   * detect the split second a lockout episode begins, so the half-typed
   * answer that triggered the timeout doesn't reappear once the question
   * reopens. It's read fresh from the current `lockout` state whenever this
   * effect (re)subscribes, so a mid-lockout resubscribe cannot cause a
   * spurious extra clear.
   */
  useEffect(() => {
    let raf = 0;
    let wasLockedOut = lockout.remainingMs !== null;
    const tick = () => {
      setTimer((prev) => nextCountdown(prev, getQuestionRemainingMs()));

      const lockoutRemaining = getLockoutRemainingMs();
      if (lockoutRemaining !== null && !wasLockedOut) setValue("");
      wasLockedOut = lockoutRemaining !== null;
      setLockout((prev) => nextCountdown(prev, lockoutRemaining));

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `lockout.remainingMs` is intentionally omitted: it only seeds `wasLockedOut` above, once, at subscribe time -- it is not something this effect should react to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getQuestionRemainingMs, getLockoutRemainingMs]);

  // GameCanvas keys this component on the question index, so a different
  // question remounts it and the box starts empty without an effect. A
  // lockout reopening the *same* question does not remount it -- `pending`
  // never changes -- so this also covers "focus the box again once the
  // question reopens after the 60s lockout ends".
  useEffect(() => {
    if (inQuestion) inputRef.current?.focus();
  }, [inQuestion]);

  // Listen on the window rather than the dialog: Escape must dismiss even if
  // focus has left the input. The engine never sees it -- InputController
  // ignores key events from text fields, and ignores Escape while a question
  // is open -- so this is the only handler. Disabled during lockout and the
  // bonus choice: both are meant to block every other interaction until they
  // resolve on their own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && inQuestion) onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss, inQuestion]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    // On a correct answer with no speed bonus the engine clears `question`
    // and this unmounts, so only the rejection path needs handling here.
    if (!onAnswer(value)) {
      setValue("");
      inputRef.current?.focus();
    }
  };

  const levelName = LEVELS.find((l) => l.id === question.level)?.name ?? "";

  const questionSeconds =
    timer.remainingMs !== null ? Math.max(0, Math.ceil(timer.remainingMs / 1000)) : null;
  const questionWarning = timer.remainingMs !== null && timer.remainingMs <= TIMER_WARNING_MS;
  const questionPct =
    timer.remainingMs !== null && timer.totalMs
      ? Math.max(0, Math.min(100, (timer.remainingMs / timer.totalMs) * 100))
      : null;

  const lockoutSeconds =
    lockout.remainingMs !== null ? Math.max(0, Math.ceil(lockout.remainingMs / 1000)) : null;
  const lockoutPct =
    lockout.remainingMs !== null && lockout.totalMs
      ? Math.max(0, Math.min(100, (lockout.remainingMs / lockout.totalMs) * 100))
      : null;

  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto bg-background/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={inLockout ? "lockout-title" : "question-clue"}
    >
      <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-5 shadow-2xl">
        {inLockout ? (
          <div role="alert" className="py-2 text-center">
            <p id="lockout-title" className="mb-1 text-base font-semibold text-red-300">
              Time&rsquo;s Up
            </p>
            <p className="mb-4 text-xs text-muted">
              The question will reopen with a fresh timer once the lockout ends.
            </p>
            <div className="mb-3 text-3xl font-bold tabular-nums text-red-300">
              {lockoutSeconds}s
            </div>
            {lockoutPct !== null && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/50">
                <div
                  className="h-full bg-red-500 transition-[width] duration-150"
                  style={{ width: `${lockoutPct}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[11px] uppercase tracking-wider text-muted">
                {levelName} · {question.length} letters
              </div>
              {inQuestion && questionSeconds !== null && (
                <div
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    questionWarning
                      ? "animate-pulse border-red-500/70 bg-red-500/10 text-red-300"
                      : "border-border text-muted"
                  }`}
                  title="Time remaining"
                >
                  <span aria-hidden="true">⏱</span>
                  {questionSeconds}s
                </div>
              )}
            </div>

            {inQuestion && questionPct !== null && (
              <div className="mb-3 h-1 w-full overflow-hidden rounded-full bg-border/50">
                <div
                  className={`h-full transition-[width] duration-150 ${
                    questionWarning ? "bg-red-500" : "bg-accent"
                  }`}
                  style={{ width: `${questionPct}%` }}
                />
              </div>
            )}

            <p id="question-clue" className="text-base leading-relaxed mb-3">
              {question.clue}
            </p>

            <Pattern pattern={question.pattern} />

            {(inventoryHints > 0 || inventoryTimeBoosts > 0 || inventorySkipTokens > 0) && (
              <div className="mb-3">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-muted">
                  Inventory
                </div>
                <div className="flex gap-2">
                  <InventoryButton
                    label="Hint"
                    count={inventoryHints}
                    title="Reveal a hint letter for free"
                    onUse={onUseInventoryHint}
                  />
                  <InventoryButton
                    label="Time +5s"
                    count={inventoryTimeBoosts}
                    title="Add 5 seconds to this question"
                    onUse={onUseTimeBoost}
                  />
                  <InventoryButton
                    label="Skip"
                    count={inventorySkipTokens}
                    title="Solve this question instantly"
                    onUse={onUseSkipToken}
                  />
                </div>
              </div>
            )}

            {inBonus ? (
              <div className="rounded-md border border-accent-dim bg-accent-dim/15 px-3 py-3 text-center">
                <p className="mb-1 text-sm font-semibold text-accent">Fast solve!</p>
                <p className="mb-3 text-xs text-muted">
                  You answered with time to spare. Pick a bonus:
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChooseSpeedBonus("hints")}
                    className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:border-accent-dim hover:text-accent"
                  >
                    +1 Hint
                  </button>
                  <button
                    type="button"
                    onClick={() => onChooseSpeedBonus("timeBoosts")}
                    className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-background"
                  >
                    +1 Time Boost
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submit}>
                <input
                  ref={inputRef}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="Your answer"
                  aria-label="Your answer"
                  className={`w-full rounded-md border bg-background px-3 py-2 text-sm uppercase tracking-wide outline-none transition-colors ${
                    question.attempts > 0
                      ? "border-red-500/70 focus:border-red-400"
                      : "border-border focus:border-accent"
                  }`}
                />

                <div
                  className="mt-2 h-4 text-xs text-red-400"
                  aria-live="polite"
                  role="status"
                >
                  {question.attempts > 0 && (
                    <>
                      Not quite{question.lastWrong ? ` — “${question.lastWrong}”` : ""}. Try again.
                    </>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onHint}
                    disabled={question.hintsLeft <= 0}
                    title={
                      question.hintsLeft > 0
                        ? "Reveal one more letter"
                        : "No hints left for this word"
                    }
                    className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted hover:text-accent hover:border-accent-dim disabled:opacity-40 disabled:hover:text-muted disabled:hover:border-border"
                  >
                    {question.hintsLeft > 0 ? `Hint (${question.hintsLeft})` : "No hints left"}
                  </button>

                  <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted"
                  >
                    Walk away
                  </button>
                  <button
                    type="submit"
                    disabled={!value.trim()}
                    className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-background disabled:opacity-40"
                  >
                    Answer
                  </button>
                  </div>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
