/** Tile id -> asset path, transcribed from TileManager.getTileImage(). */

export const LETTER_MIN = 35; // 'A'
export const LETTER_MAX = 60; // 'Z'

const TERRAIN: Record<number, string> = {
  10: "hole.png",
  11: "Ground1.3.png",
  12: "sample.png",
  13: "ground1.png",
  14: "Ground1.1.png",
  15: "Ground1.4.png",
  16: "Ground1.5.png",
  17: "Ground1.6.png",
  18: "empty.png",
  19: "Ground1.7.png",
  20: "Ground1.8.png",
  21: "Crystal.png",
  22: "Ground1.9.png",
  23: "Ground1.10.png",
  24: "Ground1.11.png",
  25: "Ground1.12.png",
  26: "Ground1.13.png",
  27: "Ground1.14.png",
  28: "Fire.png",
  29: "Ground1.15.png",
  30: "Ground1.16.png",
  31: "Ground1.17.png",
  32: "Ground1.18.png",
  33: "Grass.png",
  34: "Ground1.19.png",
};

export const TILE_SRC: Record<number, string> = Object.fromEntries([
  ...Object.entries(TERRAIN).map(([id, file]) => [id, `/assets/tiles/${file}`]),
  ...Array.from({ length: LETTER_MAX - LETTER_MIN + 1 }, (_, i) => [
    LETTER_MIN + i,
    `/assets/letters/${String.fromCharCode(65 + i)}.png`,
  ]),
]);

export const isLetterId = (id: number) => id >= LETTER_MIN && id <= LETTER_MAX;
export const letterOf = (id: number) => String.fromCharCode(65 + id - LETTER_MIN);

/**
 * Tile ids that block movement.
 *
 * Deliberately empty: every `tile[n].collision = true` in TileManager.java is
 * commented out, so in the original nothing but gates blocks the player. Making
 * terrain solid here would change how the game feels, so it stays a no-op --
 * but the collision path in collision.ts still reads this, so flagging an id
 * solid is all it takes to enable it.
 */
export const SOLID_TILE_IDS: ReadonlySet<number> = new Set<number>();
