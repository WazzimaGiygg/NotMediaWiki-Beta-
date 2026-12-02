/**
 * Procedural seeded Super Mario TypeScript Beta playable reCAPTCHA stages.
 * Generates randomized, guaranteed-passable stage layouts from random seeds while preserving
 * NES color tokens, tile types, enemies, and WikiWorldWeb / Castelo themes from:
 * https://github.com/natashaivanovichlegasov-cpu/Super-Mario-TypeScript-Beta
 */

export type MarioPower = 'small' | 'super';

export type MarioState =
  | 'idle'
  | 'running'
  | 'skidding'
  | 'jumping'
  | 'falling'
  | 'pole_slide'
  | 'castle_walk'
  | 'castle_entered'
  | 'dead';

export type LevelTheme = 'overworld' | 'underground' | 'castle';

export type TileType =
  | 'ground'
  | 'underground_ground'
  | 'underground_brick'
  | 'brick'
  | 'question'
  | 'question_empty'
  | 'hard_block'
  | 'pipe_top_left'
  | 'pipe_top_right'
  | 'pipe_body_left'
  | 'pipe_body_right'
  | 'castle_brick'
  | 'castle_stone'
  | 'bridge'
  | 'lava'
  | 'axe'
  | 'exclam_yellow';

export type ItemContent = 'coin' | 'mushroom' | 'none';

export type EnemyType = 'goomba' | 'koopa' | 'red_koopa' | 'piranha' | 'lava_bubble' | 'bowser';

export interface Point {
  x: number;
  y: number;
}

export interface BlockTile {
  type: TileType;
  content: ItemContent;
  bumpOffset: number;
  bumpVel: number;
  coinsLeft?: number;
}

export interface EnemySpec {
  type: EnemyType;
  x: number;
  y: number;
  facing?: 'left' | 'right';
}

export interface FloatingPlatformSpec {
  x: number;
  y: number;
  width: number;
  height?: number;
  axis: 'horizontal' | 'vertical' | 'bob';
  range: number;
  speed: number;
  phase?: number;
}

export interface BridgeBounds {
  startTx: number;
  endTx: number;
  ty: number;
}

export interface LevelData {
  id: string;
  seed: number;
  seedCode: string;
  name: string;
  shortLabel: string;
  subtitle: string;
  theme: LevelTheme;
  biomeLabel: string;
  bgColor: string;
  width: number;
  height: number;
  tiles: (BlockTile | null)[][];
  enemies: EnemySpec[];
  coins: Point[];
  marioStart: Point;
  flagX: number;
  castleX: number;
  timeLimit: number;
  floatingPlatforms?: FloatingPlatformSpec[];
  bridgeBounds?: BridgeBounds;
}

export type MarioRecaptchaStageId = 'wiki-1-overworld' | 'wiki-2-caverna' | 'wiki-5-castelo';

export interface MarioStageSummary {
  id: MarioRecaptchaStageId;
  code: string;
  title: string;
  theme: LevelTheme;
  biomeLabel: string;
  goalLabel: string;
}

export const MARIO_RECAPTCHA_STAGES: MarioStageSummary[] = [
  {
    id: 'wiki-1-overworld',
    code: 'W-1',
    title: 'W-1 · Ilha WikiWorldWeb',
    theme: 'overworld',
    biomeLabel: 'WIKIWORLDWEB · OVERWORLD',
    goalLabel: 'Alcance a bandeira e entre no castelo',
  },
  {
    id: 'wiki-2-caverna',
    code: 'W-2',
    title: 'W-2 · Caverna Subterrânea',
    theme: 'underground',
    biomeLabel: 'WIKIWORLDWEB · CAVERNA',
    goalLabel: 'Atravesse os abismos até o mastro final',
  },
  {
    id: 'wiki-5-castelo',
    code: 'W-5',
    title: 'W-5 · Castelo de Bowser',
    theme: 'castle',
    biomeLabel: 'CASTELO DE JOHANNNNES89',
    goalLabel: 'Supere Bowser e toque no machado da ponte',
  },
];

export function createRandomSeed(): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return (buf[0] % 0x7ffffffe) + 1;
  }
  return Math.floor(Math.random() * 0x7ffffffe) + 1;
}

export function normalizeSeed(seed?: number): number {
  if (typeof seed === 'number' && Number.isFinite(seed) && seed !== 0) {
    const abs = Math.abs(Math.trunc(seed)) % 0x7ffffffe;
    return abs === 0 ? 1 : abs;
  }
  return createRandomSeed();
}

export function formatSeedCode(seed: number): string {
  const normalized = normalizeSeed(seed);
  return `#${normalized.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

interface SeededRng {
  next: () => number;
  int: (min: number, max: number) => number;
  chance: (prob: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
  shuffle: <T>(items: readonly T[]) => T[];
}

function createSeededRng(seed: number): SeededRng {
  let state = normalizeSeed(seed) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.floor(next() * (hi - lo + 1)) + lo;
  };
  const chance = (prob: number) => next() < prob;
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
  const shuffle = <T,>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  return { next, int, chance, pick, shuffle };
}

function createEmptyGrid(width: number, height: number): (BlockTile | null)[][] {
  const grid: (BlockTile | null)[][] = [];
  for (let y = 0; y < height; y++) {
    const row: (BlockTile | null)[] = [];
    for (let x = 0; x < width; x++) {
      row.push(null);
    }
    grid.push(row);
  }
  return grid;
}

function tile(
  type: TileType,
  content: ItemContent = 'none',
  coinsLeft?: number
): BlockTile {
  return {
    type,
    content,
    bumpOffset: 0,
    bumpVel: 0,
    ...(coinsLeft ? { coinsLeft } : {}),
  };
}

function placePipe(
  grid: (BlockTile | null)[][],
  x: number,
  bottomY: number,
  height: number
): void {
  const topY = bottomY - height + 1;
  grid[topY][x] = tile('pipe_top_left');
  grid[topY][x + 1] = tile('pipe_top_right');
  for (let y = topY + 1; y <= bottomY; y++) {
    grid[y][x] = tile('pipe_body_left');
    grid[y][x + 1] = tile('pipe_body_right');
  }
}

function placeStaircase(
  grid: (BlockTile | null)[][],
  startX: number,
  bottomY: number,
  steps: number,
  ascending = true,
  blockType: TileType = 'hard_block'
): void {
  for (let i = 0; i < steps; i++) {
    const h = ascending ? i + 1 : steps - i;
    const tx = startX + i;
    for (let dy = 0; dy < h; dy++) {
      grid[bottomY - dy][tx] = tile(blockType);
    }
  }
}

function fillFloorRange(
  grid: (BlockTile | null)[][],
  startX: number,
  endX: number,
  floorType: TileType
): void {
  for (let x = startX; x <= endX; x++) {
    grid[13][x] = tile(floorType);
    grid[14][x] = tile(floorType);
  }
}

/**
 * Procedural W-1 · Ilha WikiWorldWeb (Overworld) driven by seed
 */
function createWiki1OverworldStage(seed: number): LevelData {
  const rng = createSeededRng(seed);
  const seedCode = formatSeedCode(seed);
  const height = 15;

  type OverworldChunk =
    | 'pipe_valley'
    | 'gap_coins'
    | 'brick_canopy'
    | 'moving_gorge'
    | 'step_pillars'
    | 'mushroom_oasis';

  const chunkPool: OverworldChunk[] = rng.shuffle([
    'pipe_valley',
    'gap_coins',
    'brick_canopy',
    'moving_gorge',
    'step_pillars',
    'mushroom_oasis',
  ]);
  const chunkCount = rng.int(4, 5);
  const selectedChunks = chunkPool.slice(0, chunkCount);

  const chunkWidths: Record<OverworldChunk, number> = {
    pipe_valley: 12,
    gap_coins: 10,
    brick_canopy: 11,
    moving_gorge: 12,
    step_pillars: 11,
    mushroom_oasis: 10,
  };

  const introWidth = 17;
  const stairSteps = rng.int(3, 5);
  const finaleWidth = stairSteps + 16;
  const width =
    introWidth +
    selectedChunks.reduce((acc, c) => acc + chunkWidths[c], 0) +
    finaleWidth;

  const grid = createEmptyGrid(width, height);
  const enemies: EnemySpec[] = [];
  const coins: Point[] = [];
  const floatingPlatforms: FloatingPlatformSpec[] = [];

  // Safe intro floor + randomized opening block pattern
  fillFloorRange(grid, 0, introWidth - 1, 'ground');
  const introStyle = rng.int(0, 2);
  if (introStyle === 0) {
    grid[9][9] = tile('question', 'coin');
    grid[9][12] = tile('brick');
    grid[9][13] = tile('question', 'mushroom');
    grid[9][14] = tile('brick');
    grid[9][15] = tile('exclam_yellow', 'coin');
    grid[5][13] = tile('question', 'coin');
  } else if (introStyle === 1) {
    grid[9][10] = tile('question', 'mushroom');
    grid[9][11] = tile('question', 'coin');
    grid[9][12] = tile('brick');
    grid[9][14] = tile('exclam_yellow', 'coin');
    coins.push({ x: 11 * 16 + 3, y: 7 * 16 });
    coins.push({ x: 12 * 16 + 3, y: 7 * 16 });
  } else {
    grid[10][9] = tile('brick');
    grid[9][11] = tile('question', 'coin');
    grid[9][12] = tile('question', 'mushroom');
    grid[8][14] = tile('exclam_yellow', 'coin');
    coins.push({ x: 14 * 16 + 3, y: 6 * 16 });
  }
  enemies.push({
    type: rng.chance(0.7) ? 'goomba' : 'koopa',
    x: rng.int(13, 15) * 16,
    y: 12 * 16,
    facing: 'left',
  });

  // Procedural middle chunks
  let cursorX = introWidth;
  for (const chunk of selectedChunks) {
    const cw = chunkWidths[chunk];
    if (chunk === 'pipe_valley') {
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'ground');
      const h1 = rng.int(2, 3);
      const h2 = rng.int(2, 3);
      placePipe(grid, cursorX + 2, 12, h1);
      placePipe(grid, cursorX + 8, 12, h2);
      if (h2 >= 3 || rng.chance(0.55)) {
        enemies.push({
          type: 'piranha',
          x: (cursorX + 8) * 16 + 8,
          y: (12 - h2 + 1) * 16,
        });
      }
      enemies.push({
        type: rng.chance(0.5) ? 'koopa' : 'goomba',
        x: (cursorX + 6) * 16,
        y: 12 * 16,
        facing: 'left',
      });
      coins.push({ x: (cursorX + 5) * 16 + 3, y: 9 * 16 });
    } else if (chunk === 'gap_coins') {
      const gapStart = cursorX + rng.int(3, 4);
      const gapWidth = rng.int(2, 3);
      const gapEnd = gapStart + gapWidth - 1;
      fillFloorRange(grid, cursorX, gapStart - 1, 'ground');
      fillFloorRange(grid, gapEnd + 1, cursorX + cw - 1, 'ground');
      for (let gx = gapStart; gx <= gapEnd; gx++) {
        coins.push({ x: gx * 16 + 3, y: (9 + (gx % 2 === 0 ? 0 : 1)) * 16 });
      }
      enemies.push({
        type: 'goomba',
        x: (gapEnd + 2) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'brick_canopy') {
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'ground');
      const rowY = rng.int(8, 9);
      const span = rng.int(5, 6);
      const qOffset = rng.int(1, span - 2);
      for (let i = 0; i < span; i++) {
        grid[rowY][cursorX + 2 + i] =
          i === qOffset
            ? tile('question', rng.chance(0.3) ? 'mushroom' : 'coin', 2)
            : tile(rng.chance(0.25) ? 'exclam_yellow' : 'brick', 'coin');
      }
      if (rng.chance(0.6)) {
        grid[rowY - 4][cursorX + 2 + qOffset] = tile('question', 'coin');
      }
      enemies.push({
        type: 'goomba',
        x: (cursorX + 4) * 16,
        y: 12 * 16,
        facing: 'left',
      });
      if (rng.chance(0.55)) {
        enemies.push({
          type: 'goomba',
          x: (cursorX + 7) * 16,
          y: 12 * 16,
          facing: 'left',
        });
      }
    } else if (chunk === 'moving_gorge') {
      const gapStart = cursorX + 3;
      const gapWidth = rng.int(3, 4);
      const gapEnd = gapStart + gapWidth - 1;
      fillFloorRange(grid, cursorX, gapStart - 1, 'ground');
      fillFloorRange(grid, gapEnd + 1, cursorX + cw - 1, 'ground');
      floatingPlatforms.push({
        x: gapStart * 16 + 6,
        y: rng.int(10, 11) * 16,
        width: 40,
        height: 8,
        axis: rng.chance(0.6) ? 'vertical' : 'bob',
        range: rng.int(14, 22),
        speed: 0.042 + rng.next() * 0.014,
        phase: rng.next() * Math.PI,
      });
      coins.push({ x: gapStart * 16 + 10, y: 8 * 16 });
      coins.push({ x: (gapStart + 1) * 16 + 10, y: 8 * 16 });
      enemies.push({
        type: rng.chance(0.6) ? 'koopa' : 'goomba',
        x: (gapEnd + 2) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'step_pillars') {
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'ground');
      const pillarH = rng.int(2, 3);
      placeStaircase(grid, cursorX + 2, 12, pillarH, true, 'hard_block');
      if (rng.chance(0.65)) {
        placeStaircase(grid, cursorX + 2 + pillarH, 12, pillarH, false, 'hard_block');
      }
      coins.push({ x: (cursorX + 2 + pillarH) * 16 + 3, y: (11 - pillarH) * 16 });
      enemies.push({
        type: 'koopa',
        x: (cursorX + cw - 3) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else {
      // mushroom_oasis
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'ground');
      grid[9][cursorX + 3] = tile('brick');
      grid[9][cursorX + 4] = tile('question', 'mushroom');
      grid[9][cursorX + 5] = tile('exclam_yellow', 'coin');
      grid[9][cursorX + 6] = tile('brick');
      coins.push({ x: (cursorX + 4) * 16 + 3, y: 7 * 16 });
      coins.push({ x: (cursorX + 5) * 16 + 3, y: 7 * 16 });
      enemies.push({
        type: rng.chance(0.5) ? 'red_koopa' : 'goomba',
        x: (cursorX + 7) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    }
    cursorX += cw;
  }

  // Finale staircase + Flagpole + Castle
  fillFloorRange(grid, cursorX, width - 1, 'ground');
  const stairStart = cursorX + 2;
  placeStaircase(grid, stairStart, 12, stairSteps, true, 'hard_block');
  const flagTileX = stairStart + stairSteps + 3;
  grid[12][flagTileX] = tile('hard_block');
  const castleTileX = flagTileX + 6;

  return {
    id: 'wiki-1-overworld',
    seed,
    seedCode,
    name: 'W-1 · Ilha WikiWorldWeb',
    shortLabel: 'W-1 Overworld',
    subtitle: `Overworld aleatória (${seedCode}) inspirada em Super Mario TypeScript Beta`,
    theme: 'overworld',
    biomeLabel: 'WIKIWORLDWEB · OVERWORLD',
    bgColor: '#5c94fc',
    width,
    height,
    tiles: grid,
    enemies,
    coins,
    marioStart: { x: 40, y: 12 * 16 },
    flagX: flagTileX * 16,
    castleX: castleTileX * 16,
    timeLimit: 180,
    floatingPlatforms,
  };
}

/**
 * Procedural W-2 · Caverna Subterrânea driven by seed
 */
function createWiki2CavernaStage(seed: number): LevelData {
  const rng = createSeededRng(seed);
  const seedCode = formatSeedCode(seed);
  const height = 15;

  type CavernChunk =
    | 'abyss_bridge'
    | 'double_chasm'
    | 'piranha_pipes'
    | 'low_ceiling'
    | 'lift_shaft'
    | 'brick_vault';

  const chunkPool: CavernChunk[] = rng.shuffle([
    'abyss_bridge',
    'double_chasm',
    'piranha_pipes',
    'low_ceiling',
    'lift_shaft',
    'brick_vault',
  ]);
  const chunkCount = rng.int(4, 5);
  const selectedChunks = chunkPool.slice(0, chunkCount);

  const chunkWidths: Record<CavernChunk, number> = {
    abyss_bridge: 12,
    double_chasm: 12,
    piranha_pipes: 11,
    low_ceiling: 11,
    lift_shaft: 11,
    brick_vault: 10,
  };

  const introWidth = 16;
  const stairSteps = rng.int(3, 4);
  const finaleWidth = stairSteps + 16;
  const width =
    introWidth +
    selectedChunks.reduce((acc, c) => acc + chunkWidths[c], 0) +
    finaleWidth;

  const grid = createEmptyGrid(width, height);
  const enemies: EnemySpec[] = [];
  const coins: Point[] = [];
  const floatingPlatforms: FloatingPlatformSpec[] = [];

  // Cavern ceiling up to exit area
  const ceilingEnd = width - finaleWidth + 2;
  for (let x = 0; x < ceilingEnd; x++) {
    grid[1][x] = tile('underground_brick');
    grid[2][x] = tile('underground_brick');
  }

  // Safe cavern intro
  fillFloorRange(grid, 0, introWidth - 1, 'underground_ground');
  const mCol = rng.int(8, 10);
  grid[9][mCol] = tile('question', 'mushroom');
  grid[9][mCol + 1] = tile('question', 'coin');
  grid[9][mCol + 2] = tile('exclam_yellow', 'coin');
  if (rng.chance(0.5)) {
    grid[9][mCol + 3] = tile('question', 'coin');
  }
  enemies.push({
    type: rng.chance(0.5) ? 'red_koopa' : 'goomba',
    x: (introWidth - 2) * 16,
    y: 12 * 16,
    facing: 'left',
  });

  let cursorX = introWidth;
  for (const chunk of selectedChunks) {
    const cw = chunkWidths[chunk];
    if (chunk === 'abyss_bridge') {
      const gapStart = cursorX + 4;
      const gapEnd = gapStart + rng.int(2, 3);
      fillFloorRange(grid, cursorX, gapStart - 1, 'underground_ground');
      fillFloorRange(grid, gapEnd + 1, cursorX + cw - 1, 'underground_ground');
      for (let bx = gapStart - 2; bx <= gapEnd + 2; bx++) {
        grid[9][bx] =
          bx === Math.floor((gapStart + gapEnd) / 2)
            ? tile('question', 'coin', 3)
            : tile('underground_brick');
      }
      coins.push({ x: gapStart * 16 + 3, y: 7 * 16 });
      coins.push({ x: (gapStart + 1) * 16 + 3, y: 7 * 16 });
      enemies.push({
        type: 'red_koopa',
        x: (gapEnd + 2) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'double_chasm') {
      fillFloorRange(grid, cursorX, cursorX + 1, 'underground_ground');
      // Pit 1: +2..+3
      fillFloorRange(grid, cursorX + 4, cursorX + 6, 'underground_ground');
      // Pit 2: +7..+8
      fillFloorRange(grid, cursorX + 9, cursorX + cw - 1, 'underground_ground');
      coins.push({ x: (cursorX + 2) * 16 + 3, y: 9 * 16 });
      coins.push({ x: (cursorX + 3) * 16 + 3, y: 9 * 16 });
      coins.push({ x: (cursorX + 7) * 16 + 3, y: 9 * 16 });
      coins.push({ x: (cursorX + 8) * 16 + 3, y: 9 * 16 });
      enemies.push({
        type: 'goomba',
        x: (cursorX + 5) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'piranha_pipes') {
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'underground_ground');
      const h1 = rng.int(2, 3);
      const h2 = rng.int(2, 3);
      placePipe(grid, cursorX + 2, 12, h1);
      placePipe(grid, cursorX + 7, 12, h2);
      enemies.push({
        type: 'piranha',
        x: (cursorX + 7) * 16 + 8,
        y: (12 - h2 + 1) * 16,
      });
      if (rng.chance(0.5)) {
        enemies.push({
          type: 'piranha',
          x: (cursorX + 2) * 16 + 8,
          y: (12 - h1 + 1) * 16,
        });
      }
    } else if (chunk === 'low_ceiling') {
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'underground_ground');
      for (let x = cursorX + 2; x <= cursorX + 7; x++) {
        grid[3][x] = tile('underground_brick');
        if (x >= cursorX + 3 && x <= cursorX + 6) {
          grid[9][x] = x === cursorX + 4 ? tile('exclam_yellow', 'coin') : tile('underground_brick');
        }
      }
      enemies.push({
        type: 'goomba',
        x: (cursorX + 5) * 16,
        y: 12 * 16,
        facing: 'left',
      });
      enemies.push({
        type: 'red_koopa',
        x: (cursorX + 8) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'lift_shaft') {
      const gapStart = cursorX + 3;
      const gapEnd = gapStart + rng.int(2, 3);
      fillFloorRange(grid, cursorX, gapStart - 1, 'underground_ground');
      fillFloorRange(grid, gapEnd + 1, cursorX + cw - 1, 'underground_ground');
      floatingPlatforms.push({
        x: gapStart * 16 + 4,
        y: 11 * 16,
        width: 40,
        height: 8,
        axis: 'vertical',
        range: 18,
        speed: 0.048,
        phase: rng.next() * Math.PI,
      });
      coins.push({ x: gapStart * 16 + 10, y: 8 * 16 });
      coins.push({ x: (gapStart + 1) * 16 + 10, y: 8 * 16 });
    } else {
      // brick_vault
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'underground_ground');
      for (let x = cursorX + 2; x <= cursorX + 6; x++) {
        grid[9][x] = x === cursorX + 4 ? tile('question', 'mushroom') : tile('underground_brick');
      }
      coins.push({ x: (cursorX + 3) * 16 + 3, y: 7 * 16 });
      coins.push({ x: (cursorX + 4) * 16 + 3, y: 7 * 16 });
      coins.push({ x: (cursorX + 5) * 16 + 3, y: 7 * 16 });
      enemies.push({
        type: 'red_koopa',
        x: (cursorX + 7) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    }
    cursorX += cw;
  }

  fillFloorRange(grid, cursorX, width - 1, 'underground_ground');
  const stairStart = cursorX + 2;
  placeStaircase(grid, stairStart, 12, stairSteps, true, 'hard_block');
  const flagTileX = stairStart + stairSteps + 3;
  grid[12][flagTileX] = tile('hard_block');
  const castleTileX = flagTileX + 6;

  return {
    id: 'wiki-2-caverna',
    seed,
    seedCode,
    name: 'W-2 · Caverna Subterrânea',
    shortLabel: 'W-2 Caverna',
    subtitle: `Caverna aleatória (${seedCode}) com blocos ? e Koopas vermelhos`,
    theme: 'underground',
    biomeLabel: 'WIKIWORLDWEB · CAVERNA',
    bgColor: '#000000',
    width,
    height,
    tiles: grid,
    enemies,
    coins,
    marioStart: { x: 40, y: 12 * 16 },
    flagX: flagTileX * 16,
    castleX: castleTileX * 16,
    timeLimit: 180,
    floatingPlatforms,
  };
}

/**
 * Procedural W-5 · Castelo de Bowser driven by seed
 */
function createWiki5CasteloStage(seed: number): LevelData {
  const rng = createSeededRng(seed);
  const seedCode = formatSeedCode(seed);
  const height = 15;

  type CastleChunk =
    | 'lava_trench'
    | 'ramparts'
    | 'twin_moat'
    | 'lava_lift'
    | 'guard_corridor';

  const chunkPool: CastleChunk[] = rng.shuffle([
    'lava_trench',
    'ramparts',
    'twin_moat',
    'lava_lift',
    'guard_corridor',
  ]);
  const chunkCount = rng.int(3, 4);
  const selectedChunks = chunkPool.slice(0, chunkCount);

  const chunkWidths: Record<CastleChunk, number> = {
    lava_trench: 11,
    ramparts: 11,
    twin_moat: 12,
    lava_lift: 11,
    guard_corridor: 10,
  };

  const introWidth = 15;
  const bridgeLen = rng.int(11, 13);
  const bossFinaleWidth = bridgeLen + 13;
  const width =
    introWidth +
    selectedChunks.reduce((acc, c) => acc + chunkWidths[c], 0) +
    bossFinaleWidth;

  const grid = createEmptyGrid(width, height);
  const enemies: EnemySpec[] = [];
  const coins: Point[] = [];
  const floatingPlatforms: FloatingPlatformSpec[] = [];

  for (let x = 0; x < width; x++) {
    grid[1][x] = tile('castle_brick');
    grid[2][x] = tile('castle_brick');
  }

  // Intro hall
  fillFloorRange(grid, 0, introWidth - 1, 'castle_stone');
  const qCol = rng.int(8, 10);
  grid[9][qCol] = tile('question', 'mushroom');
  grid[9][qCol + 1] = tile('castle_brick');
  grid[9][qCol + 2] = tile('question', 'coin');

  let cursorX = introWidth;
  for (const chunk of selectedChunks) {
    const cw = chunkWidths[chunk];
    if (chunk === 'lava_trench') {
      const gapStart = cursorX + 3;
      const gapWidth = rng.int(2, 3);
      const gapEnd = gapStart + gapWidth - 1;
      fillFloorRange(grid, cursorX, gapStart - 1, 'castle_stone');
      for (let lx = gapStart; lx <= gapEnd; lx++) {
        grid[14][lx] = tile('lava');
      }
      fillFloorRange(grid, gapEnd + 1, cursorX + cw - 1, 'castle_stone');
      enemies.push({
        type: 'lava_bubble',
        x: (gapStart + Math.floor(gapWidth / 2)) * 16,
        y: 14 * 16,
      });
      coins.push({ x: (gapStart + 1) * 16 + 3, y: 9 * 16 });
      enemies.push({
        type: rng.chance(0.5) ? 'koopa' : 'goomba',
        x: (gapEnd + 2) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'ramparts') {
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'castle_stone');
      for (let bx = cursorX + 2; bx <= cursorX + 7; bx++) {
        grid[9][bx] =
          bx === cursorX + 5 ? tile('question', rng.chance(0.4) ? 'mushroom' : 'coin') : tile('castle_brick');
      }
      coins.push({ x: (cursorX + 4) * 16 + 3, y: 7 * 16 });
      coins.push({ x: (cursorX + 6) * 16 + 3, y: 7 * 16 });
      enemies.push({
        type: 'koopa',
        x: (cursorX + 5) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    } else if (chunk === 'twin_moat') {
      fillFloorRange(grid, cursorX, cursorX + 1, 'castle_stone');
      grid[14][cursorX + 2] = tile('lava');
      grid[14][cursorX + 3] = tile('lava');
      fillFloorRange(grid, cursorX + 4, cursorX + 6, 'castle_stone');
      grid[12][cursorX + 5] = tile('castle_stone');
      grid[14][cursorX + 7] = tile('lava');
      grid[14][cursorX + 8] = tile('lava');
      fillFloorRange(grid, cursorX + 9, cursorX + cw - 1, 'castle_stone');
      enemies.push({
        type: 'lava_bubble',
        x: (cursorX + 2) * 16 + 8,
        y: 14 * 16,
      });
      enemies.push({
        type: 'lava_bubble',
        x: (cursorX + 7) * 16 + 8,
        y: 14 * 16,
      });
    } else if (chunk === 'lava_lift') {
      const gapStart = cursorX + 3;
      const gapEnd = gapStart + 3;
      fillFloorRange(grid, cursorX, gapStart - 1, 'castle_stone');
      for (let lx = gapStart; lx <= gapEnd; lx++) {
        grid[14][lx] = tile('lava');
      }
      fillFloorRange(grid, gapEnd + 1, cursorX + cw - 1, 'castle_stone');
      floatingPlatforms.push({
        x: gapStart * 16 + 8,
        y: 11 * 16,
        width: 40,
        height: 8,
        axis: 'horizontal',
        range: 14,
        speed: 0.045,
        phase: rng.next() * Math.PI,
      });
      coins.push({ x: (gapStart + 1) * 16 + 4, y: 8 * 16 });
    } else {
      // guard_corridor
      fillFloorRange(grid, cursorX, cursorX + cw - 1, 'castle_stone');
      grid[12][cursorX + 2] = tile('castle_stone');
      grid[12][cursorX + 7] = tile('castle_stone');
      enemies.push({
        type: 'goomba',
        x: (cursorX + 4) * 16,
        y: 12 * 16,
        facing: 'left',
      });
      enemies.push({
        type: 'red_koopa',
        x: (cursorX + 6) * 16,
        y: 12 * 16,
        facing: 'left',
      });
    }
    cursorX += cw;
  }

  // Bowser Bridge Finale (dynamic coordinates tracked in bridgeBounds)
  const preBridgeEnd = cursorX + 2;
  fillFloorRange(grid, cursorX, preBridgeEnd - 1, 'castle_stone');

  const bridgeStartTx = preBridgeEnd;
  const bridgeEndTx = bridgeStartTx + bridgeLen - 1;
  const axeTx = bridgeEndTx + 1;

  for (let lx = bridgeStartTx; lx <= axeTx; lx++) {
    grid[14][lx] = tile('lava');
  }
  for (let bx = bridgeStartTx; bx <= bridgeEndTx; bx++) {
    grid[11][bx] = tile('bridge');
  }

  // Randomized overhead bypass platform above Bowser
  const upperOffset = rng.int(1, Math.max(2, bridgeLen - 7));
  const upperStart = bridgeStartTx + upperOffset;
  const upperEnd = Math.min(bridgeEndTx - 1, upperStart + 5);
  for (let ux = upperStart; ux <= upperEnd; ux++) {
    grid[7][ux] = tile('castle_brick');
  }
  coins.push({ x: (upperStart + 2) * 16 + 3, y: 5 * 16 });
  coins.push({ x: (upperStart + 3) * 16 + 3, y: 5 * 16 });

  // Bowser patrolling dynamically inside [bridgeStartTx, bridgeEndTx]
  const bowserTx = Math.min(bridgeEndTx - 2, bridgeStartTx + rng.int(6, bridgeLen - 3));
  enemies.push({
    type: 'bowser',
    x: bowserTx * 16,
    y: 11 * 16 - 24,
    facing: 'left',
  });

  // Axe at bridge end + stone exit hall behind axe
  grid[11][axeTx] = tile('castle_stone');
  grid[10][axeTx] = tile('axe');
  fillFloorRange(grid, axeTx + 1, width - 1, 'castle_stone');

  return {
    id: 'wiki-5-castelo',
    seed,
    seedCode,
    name: 'W-5 · Castelo de Bowser',
    shortLabel: 'W-5 Castelo',
    subtitle: `Fortaleza aleatória (${seedCode}) com lava, Bowser e machado`,
    theme: 'castle',
    biomeLabel: 'CASTELO DE JOHANNNNES89',
    bgColor: '#140c1c',
    width,
    height,
    tiles: grid,
    enemies,
    coins,
    marioStart: { x: 40, y: 12 * 16 },
    flagX: 999999,
    castleX: (axeTx + 5) * 16,
    timeLimit: 180,
    floatingPlatforms,
    bridgeBounds: {
      startTx: bridgeStartTx,
      endTx: bridgeEndTx,
      ty: 11,
    },
  };
}

export function createMarioRecaptchaLevel(
  stageId: MarioRecaptchaStageId,
  seed?: number
): LevelData {
  const resolvedSeed = normalizeSeed(seed);
  switch (stageId) {
    case 'wiki-2-caverna':
      return createWiki2CavernaStage(resolvedSeed);
    case 'wiki-5-castelo':
      return createWiki5CasteloStage(resolvedSeed);
    case 'wiki-1-overworld':
    default:
      return createWiki1OverworldStage(resolvedSeed);
  }
}
