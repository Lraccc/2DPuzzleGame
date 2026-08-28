// Every value here is lifted from the Java original so the port plays identically.
// Sources are GamePanel.java and Warrior.java.

/** Source art is 16px; the Java scales it 3x at draw time. */
export const ORIGINAL_TILE_SIZE = 16;
export const SCALE = 3;
export const TILE_SIZE = ORIGINAL_TILE_SIZE * SCALE; // 48

/**
 * The Java's fixed viewport, kept as the fallback size before the canvas has
 * been measured.
 */
export const SCREEN_COLS = 16;
export const SCREEN_ROWS = 12;
export const SCREEN_WIDTH = TILE_SIZE * SCREEN_COLS; // 768
export const SCREEN_HEIGHT = TILE_SIZE * SCREEN_ROWS; // 576

/**
 * How far the viewport may grow when there is room for it.
 *
 * The view maps one world pixel to one CSS pixel at every size, so the art is
 * never scaled and never softens -- a bigger window simply shows more of the
 * map. The bounds stop a very large monitor from revealing so much of the maze
 * that navigating it stops being a puzzle, and a very small one from clipping
 * the player out of frame.
 */
export const MIN_VIEW_WIDTH = TILE_SIZE * 11;
export const MIN_VIEW_HEIGHT = TILE_SIZE * 8;
export const MAX_VIEW_WIDTH = TILE_SIZE * 30;
export const MAX_VIEW_HEIGHT = TILE_SIZE * 20;

/** Above 2x the extra backing pixels cost more than they show. */
export const MAX_PIXEL_RATIO = 2;

export const WORLD_COLS = 50;
export const WORLD_ROWS = 50;
export const WORLD_WIDTH = TILE_SIZE * WORLD_COLS; // 2400
export const WORLD_HEIGHT = TILE_SIZE * WORLD_ROWS; // 2400

/**
 * Pixels per tick, NOT per second. The Java loop is pinned to 60 FPS by
 * Thread.sleep, so this only stays correct if we drive update() from a fixed
 * timestep -- see engine.ts. On a 120Hz display a naive rAF port runs 2x fast.
 */
export const PLAYER_SPEED = 4;
export const TICK_MS = 1000 / 60;

/** Warrior.java: new Rectangle(8, 16, 32, 32), offset from worldX/worldY. */
export const HITBOX = { x: 8, y: 16, w: 32, h: 32 } as const;

/**
 * How far the player may be eased onto the tile grid to make a turn possible.
 * The corridors are one tile wide, so without this a turn only succeeds from 5
 * of the 12 sub-tile positions. Half a tile covers every case.
 */
export const CORNER_ASSIST = TILE_SIZE / 2;

/** The player never moves on screen; the world scrolls under them. */
export const PLAYER_SCREEN_X = SCREEN_WIDTH / 2 - TILE_SIZE / 2; // 360
export const PLAYER_SCREEN_Y = SCREEN_HEIGHT / 2 - TILE_SIZE / 2; // 264

/** Warrior.java: `if (spriteCounter > 10)` -- so the frame flips every 11 ticks. */
export const SPRITE_FRAME_TICKS = 11;

/** Warrior.java sets hasAccess = 9999 on pickup. Effectively unlimited. */
export const ACCESS_CHARGES = 9999;

export type Direction = "up" | "down" | "left" | "right";

/**
 * Timed quiz maps: per-region countdown, the full-lockout timeout penalty,
 * the speed-bonus reward, and the three inventory pools it and Gift Boxes
 * feed. See AGENT_SPEC.md's timed-quiz section for the full rules.
 */

/**
 * Countdown length per region, in ms. Difficulty changes ONLY via this --
 * the clues and words themselves are reused as-is.
 *
 * Keyed by plain `number` rather than `1 | 2 | 3` to match `HiddenWord.level`
 * (see src/game/data/words.ts, generated and untyped-narrow on purpose).
 */
export const QUESTION_DURATION_MS: Record<number, number> = {
  1: 30_000,
  2: 20_000,
  3: 10_000,
};

/** How long the whole game freezes behind the "Time's Up" overlay after a timeout. */
export const LOCKOUT_MS = 60_000;

/** A correct answer with MORE than this fraction of the question's time still left earns a speed bonus. */
export const SPEED_BONUS_TIME_FRACTION = 0.5;

/** One Time Boost, earned or spent, is worth this many extra ms on the open question's clock. */
export const TIME_BOOST_MS = 5_000;

/** What a Gift Box grants for each of its three choices. */
export const GIFT_BOX_HINTS = 2;
export const GIFT_BOX_TIME_BOOSTS = 2;
export const GIFT_BOX_SKIP_TOKENS = 1;
