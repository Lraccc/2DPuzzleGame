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

  trunk: "#4a3524",
  trunkDark: "#33231a",
  canopy: "#357a3f",
  canopyDark: "#204b28",
  canopyLight: "#4f9b56",
  fern: "#3d8a4a",
  stone: "#6b6b74",
  stoneDark: "#4a4a52",
  petalWhite: "#efeddc",
  petalGold: "#e8bf52",
  petalPink: "#e88bb4",
  petalRose: "#ff9ec4",

  gown: "#d9538c",
  gownDark: "#a33267",
  gownTrim: "#ffd9e8",
  hair: "#f2c14e",
  hairDark: "#c8912c",
  skin: "#f5cba8",
  crown: "#ffd76b",
  vine: "#2f5f38",
  vineDark: "#1d3f26",
  halo: "#ffe9a8",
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

/**
 * Scenery drawn on top of a blocking tile.
 *
 * The Overgrowth is 24 rows of grass with a one-tile corridor threaded through
 * it, and flat green reads as unfinished rather than open. These break it up.
 * They are decoration only -- decor never lands on a walkable tile, so nothing
 * here can be mistaken for something you are meant to path around.
 */
export type DecorKind = "tree" | "bush" | "fern" | "flower" | "stone" | "log" | "bloom";

const DECOR_VARIANTS = 2;

/**
 * Which decoration belongs on a tile, if any.
 *
 * A stable hash for the same reason variantOf is one: rolling this per frame
 * would make the whole forest crawl. Weighted so the ground cover is mostly
 * small -- a field of evenly spaced trees looks placed rather than grown.
 */
export function decorAt(col: number, row: number): DecorKind | null {
  const h = ((col * 2654435761) ^ (row * 40503 + 17)) >>> 0;
  const bucket = h % 100;
  if (bucket < 12) return "tree";
  if (bucket < 20) return "bush";
  if (bucket < 28) return "fern";
  if (bucket < 34) return "flower";
  if (bucket < 38) return "stone";
  if (bucket < 40) return "log";
  return null;
}

export const decorVariantOf = (col: number, row: number) =>
  (((col * 374761393) ^ (row * 668265263)) >>> 0) % DECOR_VARIANTS;

/** Decor is drawn over the tile, so these paint onto a transparent canvas. */
const DECOR_PAINTERS: Record<DecorKind, Painter> = {
  tree: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    const lean = rand() > 0.5 ? 1 : -1;
    ctx.fillStyle = P.trunkDark;
    ctx.fillRect(7 * u, 8 * u, 2.4 * u, 8 * u);
    ctx.fillStyle = P.trunk;
    ctx.fillRect(7 * u, 8 * u, 1.2 * u, 8 * u);
    // Three overlapping blobs read as a canopy at this size; a circle does not.
    const blob = (cx: number, cy: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx * u, cy * u, r * u, 0, Math.PI * 2);
      ctx.fill();
    };
    blob(8, 6, 4.6, P.canopyDark);
    blob(8 + lean, 5, 3.6, P.canopy);
    blob(7 + lean, 4, 2.2, P.canopyLight);
  },
  bush: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    ctx.fillStyle = P.canopyDark;
    for (let i = 0; i < 4; i++) {
      const x = 3 + rand() * 9;
      const y = 8 + rand() * 4;
      ctx.beginPath();
      ctx.arc(x * u, y * u, (2 + rand() * 1.4) * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = P.canopy;
    ctx.beginPath();
    ctx.arc(7 * u, 9.5 * u, 2.4 * u, 0, Math.PI * 2);
    ctx.fill();
  },
  fern: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    ctx.strokeStyle = P.fern;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const x = (3 + rand() * 10) * u;
      const y = (13 + rand() * 2) * u;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 5 * u, y - 4 * u, x + (rand() - 0.5) * 8 * u, y - 7 * u);
      ctx.stroke();
    }
  },
  flower: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    for (let i = 0; i < 4; i++) {
      const x = (3 + rand() * 10) * u;
      const y = (12 + rand() * 3) * u;
      ctx.strokeStyle = P.fern;
      ctx.lineWidth = Math.max(1, u);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 3 * u);
      ctx.stroke();
      ctx.fillStyle = rand() > 0.5 ? P.petalWhite : P.petalGold;
      ctx.beginPath();
      ctx.arc(x, y - 3.8 * u, 1.2 * u, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  stone: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    for (let i = 0; i < 3; i++) {
      const x = (3 + rand() * 9) * u;
      const y = (9 + rand() * 4) * u;
      const r = (1.4 + rand() * 1.6) * u;
      ctx.fillStyle = P.stoneDark;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.stone;
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  log: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    const y = (10 + rand() * 3) * u;
    ctx.fillStyle = P.trunkDark;
    ctx.fillRect(2 * u, y, 12 * u, 3.2 * u);
    ctx.fillStyle = P.trunk;
    ctx.fillRect(2 * u, y, 12 * u, 1.6 * u);
    ctx.fillStyle = P.trunkDark;
    ctx.beginPath();
    ctx.arc(13 * u, y + 1.6 * u, 1.6 * u, 0, Math.PI * 2);
    ctx.fill();
  },
  // Only used around the princess, which is why it is the one bright thing out
  // there -- it marks the grove as tended rather than overgrown.
  bloom: (ctx, size, seed) => {
    const u = size / 16;
    const rand = rng(seed);
    for (let i = 0; i < 5; i++) {
      const x = (2.5 + rand() * 11) * u;
      const y = (11 + rand() * 4) * u;
      ctx.strokeStyle = P.fern;
      ctx.lineWidth = Math.max(1, u);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 4 * u);
      ctx.stroke();
      const petal = rand() > 0.4 ? P.petalRose : P.petalPink;
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = petal;
        ctx.beginPath();
        ctx.arc(
          x + Math.cos((k * Math.PI) / 2) * 1.3 * u,
          y - 4.6 * u + Math.sin((k * Math.PI) / 2) * 1.3 * u,
          1.05 * u,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = P.petalGold;
      ctx.beginPath();
      ctx.arc(x, y - 4.6 * u, 0.9 * u, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};

export interface TileArt {
  /** Terrain, by kind and variant. Letters use the `letter` lookup instead. */
  tile(kind: TileKind, variant: number): HTMLCanvasElement | null;
  letter(ch: string, variant: number): HTMLCanvasElement;
  gate(unlocked: boolean): HTMLCanvasElement;
  door(): HTMLCanvasElement;
  /** The goal at the end of The Overgrowth. Bound by vines until rescued. */
  princess(rescued: boolean): HTMLCanvasElement;
  decor(kind: DecorKind, variant: number): HTMLCanvasElement;
}

/**
 * The princess, drawn a tile tall at the end of the last region.
 *
 * She is render-only decoration, never a GameObject -- adding one would change
 * the 303-object and 320-walkable-cell counts that extract and verify both
 * assert, and she is a destination rather than an obstacle.
 */
const paintPrincess = (ctx: CanvasRenderingContext2D, size: number, rescued: boolean) => {
  const u = size / 16; // the art is laid out on the original 16px grid
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x * u), Math.round(y * u), Math.ceil(w * u), Math.ceil(h * u));
  };

  // A warm halo once she is free, so the change is visible from a tile away.
  if (rescued) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,233,168,0.55)");
    g.addColorStop(1, "rgba(255,233,168,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Gown: a trapezoid built from stacked rows, widening toward the hem.
  for (let i = 0; i < 6; i++) {
    const w = 4 + i;
    px(8 - w / 2, 9 + i, w, 1, i % 2 === 0 ? P.gown : P.gownDark);
  }
  px(4, 14, 8, 1, P.gownTrim);
  px(6, 7, 4, 3, P.gown);

  // Hair falling either side of the face, then the face itself.
  px(5, 3, 6, 5, P.hair);
  px(5, 5, 1, 4, P.hairDark);
  px(10, 5, 1, 4, P.hairDark);
  px(6, 4, 4, 3, P.skin);
  px(7, 5, 1, 1, P.gownDark);
  px(9, 5, 1, 1, P.gownDark);

  // Crown.
  px(5, 2, 6, 1, P.crown);
  px(5, 1, 1, 1, P.crown);
  px(8, 1, 1, 1, P.crown);
  px(10, 1, 1, 1, P.crown);

  // Arms: bound in front while captive, raised once free.
  if (rescued) {
    px(3, 6, 2, 2, P.skin);
    px(11, 6, 2, 2, P.skin);
  } else {
    px(4, 8, 8, 2, P.vine);
    px(4, 9, 8, 1, P.vineDark);
    px(3, 7, 1, 4, P.vineDark);
    px(12, 7, 1, 4, P.vineDark);
  }
};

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

  // Captive and rescued, so the state change costs nothing at draw time.
  const princesses = new Map<string, HTMLCanvasElement>();
  for (const rescued of [false, true]) {
    const [canvas, pctx] = makeCanvas(size);
    paintPrincess(pctx, size, rescued);
    princesses.set(String(rescued), canvas);
  }

  const decors = new Map<string, HTMLCanvasElement>();
  for (const [kind, painter] of Object.entries(DECOR_PAINTERS) as [DecorKind, Painter][]) {
    for (let v = 0; v < DECOR_VARIANTS; v++) {
      const [canvas, dctx2] = makeCanvas(size);
      painter(dctx2, size, v * 613 + kind.length * 97);
      decors.set(`${kind}:${v}`, canvas);
    }
  }

  return {
    tile: (kind, variant) => tiles.get(`${kind}:${variant}`) ?? null,
    letter: (ch, variant) => letters.get(`${ch}:${variant}`) ?? letters.get("A:0")!,
    gate: (unlocked) => gates.get(String(unlocked))!,
    door: () => doorCanvas,
    princess: (rescued) => princesses.get(String(rescued))!,
    decor: (kind, variant) => decors.get(`${kind}:${variant}`) ?? decors.get(`${kind}:0`)!,
  };
}
