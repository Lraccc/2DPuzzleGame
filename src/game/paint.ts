import { TILE_SIZE } from "./constants";
import type { TileKind } from "./terrain";

/**
 * Tile art, drawn in code rather than loaded from PNGs.
 *
 * The original Java shipped 51 mismatched tile images (31x30 up to 162x159, all
 * squashed to 48x48). Painting instead gives one coherent palette, keeps the
 * walkable path unmistakably brighter than the scenery -- which matters now
 * that everything else blocks -- and makes adding a tile kind a function rather
 * than an art commission.
 *
 * Everything is rendered once into small offscreen canvases at startup and then
 * blitted, so the per-frame cost is the same as an image atlas.
 */

/** Deterministic per-tile variation, so speckles never shimmer between frames. */
const VARIANTS = 4;

function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Stable hash of a cell, used to pick its variant. */
export const variantOf = (col: number, row: number) =>
  ((col * 73856093) ^ (row * 19349663)) >>> 0 & (VARIANTS - 1);

const P = {
  floor: "#c9ac7c",
  floorAlt: "#bd9f6d",
  grout: "#8d7149",
  floorEdge: "#e0c795",

  wall: "#3a3450",
  wallTop: "#575081",
  wallLine: "#282340",

  rock: "#18151f",
  rockSpeck: "#2a2539",

  ash: "#2b2028",
  ashSpeck: "#3e3034",
  ashEmber: "#7a3a22",

  grass: "#2c5236",
  grassTuft: "#43784a",
  grassDark: "#1f3c28",

  crystal: "#7fdcee",
  crystalDeep: "#3990a9",

  lavaCrust: "#48201a",
  lavaHot: "#ff7a2f",
  lavaCore: "#ffcc6b",

  ink: "#2c2216",
  inkLight: "#e6d3ad",

  gate: "#484160",
  gateTop: "#615889",
  gateLine: "#2c2743",
  gateRune: "#9f96c2",

  gateOpen: "#8a6733",
  gateOpenTop: "#c1934a",
  gateOpenRune: "#ffdca3",

  doorFrame: "#241722",
  doorPanel: "#5c2b2b",
  doorBar: "#8f4038",
  doorLock: "#e0574f",
};

type Painter = (ctx: CanvasRenderingContext2D, size: number, seed: number) => void;

const speckle = (
  ctx: CanvasRenderingContext2D,
  size: number,
  seed: number,
  color: string,
  count: number,
  max: number,
) => {
  const rand = rng(seed);
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const w = 1 + Math.floor(rand() * max);
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), w, w);
  }
};

/** Flagstone path. Deliberately the brightest thing on screen -- it is the only
 *  surface the player can stand on. */
const paintFloor: Painter = (ctx, size, seed) => {
  const rand = rng(seed);
  ctx.fillStyle = P.floor;
  ctx.fillRect(0, 0, size, size);

  const half = size / 2;
  ctx.fillStyle = P.floorAlt;
  if (rand() > 0.5) ctx.fillRect(0, 0, half, half);
  if (rand() > 0.5) ctx.fillRect(half, half, half, half);

  ctx.strokeStyle = P.grout;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.stroke();

  ctx.fillStyle = P.floorEdge;
  ctx.fillRect(0, 0, size, 1);
  ctx.fillRect(0, half + 1, size, 1);
  speckle(ctx, size, seed + 7, P.grout, 6, 2);
};

const paintWall: Painter = (ctx, size, seed) => {
  ctx.fillStyle = P.wall;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = P.wallTop;
  ctx.fillRect(0, 0, size, Math.round(size * 0.22));

  ctx.fillStyle = P.wallLine;
  const third = Math.round(size / 3);
  ctx.fillRect(0, third, size, 2);
  ctx.fillRect(0, third * 2, size, 2);
  // Offset the vertical joints row to row so the courses read as brickwork.
  const offset = seed % 2 === 0 ? size / 2 : size / 4;
  ctx.fillRect(offset, third, 2, third);
  ctx.fillRect((offset + size / 2) % size, third * 2, 2, size - third * 2);
  speckle(ctx, size, seed + 3, P.wallLine, 5, 2);
};

const paintRock: Painter = (ctx, size, seed) => {
  ctx.fillStyle = P.rock;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, seed, P.rockSpeck, 14, 3);
};

const paintAsh: Painter = (ctx, size, seed) => {
  ctx.fillStyle = P.ash;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, seed, P.ashSpeck, 16, 3);
  speckle(ctx, size, seed + 11, P.ashEmber, 3, 2);
};

const paintGrass: Painter = (ctx, size, seed) => {
  const rand = rng(seed);
  ctx.fillStyle = P.grass;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, seed + 5, P.grassDark, 10, 4);
  ctx.strokeStyle = P.grassTuft;
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() > 0.5 ? 2 : -2), y - 4);
    ctx.stroke();
  }
};

const paintCrystal: Painter = (ctx, size, seed) => {
  paintRock(ctx, size, seed);
  const rand = rng(seed + 21);
  const shards = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < shards; i++) {
    const cx = size * (0.25 + rand() * 0.5);
    const cy = size * (0.35 + rand() * 0.45);
    const h = size * (0.28 + rand() * 0.24);
    const w = h * 0.42;
    ctx.fillStyle = P.crystalDeep;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx, cy + h * 0.32);
    ctx.lineTo(cx - w, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = P.crystal;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w * 0.35, cy);
    ctx.lineTo(cx, cy + h * 0.3);
    ctx.closePath();
    ctx.fill();
  }
};

/**
 * Molten base with dark crust plates floating on top, rather than the reverse.
 * Drawing dark-with-hot-dots reads as gravel; this reads as lava.
 */
const paintLava: Painter = (ctx, size, seed) => {
  const rand = rng(seed + 41);
  ctx.fillStyle = P.lavaHot;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = P.lavaCore;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, size * 0.22, size * 0.14, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = P.lavaCrust;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(
      rand() * size,
      rand() * size,
      size * (0.16 + rand() * 0.14),
      size * (0.12 + rand() * 0.12),
      rand() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
};

const PAINTERS: Partial<Record<TileKind, Painter>> = {
  floor: paintFloor,
  wall: paintWall,
  rock: paintRock,
  ash: paintAsh,
  grass: paintGrass,
  crystal: paintCrystal,
  lava: paintLava,
};

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable in this browser.");
  return [canvas, ctx];
}

export interface TileArt {
  /** Terrain, by kind and variant. Letters use the `letter` lookup instead. */
  tile(kind: TileKind, variant: number): HTMLCanvasElement | null;
  letter(ch: string, variant: number): HTMLCanvasElement;
  gate(unlocked: boolean): HTMLCanvasElement;
  door(): HTMLCanvasElement;
}

/** Builds every tile image once. Call after fonts are ready so letters render. */
export function buildTileArt(size = TILE_SIZE): TileArt {
  const tiles = new Map<string, HTMLCanvasElement>();

  for (const [kind, painter] of Object.entries(PAINTERS) as [TileKind, Painter][]) {
    for (let v = 0; v < VARIANTS; v++) {
      const [canvas, ctx] = makeCanvas(size);
      painter(ctx, size, v * 977 + kind.length * 31);
      tiles.set(`${kind}:${v}`, canvas);
    }
  }

  // Letters sit on the same flagstone as the floor, so an uncovered word reads
  // as part of the path rather than as an obstacle.
  const letters = new Map<string, HTMLCanvasElement>();
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i);
    for (let v = 0; v < VARIANTS; v++) {
      const [canvas, ctx] = makeCanvas(size);
      paintFloor(ctx, size, v * 977 + 5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${Math.round(size * 0.66)}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
      ctx.fillStyle = P.inkLight;
      ctx.fillText(ch, size / 2, size / 2 + 2);
      ctx.fillStyle = P.ink;
      ctx.fillText(ch, size / 2, size / 2);
      letters.set(`${ch}:${v}`, canvas);
    }
  }

  const gates = new Map<string, HTMLCanvasElement>();
  for (const unlocked of [false, true]) {
    const [canvas, ctx] = makeCanvas(size);
    const base = unlocked ? P.gateOpen : P.gate;
    const top = unlocked ? P.gateOpenTop : P.gateTop;
    const rune = unlocked ? P.gateOpenRune : P.gateRune;

    ctx.fillStyle = P.gateLine;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = base;
    ctx.fillRect(2, 2, size - 4, size - 4);
    ctx.fillStyle = top;
    ctx.fillRect(2, 2, size - 4, Math.round(size * 0.18));

    // A ring for locked, an open ring for unlocked -- readable at a glance even
    // for a player who cannot distinguish the two slab colours.
    ctx.strokeStyle = rune;
    ctx.lineWidth = 3;
    ctx.beginPath();
    const r = size * 0.18;
    if (unlocked) ctx.arc(size / 2, size * 0.58, r, Math.PI * 0.75, Math.PI * 0.25);
    else ctx.arc(size / 2, size * 0.58, r, 0, Math.PI * 2);
    ctx.stroke();
    gates.set(String(unlocked), canvas);
  }

  // The stage door. Barred and unmistakably different from a word gate -- it is
  // the one obstacle no answer will open, only finishing the region will.
  const [doorCanvas, dctx] = makeCanvas(size);
  dctx.fillStyle = P.doorFrame;
  dctx.fillRect(0, 0, size, size);
  dctx.fillStyle = P.doorPanel;
  dctx.fillRect(4, 4, size - 8, size - 8);
  dctx.fillStyle = P.doorBar;
  for (let i = 0; i < 3; i++) {
    dctx.fillRect(8 + i * 12, 6, 5, size - 12);
  }
  dctx.fillStyle = P.doorLock;
  dctx.fillRect(6, size / 2 - 4, size - 12, 8);
  dctx.fillStyle = P.doorFrame;
  dctx.beginPath();
  dctx.arc(size / 2, size / 2, 5, 0, Math.PI * 2);
  dctx.fill();

  return {
    tile: (kind, variant) => tiles.get(`${kind}:${variant}`) ?? null,
    letter: (ch, variant) => letters.get(`${ch}:${variant}`) ?? letters.get("A:0")!,
    gate: (unlocked) => gates.get(String(unlocked))!,
    door: () => doorCanvas,
  };
}
