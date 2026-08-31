import {
  MAX_PIXEL_RATIO,
  MAX_VIEW_HEIGHT,
  MAX_VIEW_WIDTH,
  MIN_VIEW_HEIGHT,
  MIN_VIEW_WIDTH,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  TICK_MS,
  TILE_SIZE,
  WORLD_COLS,
  WORLD_ROWS,
} from "./constants";
import { WARRIOR_SRC, loadAssets, type ImageBank } from "./assets";
import { AudioManager, storedMuted } from "./audio";
import { InputController } from "./input";
import { LEVELS, PRINCESS_DECOR, PRINCESS_TILE, levelAt, levelById } from "./levels";
import { createObjects, keyOf, type GameObject } from "./objects";
import {
  buildTileArt,
  decorAt,
  decorVariantOf,
  variantOf,
  type DecorKind,
  type TileArt,
} from "./paint";
import { Player } from "./player";
import { tileAt, walkableList } from "./terrain";
import { PUZZLES, PuzzleState, WordTracker, hintBudget, missingClues, puzzleIndexOf } from "./words";
import {
  recordBadgeTier,
  recordBestTime,
  storedBadgeTier,
  storedBestTimeMs,
  type BadgeTier,
} from "./progress";
import { QuizState, type InventoryReward, type SpeedBonusReward } from "./quiz";

export type { BadgeTier, InventoryReward, SpeedBonusReward };

export interface WordStatus {
  /** Index into PUZZLES. The answer text is withheld until it is solved. */
  index: number;
  level: number;
  length: number;
  solved: boolean;
  found: boolean;
  text: string | null;
}

export interface QuestionPrompt {
  index: number;
  clue: string;
  /** Letter count, shown as a hint. */
  length: number;
  level: number;
  /** Wrong submissions so far for this prompt. */
  attempts: number;
  /** The last rejected answer, for the "not quite" message. */
  lastWrong: string | null;
  /**
   * One entry per letter: the character if it is known, or null for a blank.
   * A letter is known if its tile has already been uncovered by a crossing word
   * or if the player spent a hint on it. The rest of the answer is never sent.
   */
  pattern: (string | null)[];
  hintsUsed: number;
  hintsLeft: number;
}

export interface StageStatus {
  id: number;
  name: string;
  solved: number;
  total: number;
  /** True once every word in the stage before it is solved. */
  unlocked: boolean;
  complete: boolean;
}

export interface GameSnapshot {
  status: "loading" | "ready" | "error";
  progress: number;
  error: string | null;
  paused: boolean;
  level: 1 | 2 | 3;
  levelName: string;
  stages: StageStatus[];
  /** Set when a stage has just been finished; the UI shows a banner until dismissed. */
  stageCleared: number | null;
  /**
   * Elapsed play time at the instant the current `stageCleared` banner went
   * up (interim or final). Null whenever `stageCleared` is. The run clock is
   * frozen for as long as the banner stays open, so this is a plain value to
   * display, not something that needs to tick on screen.
   */
  stageClearedTimeMs: number | null;
  /** Transient message, e.g. bumping a sealed door. */
  notice: string | null;
  noticeSeq: number;
  score: number;
  streak: number;
  bestStreak: number;
  objectsRemaining: number;
  objectsTotal: number;
  solvedCount: number;
  /** Hints spent across the whole run, shown in the HUD as a soft cost. */
  hintsSpent: number;
  /** Music and effects off. Persisted, so it survives a reload. */
  muted: boolean;
  wordsFound: number;
  wordsTotal: number;
  words: WordStatus[];
  lastFound: string | null;
  /** Non-null while a question is open; the simulation is suspended. */
  question: QuestionPrompt | null;
  /**
   * True right after a correct, fast answer, before the player has picked +1
   * Hint vs +1 Time Boost. `question` stays the just-solved word until they do.
   */
  speedBonusPending: boolean;
  /** Unused inventory items held this run. Earned via speed bonus (Hints/Time Boosts) or Gift Box (all three); zeroed by reset(). */
  inventoryHints: number;
  inventoryTimeBoosts: number;
  inventorySkipTokens: number;
  /** Every inventory item activated this run, across all three kinds. Drives the Silver badge check. */
  inventoryItemsUsed: number;
  /** This run's badge tier, computed the instant `finished` becomes true. Null until then; capped at Bronze on a cheated run. */
  runBadgeTier: BadgeTier | null;
  /** Highest badge tier ever achieved, persisted across sessions (src/game/progress.ts). Never downgraded. */
  bestBadgeTier: BadgeTier;
  /**
   * This run's total elapsed play time in ms, frozen the instant `finished`
   * becomes true. Null until then. Ticks only while actual gameplay is
   * happening -- not while paused, not while the cheat prompt is open, and
   * not while a StageCleared banner is up -- so pausing to step away never
   * counts against it. For a live, per-frame display while still playing,
   * poll `getElapsedMs()` instead of this field, same as the question
   * countdown's `getQuestionRemainingMs()`.
   */
  runTimeMs: number | null;
  /**
   * Fastest `runTimeMs` ever recorded, persisted across sessions
   * (src/game/progress.ts). Never raised by a slower run. Only a
   * non-cheated finish can set a new one -- see `finishRun()`.
   */
  bestTimeMs: number | null;
  /** True once the cheat has been unlocked: every tile is walkable. */
  cheat: boolean;
  /** True while the cheat password prompt is open; the simulation is suspended. */
  cheatPrompt: boolean;
  revealSeq: number;
}

/** The cheat password. Compared case-insensitively and trimmed. */
export const CHEAT_CODE = "goat";

export class GameEngine {
  private ctx: CanvasRenderingContext2D | null = null;
  private images: ImageBank = {};
  private art: TileArt | null = null;
  /** Every walkable tile, precomputed once for the minimap. */
  private readonly walkableCells = walkableList();

  /** Viewport in world pixels; one world pixel is always one CSS pixel. */
  private viewW = SCREEN_WIDTH;
  private viewH = SCREEN_HEIGHT;
  private pixelRatio = 1;
  /** 1 whenever the box can hold the viewport; below 1 only on small screens. */
  private displayScale = 1;
  private objects = createObjects();
  private readonly objectsTotal = this.objects.size;
  private tracker = new WordTracker();
  private puzzles = new PuzzleState();
  private player = new Player(...LEVELS[0].spawn);
  readonly input = new InputController();
  private readonly audio = new AudioManager();

  private raf = 0;
  private accumulator = 0;
  private lastTime = 0;
  private running = false;
  /** Held still until begin(). The title screen is up and owns the first gesture. */
  private paused = true;
  private started = false;
  private status: GameSnapshot["status"] = "loading";
  private progress = 0;
  private error: string | null = null;
  private lastFound: string | null = null;
  private revealSeq = 0;
  private dirty = true;

  private pending: number | null = null;
  private attempts = 0;
  private lastWrong: string | null = null;
  /** Puzzle index -> letters bought. Kept when walking away and coming back. */
  private hints = new Map<number, number>();
  private hintsSpent = 0;
  /** Puzzle index -> letters revealed via the inventory Hint item. Separate from `hints` above: no score penalty and no per-word budget cap. */
  private inventoryHintReveals = new Map<number, number>();

  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private stageCleared: number | null = null;
  /**
   * `elapsedMs` at the instant the current `stageCleared` banner went up
   * (interim or final alike). Exists so a component can show "how long that
   * took" for a StageCleared banner as a plain prop value, without reading
   * `getElapsedMs()` off the engine directly -- the run clock is frozen for as
   * long as the banner is open (see `tick()`), so there is nothing to poll.
   */
  private stageClearedTimeMs: number | null = null;
  private finished = false;

  /**
   * The engine's own simulation clock, in ms. Advances by exactly `TICK_MS`
   * per fixed-timestep tick -- see `tick()` -- never by `Date.now()` or wall
   * time directly, which is what lets `advanceTicks()` below drive question
   * timeouts and the lockout deterministically from a headless script.
   */
  private simTimeMs = 0;
  /**
   * Total elapsed play time this run, in ms. Unlike `simTimeMs` above, this
   * one only advances while actual gameplay is happening -- see the
   * `clockRunning` check in `tick()` -- so it is what `runTimeMs`/`getElapsedMs()`
   * and the best-time record are built on, not the raw sim clock.
   */
  private elapsedMs = 0;
  private readonly quiz = new QuizState();
  /** True while the speed-bonus reward choice is showing for the just-solved `pending` question. */
  private speedBonusPending = false;
  private runBadgeTier: BadgeTier | null = null;
  private bestBadgeTier: BadgeTier = storedBadgeTier();
  /** This run's frozen finish time; see the `runTimeMs` snapshot field. */
  private runTimeMs: number | null = null;
  private bestTimeMs: number | null = storedBestTimeMs();
  private notice: string | null = null;
  private noticeSeq = 0;
  private showMap = true;

  /** Cheat: terrain and gates stop blocking, so the whole map is walkable. */
  private cheat = false;
  private cheatPrompt = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onSnapshot: (s: GameSnapshot) => void,
  ) {
    this.input.onPause = () => this.togglePause();
    this.input.onToggleMap = () => this.toggleMap();
    this.input.onCheat = () => this.openCheatPrompt();
  }

  /**
   * Fit the viewport to the space the page has given the canvas.
   *
   * The alternative -- a fixed 768x576 buffer stretched by CSS -- lands on
   * fractional scale factors that visibly soften the art. Instead the buffer is
   * resized so one world pixel stays one CSS pixel, and a bigger window simply
   * shows more of the map.
   *
   * @returns true if the viewport actually changed size.
   */
  resize(cssWidth: number, cssHeight: number): boolean {
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const ratio = Math.min(
      typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
      MAX_PIXEL_RATIO,
    );

    // Width drives everything. On a phone the box is narrower than the smallest
    // sensible viewport, so the canvas has to shrink to fit; anywhere with room
    // the scale stays 1 and one world pixel is one CSS pixel.
    const w = Math.round(clamp(cssWidth, MIN_VIEW_WIDTH, MAX_VIEW_WIDTH));
    const scale = Math.min(1, cssWidth / w);

    // Height then fills whatever is left *at that scale*, so a narrow screen
    // shows more rows rather than leaving an empty band above and below.
    const h = Math.round(clamp(cssHeight / scale, MIN_VIEW_HEIGHT, MAX_VIEW_HEIGHT));
    if (
      w === this.viewW &&
      h === this.viewH &&
      ratio === this.pixelRatio &&
      Math.abs(scale - this.displayScale) < 0.001
    ) {
      return false;
    }

    this.viewW = w;
    this.viewH = h;
    this.pixelRatio = ratio;
    this.displayScale = scale;
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.canvas.style.width = `${Math.round(w * scale)}px`;
    this.canvas.style.height = `${Math.round(h * scale)}px`;
    this.applyContextState();

    // Tile art is rasterised at device resolution, so it has to be rebuilt when
    // the ratio changes -- otherwise a HiDPI screen upscales 48px sources.
    if (this.status === "ready") this.art = buildTileArt(TILE_SIZE * ratio);
    this.dirty = true;
    return true;
  }

  /** Re-applied after every resize: setting canvas.width resets the context. */
  private applyContextState() {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    // Nearest-neighbour keeps the art crisp; smoothing would blur the tiles.
    ctx.imageSmoothingEnabled = false;
  }

  private get centerX() {
    return Math.round(this.viewW / 2 - TILE_SIZE / 2);
  }

  private get centerY() {
    return Math.round(this.viewH / 2 - TILE_SIZE / 2);
  }

  /**
   * Camera top-left, clamped to the world.
   *
   * The Java pinned the player to the exact centre of the screen and simply let
   * the area past the map edge render black. At its 16x12 viewport that was a
   * thin border; at 30x16 it is a third of the screen, because the player spawns
   * three tiles from the north-west corner. Clamping trades "player always
   * centred" for "no void on screen", which is the better deal at any size the
   * viewport can now reach.
   */
  private camera() {
    const maxX = Math.max(0, WORLD_COLS * TILE_SIZE - this.viewW);
    const maxY = Math.max(0, WORLD_ROWS * TILE_SIZE - this.viewH);
    return {
      camX: Math.min(Math.max(this.player.worldX - this.centerX, 0), maxX),
      camY: Math.min(Math.max(this.player.worldY - this.centerY, 0), maxY),
    };
  }

  async start() {
    this.ctx = this.canvas.getContext("2d");
    if (!this.ctx) {
      this.fail("Canvas 2D is unavailable in this browser.");
      return;
    }
    this.canvas.width = Math.round(this.viewW * this.pixelRatio);
    this.canvas.height = Math.round(this.viewH * this.pixelRatio);
    this.applyContextState();

    const missing = missingClues();
    if (missing.length > 0) {
      // A word with no clue is unanswerable, which walls off part of the map.
      console.error(`Words with no clue in clues.ts: ${missing.join(", ")}`);
    }

    this.input.attach();
    // Only arms the gesture listeners; nothing is heard until the player acts.
    this.audio.attach();
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.emit();

    try {
      this.images = await loadAssets((fraction) => {
        this.progress = fraction;
        this.dirty = true;
      });
    } catch (err) {
      this.fail(err instanceof Error ? err.message : "Failed to load game assets.");
      return;
    }

    // Letters are drawn as text into the tile art, so wait for webfonts to
    // settle first or they bake in with a fallback face.
    await document.fonts?.ready?.catch(() => undefined);

    // start() may have been awaited past a stop() -- React StrictMode mounts
    // twice in development, and a second loop here would double the speed.
    if (this.ctx === null) return;

    this.art = buildTileArt(TILE_SIZE * this.pixelRatio);

    this.status = "ready";
    this.running = true;
    this.dirty = true;
    this.audio.play();
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    this.ctx = null;
    cancelAnimationFrame(this.raf);
    this.input.detach();
    this.audio.dispose();
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
  }

  /**
   * Leave the title screen and hand control to the player.
   *
   * Until this is called the simulation stays paused and Esc/P will not lift it,
   * or the player would be walking an unseen map behind the intro.
   */
  begin() {
    if (this.started) return;
    this.started = true;
    this.setPaused(false);
  }

  togglePause() {
    if (this.status !== "ready" || !this.started) return;
    // Esc belongs to whichever modal is open.
    if (this.pending !== null || this.cheatPrompt) return;
    this.setPaused(!this.paused);
  }

  /**
   * Open the cheat prompt (the G key).
   *
   * Held to the same rules as a question: it only opens once the player is
   * actually in the map, it suspends the simulation so nobody walks into a gate
   * while typing, and it will not stack on top of a question. Asking again once
   * the cheat is already on would be a prompt with nothing to do.
   */
  openCheatPrompt() {
    if (this.status !== "ready" || !this.started) return;
    if (this.pending !== null || this.cheat || this.cheatPrompt) return;
    this.cheatPrompt = true;
    this.input.clear();
    this.dirty = true;
  }

  closeCheatPrompt() {
    if (!this.cheatPrompt) return;
    this.cheatPrompt = false;
    this.input.clear();
    this.dirty = true;
  }

  /**
   * Check the cheat password.
   * @returns true if it was right, which turns the cheat on for the rest of the run.
   */
  submitCheat(password: string): boolean {
    if (!this.cheatPrompt) return false;
    if (password.trim().toLowerCase() !== CHEAT_CODE) return false;
    this.cheat = true;
    this.cheatPrompt = false;
    this.input.clear();
    this.setNotice("Cheat active — every tile is open. Walk to the princess.");
    this.dirty = true;
    return true;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) this.input.clear();
    this.dirty = true;
  }

  /**
   * Submit an answer to the open question.
   *
   * Refuses while a full lockout is in effect or while a speed-bonus reward
   * choice is pending -- both freeze every interaction with the question
   * until they resolve on their own.
   *
   * @returns true if it was accepted, which unlocks that word's tiles.
   */
  answerQuestion(value: string): boolean {
    if (this.pending === null) return false;
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return false;
    if (this.speedBonusPending) return false;
    const index = this.pending;
    if (!this.puzzles.answer(index, value)) {
      this.attempts++;
      this.lastWrong = value;
      this.streak = 0;
      this.quiz.markWrong();
      this.audio.wrongAnswer();
      this.dirty = true;
      return false;
    }

    // Clean solves are worth more, and a run of them compounds. Hints are
    // charged for so they stay a real decision rather than a free reveal.
    // (Only the per-word `hints` budget counts here -- inventory hints are a
    // separate, unpenalised pool; see `useInventoryHint`.)
    const hintsUsed = this.hints.get(index) ?? 0;
    const clean = this.attempts === 0 && hintsUsed === 0;
    if (clean) {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    } else {
      this.streak = 0;
    }
    this.score += Math.max(
      10,
      100 + (clean ? 50 + 25 * (this.streak - 1) : 0) - 20 * this.attempts - 40 * hintsUsed,
    );

    // Ask before clearing the timer -- once cleared there is no window left
    // to measure "more than half the time remaining" against.
    const earnsSpeedBonus = this.quiz.qualifiesForSpeedBonus(this.simTimeMs);
    this.quiz.clearTimer();
    this.attempts = 0;
    this.lastWrong = null;
    if (earnsSpeedBonus) {
      // `pending` stays set: the question is solved, but stays open on the
      // just-solved word until the player picks a reward via
      // `chooseSpeedBonus`, which is what actually clears it. Stage-clear is
      // deferred to that method too -- firing it here would pop the Gift Box
      // on top of (and hiding) the still-open reward choice when the solved
      // word was also a region's last one.
      this.speedBonusPending = true;
    } else {
      this.pending = null;
      this.checkStageCleared();
    }
    this.dirty = true;
    return true;
  }

  /**
   * Pick the speed-bonus reward after a correct, fast answer.
   * A no-op unless `speedBonusPending` is actually true.
   */
  chooseSpeedBonus(reward: SpeedBonusReward) {
    if (!this.speedBonusPending) return;
    this.quiz.grantSpeedBonus(reward);
    this.speedBonusPending = false;
    this.pending = null;
    this.checkStageCleared();
    this.dirty = true;
  }

  /**
   * Spend one inventory Hint on the open question.
   *
   * Reveals a hint letter through the same mechanism as the existing
   * per-word `takeHint()`, but draws from the inventory pool instead of the
   * per-word budget and costs no score penalty -- it was already paid for by
   * earning it. The per-word hint system is untouched.
   *
   * @returns false if none are left, no question is open, or the question is
   * locked out / awaiting a speed-bonus choice.
   */
  useInventoryHint(): boolean {
    if (this.pending === null) return false;
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return false;
    if (this.speedBonusPending) return false;
    const puzzle = PUZZLES[this.pending];
    const perWord = this.hints.get(this.pending) ?? 0;
    const fromInventory = this.inventoryHintReveals.get(this.pending) ?? 0;
    // Bound by cells still covered by a gate, not the word's full length --
    // crossings can pre-free some of its cells (see `patternFor`), and those
    // never draw against any hint budget, so counting them here would let an
    // inventory Hint be spent for a cell that is already shown.
    const hintable = puzzle.cells.filter(([col, row]) => this.objects.has(keyOf(col, row))).length;
    if (perWord + fromInventory >= hintable) return false;
    if (!this.quiz.useHint()) return false;
    this.inventoryHintReveals.set(this.pending, fromInventory + 1);
    this.dirty = true;
    return true;
  }

  /**
   * Spend one Time Boost, adding to the open question's remaining time.
   * @returns false if none are left or the question can't be interacted with.
   */
  useTimeBoost(): boolean {
    if (this.pending === null) return false;
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return false;
    if (this.speedBonusPending) return false;
    if (!this.quiz.useTimeBoost()) return false;
    this.dirty = true;
    return true;
  }

  /**
   * Spend one Skip Token: solves the open question without a correct
   * submission, bypassing the accept-list check entirely. Treated like an
   * existing hinted solve -- no clean-solve/streak bonus -- but is not a
   * wrong answer, so it never breaks the flawless/Gold-badge flag.
   *
   * @returns false if none are left or the question can't be interacted with.
   */
  useSkipToken(): boolean {
    if (this.pending === null) return false;
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return false;
    if (this.speedBonusPending) return false;
    if (!this.quiz.useSkipToken()) return false;

    const index = this.pending;
    this.puzzles.forceSolve(index);
    const hintsUsed = this.hints.get(index) ?? 0;
    // Never a clean solve -- the player did not actually answer it.
    this.streak = 0;
    this.score += Math.max(10, 100 - 20 * this.attempts - 40 * hintsUsed);

    this.quiz.clearTimer();
    this.pending = null;
    this.attempts = 0;
    this.lastWrong = null;
    this.checkStageCleared();
    this.dirty = true;
    return true;
  }

  /**
   * Claim the Gift Box reward shown after clearing region 1 or region 2.
   * Refuses on the final region's completion -- there is no Gift Box there.
   */
  claimGift(choice: InventoryReward): boolean {
    if (this.stageCleared === null) return false;
    if (this.stageCleared === LEVELS[LEVELS.length - 1].id) return false;
    this.quiz.grantGift(choice);
    this.dirty = true;
    return true;
  }

  /**
   * The open question's remaining time in ms, or null if none is running.
   * A plain read, not a push: computed fresh from the sim clock every call,
   * safe to poll from a component's own rAF loop without disturbing the
   * engine's dirty-snapshot model. See AGENT_SPEC.md's timer note.
   */
  getQuestionRemainingMs(): number | null {
    return this.quiz.remainingMs(this.simTimeMs);
  }

  /** The remaining full-lockout time in ms, or null when not locked out. Same poll-only contract as above. */
  getLockoutRemainingMs(): number | null {
    return this.quiz.lockoutRemainingMs(this.simTimeMs);
  }

  /**
   * This run's elapsed play time in ms so far. Same poll-only contract as
   * `getQuestionRemainingMs()` -- a live HUD clock should read this on its own
   * timer rather than wait for the snapshot, which only re-emits when
   * something else changes. Keeps returning the same frozen value after
   * `finished`, matching `runTimeMs` on the snapshot.
   */
  getElapsedMs(): number {
    return this.elapsedMs;
  }

  /** Every word in a stage solved? */
  private isStageComplete(level: number) {
    return PUZZLES.every((p, i) => p.level !== level || this.puzzles.isSolved(i));
  }

  /**
   * Opens the door out of any stage the player has just finished.
   *
   * The door is removed the moment the last word falls rather than waiting for
   * the player to walk back and push on it, so finishing a stage is the reward
   * and the walk to the passage is not a second errand.
   */
  private checkStageCleared() {
    for (const [key, obj] of this.objects) {
      if (obj.kind !== "door" || !this.isStageComplete(obj.fromLevel!)) continue;
      this.objects.delete(key);
      this.openStageClearedBanner(obj.fromLevel!);
      this.dirty = true;
    }

    // The last region has no door beyond it, so finishing the game would
    // otherwise pass in complete silence.
    const last = LEVELS[LEVELS.length - 1];
    if (!this.finished && this.isStageComplete(last.id)) {
      this.finished = true;
      this.openStageClearedBanner(last.id);
      this.finishRun();
      this.dirty = true;
    }
  }

  /**
   * Sets `stageCleared` together with `stageClearedTimeMs`, so the two always
   * agree on when this particular banner actually went up, regardless of
   * which of the three call sites (an interim door, the final region, or the
   * cheat's arrival check below) triggered it.
   */
  private openStageClearedBanner(levelId: number) {
    this.stageCleared = levelId;
    this.stageClearedTimeMs = this.elapsedMs;
  }

  /**
   * Compute and persist this run's badge tier and finish time, the instant
   * `finished` flips true -- from either a genuine clear (above) or the
   * cheat's arrival check (below).
   *
   * The badge is capped at Bronze under the cheat: `finished` can become true
   * having skipped whichever words the walk to the princess never crossed,
   * and with no wrong answers or timeouts ever possible, so without that cap
   * (in `QuizState.badgeTier`) a cheated run would trivially mint a Gold
   * badge. Reaching the princess is still a real completion either way, so
   * Bronze itself is not withheld.
   *
   * The finish time is recorded as a new best only when this run is not
   * cheated -- ghosting straight to the princess would otherwise set an
   * unbeatable, meaningless record. `runTimeMs` itself (this run's own time,
   * shown on the finish screen) is still reported either way.
   */
  private finishRun() {
    // Fires for a cheated arrival too -- the princess is standing right there
    // either way, and the fanfare is about that, not about how she was reached.
    this.audio.setVictory(true);
    this.runBadgeTier = this.quiz.badgeTier(true, this.cheat);
    this.bestBadgeTier = recordBadgeTier(this.runBadgeTier);
    this.runTimeMs = this.elapsedMs;
    if (!this.cheat) this.bestTimeMs = recordBestTime(this.runTimeMs);
  }

  /**
   * Standing on the princess ends the run.
   *
   * Only checked under the cheat. In a normal game the ending is earned by
   * solving the last word, and `checkStageCleared` fires it there -- but a
   * cheated walk can reach her without ever crossing that word (or any other),
   * so without this the walk to her would arrive at a sprite that does not
   * react.
   */
  private checkArrival() {
    if (this.finished) return;
    const col = Math.floor((this.player.worldX + TILE_SIZE / 2) / TILE_SIZE);
    const row = Math.floor((this.player.worldY + TILE_SIZE / 2) / TILE_SIZE);
    if (col !== PRINCESS_TILE[0] || row !== PRINCESS_TILE[1]) return;
    this.finished = true;
    this.openStageClearedBanner(LEVELS[LEVELS.length - 1].id);
    this.finishRun();
    this.dirty = true;
  }

  /** Dismiss the stage-cleared banner. */
  acknowledgeStage() {
    if (this.stageCleared === null) return;
    this.stageCleared = null;
    this.stageClearedTimeMs = null;
    this.dirty = true;
  }

  /**
   * Leave the final StageCleared screen back to the title screen rather than
   * dropping the player back into the map they just finished, with nothing
   * left to solve. Reuses `reset()` for the run state, then puts `started`
   * and `paused` back exactly how `start()` first left them so `begin()`
   * works again on the next Start click, and cuts the victory fanfare that
   * `finishRun()` turned on.
   */
  returnToTitle() {
    this.reset();
    this.started = false;
    this.setPaused(true);
    this.audio.setVictory(false);
  }

  toggleMap() {
    this.showMap = !this.showMap;
    this.dirty = true;
  }

  toggleMute() {
    this.audio.toggleMute();
    this.dirty = true;
  }

  /**
   * Buy one more letter of the open question.
   *
   * Available from the moment the question opens rather than being earned by
   * failing: making a player guess wrong three times to unlock help punishes
   * them for not knowing, which is the situation help is for. The cost is that
   * every hint is counted in the HUD for the rest of the run.
   *
   * @returns false if none are left, or no question is open.
   */
  takeHint(): boolean {
    if (this.pending === null) return false;
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return false;
    if (this.speedBonusPending) return false;
    const puzzle = PUZZLES[this.pending];
    const used = this.hints.get(this.pending) ?? 0;
    if (used >= hintBudget(puzzle.text.length)) return false;
    this.hints.set(this.pending, used + 1);
    this.hintsSpent++;
    this.dirty = true;
    return true;
  }

  /**
   * Walk away without answering. The tiles stay locked.
   * Blocked during a full lockout and while a speed-bonus choice is pending
   * -- both freeze every interaction until they resolve on their own.
   */
  dismissQuestion() {
    if (this.pending === null) return;
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return;
    if (this.speedBonusPending) return;
    this.pending = null;
    this.attempts = 0;
    this.lastWrong = null;
    this.quiz.clearTimer();
    this.input.clear();
    this.dirty = true;
  }

  /**
   * Fast-travel back to a stage already opened.
   *
   * Refuses stages that are still sealed -- the map is walkable end to end now,
   * so letting the button skip ahead would undo the progression the doors exist
   * to create. It is a convenience for revisiting, not a shortcut.
   */
  warpTo(levelId: number): boolean {
    if (this.quiz.lockoutRemainingMs(this.simTimeMs) !== null) return false;
    if (this.speedBonusPending) return false;
    const previous = LEVELS.find((l) => l.id === levelId - 1);
    if (previous && !this.isStageComplete(previous.id)) return false;
    const level = levelById(levelId);
    this.player.placeAt(...level.spawn);
    this.dismissQuestion();
    this.input.clear();
    this.dirty = true;
    return true;
  }

  reset() {
    this.objects = createObjects();
    this.tracker.reset();
    this.puzzles.reset();
    this.player = new Player(...LEVELS[0].spawn);
    this.lastFound = null;
    this.pending = null;
    this.attempts = 0;
    this.lastWrong = null;
    this.hints.clear();
    this.hintsSpent = 0;
    this.inventoryHintReveals.clear();
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.stageCleared = null;
    this.stageClearedTimeMs = null;
    this.finished = false;
    this.notice = null;
    this.cheat = false;
    this.cheatPrompt = false;
    this.simTimeMs = 0;
    this.elapsedMs = 0;
    this.quiz.reset();
    this.speedBonusPending = false;
    this.runBadgeTier = null;
    this.bestBadgeTier = storedBadgeTier();
    this.runTimeMs = null;
    this.bestTimeMs = storedBestTimeMs();
    this.setPaused(false);
    this.input.clear();
    this.dirty = true;
  }

  private readonly onVisibilityChange = () => {
    if (document.hidden) this.setPaused(true);
  };

  /** Fires once per distinct message, so bumping a door repeatedly is quiet. */
  private setNotice(message: string) {
    if (this.notice === message) return;
    this.notice = message;
    this.noticeSeq++;
    this.dirty = true;
  }

  private fail(message: string) {
    this.status = "error";
    this.error = message;
    this.emit();
  }

  /**
   * Fixed timestep. PLAYER_SPEED is 4 pixels per *tick*, matching the Java's
   * Thread.sleep-paced 60 FPS loop -- driving update() straight off rAF would
   * make the player move at double speed on a 120Hz display.
   */
  private readonly frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);

    // Clamp so returning to a backgrounded tab does not replay a huge catch-up.
    this.accumulator += Math.min(now - this.lastTime, 250);
    this.lastTime = now;

    while (this.accumulator >= TICK_MS) {
      this.tick();
      this.accumulator -= TICK_MS;
    }

    this.render();
    if (this.dirty) this.emit();
  };

  /**
   * One fixed-timestep tick: advance the sim clock, resolve any question
   * timeout or lockout expiry against it, advance the run clock, then move
   * the player if nothing is suspending the simulation.
   *
   * Suspension is recomputed every tick rather than once per `frame()` call,
   * so a timeout that fires mid-frame (entering lockout) or a lockout that
   * ends mid-frame takes effect on the very next tick within that same frame,
   * not one rAF callback late.
   */
  private tick() {
    this.simTimeMs += TICK_MS;
    this.checkQuestionTimeout();
    this.checkLockoutExpiry();

    // The run clock behind `runTimeMs`/`getElapsedMs()` and the best-time
    // record. Keeps running through an open question and a timeout lockout --
    // both are part of how long the run actually took -- but stops for
    // anything that suspends the simulation for a reason unrelated to solving
    // speed: an explicit pause, typing the cheat password, or a StageCleared
    // banner waiting on a click. Also stops once `finished`, so nothing after
    // that point (lingering on the final banner, say) can inflate it.
    if (!this.finished && !this.paused && !this.cheatPrompt && this.stageCleared === null) {
      this.elapsedMs += TICK_MS;
    }

    const suspended =
      this.paused ||
      this.pending !== null ||
      this.cheatPrompt ||
      this.stageCleared !== null ||
      this.quiz.lockoutRemainingMs(this.simTimeMs) !== null;
    if (!suspended) {
      this.player.update(this.input.state, this.objects, this.onTouch, this.cheat);
      if (this.cheat) this.checkArrival();
    }
  }

  /**
   * Advance the simulation by exactly `ticks` fixed timesteps, bypassing
   * `requestAnimationFrame` and rendering entirely.
   *
   * This is the seam the design calls for so a headless script can exercise
   * "the countdown reaches zero" and "the 60s lockout ends" deterministically
   * -- by advancing the engine's own simulation clock a known number of
   * ticks -- instead of sleeping for real seconds. `frame()` above is just a
   * real-time wrapper around the same per-tick logic; production play always
   * goes through it, never through this method.
   */
  advanceTicks(ticks: number) {
    for (let i = 0; i < ticks; i++) this.tick();
    if (this.dirty) this.emit();
  }

  /**
   * Timeout: the open question's countdown reached zero. Counts as a wrong
   * answer -- the same `attempts`/streak effect a rejected submission has, so
   * the eventual solve's score already reflects it via `attempts` -- and
   * opens the full lockout.
   */
  private checkQuestionTimeout() {
    if (this.pending === null) return;
    if (!this.quiz.isExpired(this.simTimeMs)) return;
    this.attempts++;
    this.lastWrong = null;
    this.streak = 0;
    this.quiz.markWrong();
    this.quiz.enterLockout(this.simTimeMs);
    this.input.clear();
    this.dirty = true;
  }

  /** Lockout over: reopen the same question with a fresh, full-length timer. */
  private checkLockoutExpiry() {
    if (!this.quiz.isLockoutExpired(this.simTimeMs)) return;
    this.quiz.exitLockout();
    if (this.pending !== null) {
      this.quiz.startTimer(PUZZLES[this.pending].level, this.simTimeMs);
    }
    this.dirty = true;
  }

  /**
   * What happens when the player walks into a gate.
   *
   * A tile is walkable if it is one of the 34 connectors that belong to no
   * answerable word, or if a word covering it has been solved. Otherwise the
   * question for that word opens and the player is held in place.
   *
   * Solving does NOT clear the word's tiles outright -- they still disappear
   * one at a time as the player walks each one, preserving the original game's
   * feel of eating through the gates.
   */
  private readonly onTouch = (obj: GameObject): boolean => {
    // The cheat consumes everything it walks into. Gates still uncover their
    // letter on the way past, so the map fills in behind the player rather than
    // going blank, and a word whose last letter falls this way counts as
    // solved and pays out score too -- the HUD's Solved/Score/Uncovered
    // numbers all move together instead of Uncovered being the only one that
    // reacts to a cheated walk. This is separate from `runBadgeTier`, which
    // `finishRun()` still refuses to compute for a cheated run.
    if (this.cheat) {
      if (obj.kind !== "door") {
        const completed = this.tracker.reveal(obj.col, obj.row);
        if (completed.length > 0) {
          this.lastFound = completed[completed.length - 1].text;
          this.revealSeq++;
          for (const word of completed) {
            const index = puzzleIndexOf(word);
            if (index !== null && !this.puzzles.isSolved(index)) {
              this.puzzles.forceSolve(index);
              this.score += 100;
            }
          }
        }
      }
      this.dirty = true;
      return true;
    }

    // Doors first. They stand on carved floor that belongs to no word, so the
    // isUnlocked check below would wave them straight through.
    if (obj.kind === "door") {
      const from = obj.fromLevel!;
      if (this.isStageComplete(from)) {
        this.stageCleared = from;
        this.dirty = true;
        return true;
      }
      const stage = levelById(from);
      const solved = PUZZLES.filter((p, i) => p.level === from && this.puzzles.isSolved(i)).length;
      const total = PUZZLES.filter((p) => p.level === from).length;
      this.setNotice(`Sealed — solve all of ${stage.name} to open it (${solved}/${total}).`);
      return false;
    }

    if (this.puzzles.isUnlocked(obj.col, obj.row)) {
      const completed = this.tracker.reveal(obj.col, obj.row);
      if (completed.length > 0) {
        this.lastFound = completed[completed.length - 1].text;
        this.revealSeq++;
      }
      this.dirty = true;
      return true;
    }

    const puzzle = this.puzzles.puzzleAt(obj.col, obj.row);
    if (puzzle) {
      const index = PUZZLES.indexOf(puzzle);
      if (this.pending !== index) {
        this.pending = index;
        this.attempts = 0;
        this.lastWrong = null;
        this.input.clear();
        this.quiz.startTimer(puzzle.level, this.simTimeMs);
        this.dirty = true;
      }
    }
    return false;
  };

  /** Hand-placed scenery beats the hash; everywhere else the hash decides. */
  private readonly placedDecor = new Map<string, DecorKind>(
    PRINCESS_DECOR.map(([col, row, kind]) => [keyOf(col, row), kind as DecorKind]),
  );

  private decorFor(col: number, row: number): DecorKind | null {
    return this.placedDecor.get(keyOf(col, row)) ?? decorAt(col, row);
  }

  private render() {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (this.status !== "ready") return;

    const { camX, camY } = this.camera();

    // Cull to the visible window, exactly what TileManager.draw does -- it is
    // what keeps 2500 tiles per frame cheap.
    const startCol = Math.max(0, Math.floor(camX / TILE_SIZE));
    const endCol = Math.min(WORLD_COLS - 1, Math.floor((camX + this.viewW) / TILE_SIZE));
    const startRow = Math.max(0, Math.floor(camY / TILE_SIZE));
    const endRow = Math.min(WORLD_ROWS - 1, Math.floor((camY + this.viewH) / TILE_SIZE));

    // Draw order matches GamePanel.paintComponent: tiles, then objects, then
    // the player. Objects sit on top of the letters, which is what hides them.
    const art = this.art;
    if (!art) return;

    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        const tile = tileAt(col, row);
        const variant = variantOf(col, row);
        const img =
          tile.letter !== null ? art.letter(tile.letter, variant) : art.tile(tile.kind, variant);
        if (img) {
          ctx.drawImage(img, col * TILE_SIZE - camX, row * TILE_SIZE - camY, TILE_SIZE, TILE_SIZE);
        }

        // Scenery on top of the grass. Restricted to blocking tiles so the
        // corridor never picks up anything the player might read as an obstacle.
        if (tile.kind === "grass") {
          const kind = this.decorFor(col, row);
          if (kind) {
            ctx.drawImage(
              art.decor(kind, decorVariantOf(col, row)),
              col * TILE_SIZE - camX,
              row * TILE_SIZE - camY,
              TILE_SIZE,
              TILE_SIZE,
            );
          }
        }
      }
    }

    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        const obj = this.objects.get(keyOf(col, row));
        if (!obj) continue;
        // Unlocked-but-not-yet-walked gates use the open-ring slab, so after
        // answering a question it is obvious which stretch just opened up.
        const img =
          obj.kind === "door" ? art.door() : art.gate(this.puzzles.isUnlocked(col, row));
        ctx.drawImage(img, obj.worldX - camX, obj.worldY - camY, TILE_SIZE, TILE_SIZE);
      }
    }

    // The princess, between the objects and the player so the warrior walks in
    // front of her when he finally arrives.
    const [pCol, pRow] = PRINCESS_TILE;
    if (pCol >= startCol && pCol <= endCol && pRow >= startRow && pRow <= endRow) {
      ctx.drawImage(
        art.princess(this.finished),
        pCol * TILE_SIZE - camX,
        pRow * TILE_SIZE - camY,
        TILE_SIZE,
        TILE_SIZE,
      );
    }

    // Drawn from world position, not the screen centre: with the camera clamped
    // at the map edges the player is no longer always in the middle.
    const sprite = this.images[WARRIOR_SRC(this.player.direction, this.player.spriteNum)];
    if (sprite) {
      ctx.drawImage(
        sprite,
        this.player.worldX - camX,
        this.player.worldY - camY,
        TILE_SIZE,
        TILE_SIZE,
      );
    }

    if (this.showMap) this.renderMinimap(ctx);
  }

  /**
   * Corner minimap.
   *
   * Drawn onto the game canvas rather than a React component: the player dot
   * moves every tick, and pushing that through a snapshot would re-render React
   * sixty times a second. The corridor is one tile wide and the viewport shows
   * 16x12 of a 50x50 world, so without this you are navigating a maze through a
   * letterbox.
   */
  private renderMinimap(ctx: CanvasRenderingContext2D) {
    const dot = 3;
    const pad = 8;
    const size = WORLD_COLS * dot;
    const x0 = this.viewW - size - pad;
    const y0 = pad;

    ctx.fillStyle = "rgba(11, 10, 16, 0.82)";
    ctx.fillRect(x0 - 4, y0 - 4, size + 8, size + 8);
    ctx.strokeStyle = "rgba(155, 147, 180, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 - 3.5, y0 - 3.5, size + 7, size + 7);

    for (const [col, row] of this.walkableCells) {
      const obj = this.objects.get(keyOf(col, row));
      let colour: string;
      if (!obj) {
        colour = "#c9ac7c"; // cleared path
      } else if (obj.kind === "door") {
        colour = "#e0574f";
      } else if (this.puzzles.isUnlocked(col, row)) {
        colour = "#c1934a"; // answered, not yet walked
      } else {
        colour = "#4b4468"; // still sealed
      }
      ctx.fillStyle = colour;
      ctx.fillRect(x0 + col * dot, y0 + row * dot, dot, dot);
    }

    // The princess, so the map reads as a route to somewhere rather than a maze
    // for its own sake.
    ctx.fillStyle = "#d9538c";
    ctx.fillRect(
      x0 + PRINCESS_TILE[0] * dot - 1,
      y0 + PRINCESS_TILE[1] * dot - 1,
      dot + 2,
      dot + 2,
    );

    const pc = Math.floor(this.player.worldX / TILE_SIZE);
    const pr = Math.floor(this.player.worldY / TILE_SIZE);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x0 + pc * dot - 1, y0 + pr * dot - 1, dot + 2, dot + 2);
  }

  /**
   * Which letters of a word the player is entitled to see.
   *
   * Two sources. A tile whose gate is already gone is a letter painted on the
   * map in front of them -- withholding it would be theatre, and surfacing it
   * is what makes crossings pay off the way they do in a real crossword.
   * Beyond those, hints fill in the leftmost blanks, one per hint.
   */
  private patternFor(puzzle: (typeof PUZZLES)[number], hintsUsed: number) {
    let budget = hintsUsed;
    return puzzle.cells.map(([col, row], i) => {
      if (!this.objects.has(keyOf(col, row))) return puzzle.text[i];
      if (budget > 0) {
        budget--;
        return puzzle.text[i];
      }
      return null;
    });
  }

  private emit() {
    this.dirty = false;
    const col = Math.floor(this.player.worldX / TILE_SIZE);
    const row = Math.floor(this.player.worldY / TILE_SIZE);
    const level = levelAt(
      Math.min(Math.max(col, 0), WORLD_COLS - 1),
      Math.min(Math.max(row, 0), WORLD_ROWS - 1),
    );

    // emit() only runs when something actually changed, which makes it the right
    // place to drive audio state -- both calls are no-ops if nothing moved.
    this.audio.setLevel(level);
    this.audio.setSuspended(this.paused || this.pending !== null);

    const words: WordStatus[] = PUZZLES.map((p, index) => {
      const solved = this.puzzles.isSolved(index);
      const found = this.tracker.isFound(p.wordIndex);
      return {
        index,
        level: p.level,
        length: p.text.length,
        solved,
        found,
        // Withheld until solved, so the answers are not sitting in the DOM.
        text: solved || found ? p.text : null,
      };
    });

    const pending = this.pending === null ? null : PUZZLES[this.pending];
    const hintsUsed = this.pending === null ? 0 : this.hints.get(this.pending) ?? 0;
    // Inventory hint reveals stack with per-word ones for what the pattern
    // shows, but stay out of `hintsUsed`/`hintsLeft` -- those still describe
    // only the per-word budget, per the "keep it completely separate" rule.
    const inventoryHintsUsed =
      this.pending === null ? 0 : this.inventoryHintReveals.get(this.pending) ?? 0;

    this.onSnapshot({
      status: this.status,
      progress: this.progress,
      error: this.error,
      paused: this.paused,
      level,
      levelName: levelById(level).name,
      objectsRemaining: this.objects.size,
      objectsTotal: this.objectsTotal,
      solvedCount: this.puzzles.solved.size,
      hintsSpent: this.hintsSpent,
      muted: this.audio.isMuted,
      stages: LEVELS.map((lvl) => {
        const inStage = PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === lvl.id);
        const solved = inStage.filter((e) => this.puzzles.isSolved(e.i)).length;
        const previous = LEVELS.find((l) => l.id === lvl.id - 1);
        return {
          id: lvl.id,
          name: lvl.name,
          solved,
          total: inStage.length,
          unlocked: !previous || this.isStageComplete(previous.id),
          complete: solved === inStage.length,
        };
      }),
      stageCleared: this.stageCleared,
      stageClearedTimeMs: this.stageClearedTimeMs,
      notice: this.notice,
      noticeSeq: this.noticeSeq,
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      wordsFound: words.filter((w) => w.found).length,
      wordsTotal: words.length,
      words,
      lastFound: this.lastFound,
      question: pending
        ? {
            index: this.pending as number,
            clue: pending.clue,
            length: pending.text.length,
            level: pending.level,
            attempts: this.attempts,
            lastWrong: this.lastWrong,
            pattern: this.patternFor(pending, hintsUsed + inventoryHintsUsed),
            hintsUsed,
            hintsLeft: hintBudget(pending.text.length) - hintsUsed,
          }
        : null,
      speedBonusPending: this.speedBonusPending,
      inventoryHints: this.quiz.hints,
      inventoryTimeBoosts: this.quiz.timeBoosts,
      inventorySkipTokens: this.quiz.skipTokens,
      inventoryItemsUsed: this.quiz.inventoryItemsUsed,
      runBadgeTier: this.runBadgeTier,
      bestBadgeTier: this.bestBadgeTier,
      runTimeMs: this.runTimeMs,
      bestTimeMs: this.bestTimeMs,
      cheat: this.cheat,
      cheatPrompt: this.cheatPrompt,
      revealSeq: this.revealSeq,
    });
  }
}

export const emptySnapshot = (): GameSnapshot => ({
  status: "loading",
  progress: 0,
  error: null,
  paused: false,
  level: 1,
  levelName: LEVELS[0].name,
  objectsRemaining: 0,
  objectsTotal: 0,
  solvedCount: 0,
  hintsSpent: 0,
  muted: storedMuted(),
  stages: LEVELS.map((l) => ({
    id: l.id,
    name: l.name,
    solved: 0,
    total: PUZZLES.filter((p) => p.level === l.id).length,
    unlocked: l.id === 1,
    complete: false,
  })),
  stageCleared: null,
  stageClearedTimeMs: null,
  notice: null,
  noticeSeq: 0,
  score: 0,
  streak: 0,
  bestStreak: 0,
  wordsFound: 0,
  wordsTotal: PUZZLES.length,
  words: [],
  lastFound: null,
  question: null,
  speedBonusPending: false,
  inventoryHints: 0,
  inventoryTimeBoosts: 0,
  inventorySkipTokens: 0,
  inventoryItemsUsed: 0,
  runBadgeTier: null,
  bestBadgeTier: storedBadgeTier(),
  runTimeMs: null,
  bestTimeMs: storedBestTimeMs(),
  cheat: false,
  cheatPrompt: false,
  revealSeq: 0,
});
