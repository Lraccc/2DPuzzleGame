// Every value here is lifted from the Java original so the port plays identically.
// Sources are GamePanel.java and Warrior.java.

/** Source art is 16px; the Java scales it 3x at draw time. */
export const ORIGINAL_TILE_SIZE = 16;
export const SCALE = 3;
export const TILE_SIZE = ORIGINAL_TILE_SIZE * SCALE; // 48

export const SCREEN_COLS = 16;
export const SCREEN_ROWS = 12;
export const SCREEN_WIDTH = TILE_SIZE * SCREEN_COLS; // 768
export const SCREEN_HEIGHT = TILE_SIZE * SCREEN_ROWS; // 576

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
