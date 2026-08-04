/**
 * The only images left are the eight warrior frames.
 *
 * Terrain, letters and gates used to be 53 more PNGs carried over from the
 * Java; they are painted in code now (see paint.ts), which is why this loader
 * is so much smaller than the tile table in TileManager.getTileImage().
 */
export const WARRIOR_SRC = (dir: string, frame: 1 | 2) =>
  `/assets/warrior/warrior_${dir}${frame}.png`;

export type ImageBank = Readonly<Record<string, HTMLImageElement>>;

function allSources(): string[] {
  const srcs: string[] = [];
  for (const dir of ["up", "down", "left", "right"]) {
    srcs.push(WARRIOR_SRC(dir, 1), WARRIOR_SRC(dir, 2));
  }
  return srcs;
}

function loadImage(src: string): Promise<[string, HTMLImageElement]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve([src, img]);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

/**
 * Java's ImageIO.read is synchronous, so the original can build its tile table
 * inline in a constructor. In the browser every PNG is a network request, so
 * the game loop must not start until this resolves.
 *
 * @param onProgress fraction in [0, 1], for a loading bar.
 */
export async function loadAssets(
  onProgress?: (fraction: number) => void,
): Promise<ImageBank> {
  const srcs = allSources();
  let done = 0;
  const entries = await Promise.all(
    srcs.map(async (src) => {
      const entry = await loadImage(src);
      done++;
      onProgress?.(done / srcs.length);
      return entry;
    }),
  );
  return Object.fromEntries(entries);
}
