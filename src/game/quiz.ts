import {
  GIFT_BOX_HINTS,
  GIFT_BOX_SKIP_TOKENS,
  GIFT_BOX_TIME_BOOSTS,
  LOCKOUT_MS,
  QUESTION_DURATION_MS,
  SPEED_BONUS_TIME_FRACTION,
  TIME_BOOST_MS,
} from "./constants";
import type { BadgeTier } from "./progress";

export type { BadgeTier };

/** The three inventory pools, and what a Gift Box or the speed bonus can grant. */
export type InventoryReward = "hints" | "timeBoosts" | "skipTokens";
/** The speed bonus omits Skip Tokens -- it is a reward for answering fast, not for skipping. */
export type SpeedBonusReward = Exclude<InventoryReward, "skipTokens">;

/**
 * The timed-quiz state machine layered on top of the existing question/score
 * system: the per-region countdown, the timeout lockout, the three inventory
 * pools, the speed-bonus choice, and the flawless/inventory-used bookkeeping
 * the final badge tier is computed from.
 *
 * Deliberately free of `Date.now()`/`setTimeout`: every deadline is an
 * absolute mark on a simulation clock the *caller* owns and advances (in
 * practice, `GameEngine`'s existing fixed-timestep accumulator), passed in
 * explicitly to every method that needs "now". That is what lets a headless
 * script exercise "time runs out" and "the 60s lockout ends" deterministically
 * by advancing a plain number, with no rAF, no canvas and no real delays --
 * see the timer note in AGENT_SPEC.md.
 *
 * Pure and React-free, exactly like `PuzzleState`/`WordTracker` in words.ts:
 * `GameEngine` owns one instance and is the only thing that calls it.
 */
export class QuizState {
  private deadlineMs: number | null = null;
  private totalMs: number | null = null;
  private lockoutUntilMs: number | null = null;

  hints = 0;
  timeBoosts = 0;
  skipTokens = 0;
  /** Every hint/time-boost/skip-token activation, for the Silver badge check. */
  inventoryItemsUsed = 0;
  /** False the instant any wrong answer or timeout has ever occurred this run. Never reset except by `reset()`. */
  flawless = true;

  reset() {
    this.deadlineMs = null;
    this.totalMs = null;
    this.lockoutUntilMs = null;
    this.hints = 0;
    this.timeBoosts = 0;
    this.skipTokens = 0;
    this.inventoryItemsUsed = 0;
    this.flawless = true;
  }

  /** Start a fresh, full-length countdown for a question in this region. */
  startTimer(level: number, nowMs: number) {
    // Falls back to region 1's duration for a level outside 1-3, which should
    // never happen -- the map only has three regions -- but keeps the clock
    // from silently never expiring if it somehow did.
    this.totalMs = QUESTION_DURATION_MS[level] ?? QUESTION_DURATION_MS[1];
    this.deadlineMs = nowMs + this.totalMs;
  }

  /** Stop the countdown without entering a lockout -- the question was answered, skipped, or left. */
  clearTimer() {
    this.deadlineMs = null;
    this.totalMs = null;
  }

  /** Milliseconds left on the open question's countdown, or null if none is running. */
  remainingMs(nowMs: number): number | null {
    return this.deadlineMs === null ? null : Math.max(0, this.deadlineMs - nowMs);
  }

  /** True once `nowMs` has reached (or passed) the open question's deadline. */
  isExpired(nowMs: number): boolean {
    return this.deadlineMs !== null && nowMs >= this.deadlineMs;
  }

  /**
   * True for a correct answer submitted with MORE than half the question's
   * original time budget still on the clock. Ask this *before* calling
   * `clearTimer` for the same answer -- once cleared there is no window left
   * to measure.
   */
  qualifiesForSpeedBonus(nowMs: number): boolean {
    if (this.deadlineMs === null || this.totalMs === null) return false;
    const remaining = Math.max(0, this.deadlineMs - nowMs);
    return remaining > this.totalMs * SPEED_BONUS_TIME_FRACTION;
  }

  /** A wrong submission or a timeout: never resets until `reset()`, so it decides Gold at the end of the run. */
  markWrong() {
    this.flawless = false;
  }

  /** Enter the full lockout: stops the question countdown and starts the lockout one. */
  enterLockout(nowMs: number) {
    this.deadlineMs = null;
    this.totalMs = null;
    this.lockoutUntilMs = nowMs + LOCKOUT_MS;
    this.flawless = false;
  }

  /** Milliseconds left in the full lockout, or null when not locked out. */
  lockoutRemainingMs(nowMs: number): number | null {
    return this.lockoutUntilMs === null ? null : Math.max(0, this.lockoutUntilMs - nowMs);
  }

  isLockoutExpired(nowMs: number): boolean {
    return this.lockoutUntilMs !== null && nowMs >= this.lockoutUntilMs;
  }

  /** Lift the lockout. The caller is responsible for restarting the same question's timer afterward. */
  exitLockout() {
    this.lockoutUntilMs = null;
  }

  /** Add one Time Boost's worth of time to the currently open question, if one is running. */
  private addTimeBoostMs() {
    if (this.deadlineMs === null) return;
    this.deadlineMs += TIME_BOOST_MS;
  }

  /** Spend one inventory Hint. @returns false if none are left. */
  useHint(): boolean {
    if (this.hints <= 0) return false;
    this.hints--;
    this.inventoryItemsUsed++;
    return true;
  }

  /** Spend one Time Boost, extending the open question's deadline. @returns false if none are left. */
  useTimeBoost(): boolean {
    if (this.timeBoosts <= 0) return false;
    this.timeBoosts--;
    this.inventoryItemsUsed++;
    this.addTimeBoostMs();
    return true;
  }

  /** Spend one Skip Token. @returns false if none are left. */
  useSkipToken(): boolean {
    if (this.skipTokens <= 0) return false;
    this.skipTokens--;
    this.inventoryItemsUsed++;
    return true;
  }

  /** Gift Box reward, granted the moment the player picks one of the three choices. */
  grantGift(choice: InventoryReward) {
    if (choice === "hints") this.hints += GIFT_BOX_HINTS;
    else if (choice === "timeBoosts") this.timeBoosts += GIFT_BOX_TIME_BOOSTS;
    else this.skipTokens += GIFT_BOX_SKIP_TOKENS;
  }

  /** Speed-bonus reward, granted the moment the player picks +1 Hint vs +1 Time Boost. */
  grantSpeedBonus(reward: SpeedBonusReward) {
    if (reward === "hints") this.hints += 1;
    else this.timeBoosts += 1;
  }

  /**
   * The tier this playthrough has earned. Bronze requires only `finished`;
   * Silver and Gold are independent add-on criteria checked on top of it, so
   * the highest one whose condition holds wins -- a flawless run that also
   * happened to spend zero inventory items is Gold, not "Gold and Silver".
   *
   * `cheated` caps the result at Bronze. Under the cheat no question is ever
   * asked, so `flawless` and `inventoryItemsUsed === 0` are both trivially
   * true the entire run -- without the cap every cheated finish would mint a
   * Gold it did not earn. Bronze itself is left alone: reaching the princess
   * is still a real completion, cheated or not.
   */
  badgeTier(finished: boolean, cheated = false): BadgeTier {
    if (!finished) return 0;
    if (cheated) return 1;
    if (this.flawless) return 3;
    if (this.inventoryItemsUsed === 0) return 2;
    return 1;
  }
}
