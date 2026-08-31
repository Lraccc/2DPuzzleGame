import { WORDS, type HiddenWord } from "./data/words";
import { CLUES, normalizeAnswer } from "./clues";
import { keyOf } from "./objects";

/**
 * Tracks which hidden words have been fully uncovered.
 *
 * Every one of the 284 letter cells starts under an object, so a word is
 * "found" exactly when the last of its cells is cleared. Note this is separate
 * from being *solved* (see PuzzleState): answering a question unlocks a word's
 * tiles, but they still only clear as the player physically walks them, so a
 * word can be solved long before it is found.
 */
export class WordTracker {
  private readonly remaining: number[];
  private readonly byCell = new Map<string, number[]>();
  readonly found = new Set<number>();

  constructor(private readonly words: readonly HiddenWord[] = WORDS) {
    this.remaining = this.words.map((w) => w.cells.length);
    this.words.forEach((word, i) => {
      for (const [col, row] of word.cells) {
        const key = keyOf(col, row);
        const list = this.byCell.get(key);
        if (list) list.push(i);
        else this.byCell.set(key, [i]);
      }
    });
  }

  /** @returns the words completed by uncovering this cell, if any. */
  reveal(col: number, row: number): HiddenWord[] {
    const indices = this.byCell.get(keyOf(col, row));
    if (!indices) return [];
    const completed: HiddenWord[] = [];
    for (const i of indices) {
      if (this.remaining[i] === 0) continue;
      this.remaining[i]--;
      if (this.remaining[i] === 0) {
        this.found.add(i);
        completed.push(this.words[i]);
      }
    }
    return completed;
  }

  isFound(index: number) {
    return this.found.has(index);
  }

  reset() {
    this.found.clear();
    this.words.forEach((w, i) => {
      this.remaining[i] = w.cells.length;
    });
  }
}

/** A stable identity for a word run, safe against `npm run extract` reordering. */
export const wordId = (w: HiddenWord) => `${w.text}@${w.dir}${w.col},${w.row}`;

export interface Puzzle extends HiddenWord {
  id: string;
  /** Index into WORDS, for WordTracker. */
  wordIndex: number;
  clue: string;
  /** Normalized answers that count as correct, including the word itself. */
  accept: readonly string[];
}

/**
 * The answerable words. Excludes the 5 accidental cross-reads (GALA, ETHNIC,
 * SPIKE, RANGE, REPTILES) formed where two intended words intersect.
 */
export const PUZZLES: readonly Puzzle[] = WORDS.map((w, wordIndex) => ({ ...w, wordIndex }))
  .filter((w) => w.curated)
  .map((w) => {
    const id = wordId(w);
    const entry = CLUES[id];
    return {
      ...w,
      id,
      clue: entry?.clue ?? `(missing clue for ${id})`,
      accept: [w.text, ...(entry?.accept ?? [])].map(normalizeAnswer),
    };
  });

/** Word ids with no authored clue. Should always be empty; checked at startup. */
export const missingClues = (): string[] =>
  PUZZLES.filter((p) => !CLUES[p.id]).map((p) => p.id);

/**
 * Maps a `WordTracker`-completed word back to its `PUZZLES` index, by object
 * identity against the same `WORDS` array both are built from.
 *
 * Returns null for the 5 accidental cross-reads: they have no clue and no
 * entry in PUZZLES, so there is nothing to mark solved.
 */
const puzzleIndexByWord = new Map<HiddenWord, number>(
  PUZZLES.map((p, i) => [WORDS[p.wordIndex], i]),
);
export const puzzleIndexOf = (word: HiddenWord): number | null =>
  puzzleIndexByWord.get(word) ?? null;

/**
 * How many letters a player may buy as hints for a word.
 *
 * A third of the word, rounded down, and never fewer than one. Deliberately shy
 * of half: a hint should narrow the field, not hand over the answer. SEAL gets
 * 1, STRING 2, GREENHOUSE 3, UNDERSTANDABLE 4.
 */
export const hintBudget = (length: number) => Math.max(1, Math.floor(length / 3));

/**
 * Which words are solved, and therefore which gate tiles the player may clear.
 *
 * A tile is walkable if no curated word covers it (the 34 connector tiles that
 * link one word to the next) or if any word covering it has been solved.
 * Crossing letters are shared deliberately: solving STRING opens the G at (8,3)
 * that GATEWAY also runs through, exactly as a crossword grid behaves.
 */
export class PuzzleState {
  private readonly byCell = new Map<string, number[]>();
  readonly solved = new Set<number>();

  constructor(private readonly puzzles: readonly Puzzle[] = PUZZLES) {
    this.puzzles.forEach((puzzle, i) => {
      for (const [col, row] of puzzle.cells) {
        const key = keyOf(col, row);
        const list = this.byCell.get(key);
        if (list) list.push(i);
        else this.byCell.set(key, [i]);
      }
    });
  }

  /** True if the tile is a free connector or belongs to an already-solved word. */
  isUnlocked(col: number, row: number): boolean {
    const indices = this.byCell.get(keyOf(col, row));
    if (!indices) return true;
    return indices.some((i) => this.solved.has(i));
  }

  /** The question to ask for this tile, or null if it is already walkable. */
  puzzleAt(col: number, row: number): Puzzle | null {
    const indices = this.byCell.get(keyOf(col, row));
    if (!indices) return null;
    if (indices.some((i) => this.solved.has(i))) return null;
    return this.puzzles[indices[0]];
  }

  indexOf(id: string) {
    return this.puzzles.findIndex((p) => p.id === id);
  }

  isSolved(index: number) {
    return this.solved.has(index);
  }

  /** @returns true if the answer was accepted, and marks the word solved. */
  answer(index: number, value: string): boolean {
    const puzzle = this.puzzles[index];
    if (!puzzle) return false;
    if (!puzzle.accept.includes(normalizeAnswer(value))) return false;
    this.solved.add(index);
    return true;
  }

  /**
   * Mark a word solved without checking its accept list.
   *
   * Backs the Skip Token inventory item: the player gets the same unlock a
   * correct answer would give, without having submitted one. Kept separate
   * from `answer()` rather than adding a bypass flag to it, so the normal
   * "did they actually get it right" path can never be accidentally skipped.
   */
  forceSolve(index: number) {
    this.solved.add(index);
  }

  reset() {
    this.solved.clear();
  }
}
