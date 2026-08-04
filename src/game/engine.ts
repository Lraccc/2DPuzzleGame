import {
  PLAYER_SCREEN_X,
  PLAYER_SCREEN_Y,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  TICK_MS,
  TILE_SIZE,
  WORLD_COLS,
  WORLD_ROWS,
} from "./constants";
import { WARRIOR_SRC, loadAssets, type ImageBank } from "./assets";
import { InputController } from "./input";
import { LEVELS, levelAt, levelById } from "./levels";
import { createObjects, keyOf, type GameObject } from "./objects";
import { buildTileArt, variantOf, type TileArt } from "./paint";
import { Player } from "./player";
import { tileAt } from "./terrain";
import { PUZZLES, PuzzleState, WordTracker, hintBudget, missingClues } from "./words";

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

export interface GameSnapshot {
  status: "loading" | "ready" | "error";
  progress: number;
  error: string | null;
  paused: boolean;
  level: 1 | 2 | 3;
  levelName: string;
  objectsRemaining: number;
  objectsTotal: number;
  solvedCount: number;
  /** Hints spent across the whole run, shown in the HUD as a soft cost. */
  hintsSpent: number;
  wordsFound: number;
  wordsTotal: number;
  words: WordStatus[];
  lastFound: string | null;
  /** Non-null while a question is open; the simulation is suspended. */
  question: QuestionPrompt | null;
  revealSeq: number;
}

export class GameEngine {
  private ctx: CanvasRenderingContext2D | null = null;
  private images: ImageBank = {};
  private art: TileArt | null = null;
  private objects = createObjects();
  private readonly objectsTotal = this.objects.size;
  private tracker = new WordTracker();
  private puzzles = new PuzzleState();
  private player = new Player(...LEVELS[0].spawn);
  readonly input = new InputController();

  private raf = 0;
  private accumulator = 0;
  private lastTime = 0;
  private running = false;
  private paused = false;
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

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onSnapshot: (s: GameSnapshot) => void,
  ) {
    this.input.onPause = () => this.togglePause();
  }

  async start() {
    this.canvas.width = SCREEN_WIDTH;
    this.canvas.height = SCREEN_HEIGHT;
    this.ctx = this.canvas.getContext("2d");
    if (!this.ctx) {
      this.fail("Canvas 2D is unavailable in this browser.");
      return;
    }
    // Nearest-neighbour keeps the 16px source art crisp when scaled 3x.
    this.ctx.imageSmoothingEnabled = false;

    const missing = missingClues();
    if (missing.length > 0) {
      // A word with no clue is unanswerable, which walls off part of the map.
      console.error(`Words with no clue in clues.ts: ${missing.join(", ")}`);
    }

    this.input.attach();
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

    this.art = buildTileArt();

    this.status = "ready";
    this.running = true;
    this.dirty = true;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    this.ctx = null;
    cancelAnimationFrame(this.raf);
    this.input.detach();
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
  }

  togglePause() {
    if (this.status !== "ready") return;
    if (this.pending !== null) return; // Esc belongs to the modal while it is open
    this.setPaused(!this.paused);
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) this.input.clear();
    this.dirty = true;
  }

  /**
   * Submit an answer to the open question.
   * @returns true if it was accepted, which unlocks that word's tiles.
   */
  answerQuestion(value: string): boolean {
    if (this.pending === null) return false;
    if (this.puzzles.answer(this.pending, value)) {
      this.pending = null;
      this.attempts = 0;
      this.lastWrong = null;
      this.dirty = true;
      return true;
    }
    this.attempts++;
    this.lastWrong = value;
    this.dirty = true;
    return false;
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
    const puzzle = PUZZLES[this.pending];
    const used = this.hints.get(this.pending) ?? 0;
    if (used >= hintBudget(puzzle.text.length)) return false;
    this.hints.set(this.pending, used + 1);
    this.hintsSpent++;
    this.dirty = true;
    return true;
  }

  /** Walk away without answering. The tiles stay locked. */
  dismissQuestion() {
    if (this.pending === null) return;
    this.pending = null;
    this.attempts = 0;
    this.lastWrong = null;
    this.input.clear();
    this.dirty = true;
  }

  /** The three levels are regions of one map, so warping is just a teleport. */
  warpTo(levelId: number) {
    const level = levelById(levelId);
    this.player.placeAt(...level.spawn);
    this.dismissQuestion();
    this.input.clear();
    this.dirty = true;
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
    this.setPaused(false);
    this.input.clear();
    this.dirty = true;
  }

  private readonly onVisibilityChange = () => {
    if (document.hidden) this.setPaused(true);
  };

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

    const suspended = this.paused || this.pending !== null;
    while (this.accumulator >= TICK_MS) {
      if (!suspended) this.player.update(this.input.state, this.objects, this.onTouch);
      this.accumulator -= TICK_MS;
    }

    this.render();
    if (this.dirty) this.emit();
  };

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
        this.dirty = true;
      }
    }
    return false;
  };

  private render() {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

    if (this.status !== "ready") return;

    const camX = this.player.worldX - PLAYER_SCREEN_X;
    const camY = this.player.worldY - PLAYER_SCREEN_Y;

    // Cull to the visible window, exactly what TileManager.draw does -- it is
    // what keeps 2500 tiles per frame cheap.
    const startCol = Math.max(0, Math.floor(camX / TILE_SIZE));
    const endCol = Math.min(WORLD_COLS - 1, Math.floor((camX + SCREEN_WIDTH) / TILE_SIZE));
    const startRow = Math.max(0, Math.floor(camY / TILE_SIZE));
    const endRow = Math.min(WORLD_ROWS - 1, Math.floor((camY + SCREEN_HEIGHT) / TILE_SIZE));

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
          ctx.drawImage(img, col * TILE_SIZE - camX, row * TILE_SIZE - camY);
        }
      }
    }

    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        const obj = this.objects.get(keyOf(col, row));
        if (!obj) continue;
        // Unlocked-but-not-yet-walked gates use the open-ring slab, so after
        // answering a question it is obvious which stretch just opened up.
        const img = art.gate(this.puzzles.isUnlocked(col, row));
        ctx.drawImage(img, obj.worldX - camX, obj.worldY - camY);
      }
    }

    const sprite = this.images[WARRIOR_SRC(this.player.direction, this.player.spriteNum)];
    if (sprite) {
      ctx.drawImage(sprite, PLAYER_SCREEN_X, PLAYER_SCREEN_Y, TILE_SIZE, TILE_SIZE);
    }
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
            pattern: this.patternFor(pending, hintsUsed),
            hintsUsed,
            hintsLeft: hintBudget(pending.text.length) - hintsUsed,
          }
        : null,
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
  wordsFound: 0,
  wordsTotal: PUZZLES.length,
  words: [],
  lastFound: null,
  question: null,
  revealSeq: 0,
});
