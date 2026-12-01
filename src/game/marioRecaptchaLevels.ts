/**
 * Curated Super Mario TypeScript Beta playable reCAPTCHA stages.
 * Level schema, NES color tokens, tile types, and WikiWorldWeb stage themes
 * follow https://github.com/natashaivanovichlegasov-cpu/Super-Mario-TypeScript-Beta.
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

export interface LevelData {
  id: string;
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

/**
 * W-1 · Ilha WikiWorldWeb (Overworld) — Faithful compact adaptation of wiki-1-overworld.json & World 1-1
 */
function createWiki1OverworldStage(): LevelData {
  const width = 76;
  const height = 15;
  const grid = createEmptyGrid(width, height);
  const enemies: EnemySpec[] = [];
  const coins: Point[] = [];

  const pits: [number, number][] = [
    [28, 29],
    [45, 47],
  ];

  for (let x = 0; x < width; x++) {
    const isPit = pits.some(([a, b]) => x >= a && x <= b);
    if (!isPit) {
      grid[13][x] = tile('ground');
      grid[14][x] = tile('ground');
    }
  }

  // Intro ? + brick cluster (classic World 1-1 / Wiki-1 opening)
  grid[9][10] = tile('question', 'coin');
  grid[9][13] = tile('brick');
  grid[9][14] = tile('question', 'mushroom');
  grid[9][15] = tile('brick');
  grid[9][16] = tile('exclam_yellow', 'coin');
  grid[9][17] = tile('brick');
  grid[5][15] = tile('question', 'coin');

  coins.push({ x: 14 * 16 + 3, y: 7 * 16 });
  coins.push({ x: 15 * 16 + 3, y: 7 * 16 });

  enemies.push({ type: 'goomba', x: 15 * 16, y: 12 * 16, facing: 'left' });

  // Pipes & Piranha
  placePipe(grid, 21, 12, 2);
  enemies.push({ type: 'koopa', x: 25 * 16, y: 12 * 16, facing: 'left' });

  // First pit [28, 29] + coin arc above gap
  coins.push({ x: 28 * 16 + 3, y: 10 * 16 });
  coins.push({ x: 29 * 16 + 3, y: 10 * 16 });

  // Pipe with Piranha after first pit
  placePipe(grid, 33, 12, 3);
  enemies.push({ type: 'piranha', x: 33 * 16 + 8, y: 10 * 16 });

  // Brick bridge & goomba patrol
  for (let bx = 37; bx <= 42; bx++) {
    grid[9][bx] = bx === 39 ? tile('question', 'coin', 3) : tile('brick');
  }
  enemies.push({ type: 'goomba', x: 39 * 16, y: 12 * 16, facing: 'left' });
  enemies.push({ type: 'goomba', x: 41 * 16, y: 12 * 16, facing: 'left' });

  // Moving platform over second pit [45, 47]
  const floatingPlatforms: FloatingPlatformSpec[] = [
    {
      x: 45 * 16 + 8,
      y: 11 * 16,
      width: 40,
      height: 8,
      axis: 'vertical',
      range: 18,
      speed: 0.045,
      phase: 0,
    },
  ];
  coins.push({ x: 45 * 16 + 10, y: 8 * 16 + 8 });
  coins.push({ x: 46 * 16 + 10, y: 8 * 16 + 8 });

  // Staircase & Koopa before Flagpole
  enemies.push({ type: 'koopa', x: 52 * 16, y: 12 * 16, facing: 'left' });
  placeStaircase(grid, 55, 12, 4, true, 'hard_block');

  // Flagpole base & Castle
  const flagTileX = 63;
  grid[12][flagTileX] = tile('hard_block');

  return {
    id: 'wiki-1-overworld',
    name: 'W-1 · Ilha WikiWorldWeb',
    shortLabel: 'W-1 Overworld',
    subtitle: 'Fase Overworld inspirada em Super Mario TypeScript Beta',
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
    castleX: 69 * 16,
    timeLimit: 180,
    floatingPlatforms,
  };
}

/**
 * W-2 · Caverna Subterrânea — Faithful compact adaptation of wiki-2-caverna.json & World 1-2
 */
function createWiki2CavernaStage(): LevelData {
  const width = 76;
  const height = 15;
  const grid = createEmptyGrid(width, height);
  const enemies: EnemySpec[] = [];
  const coins: Point[] = [];

  const pits: [number, number][] = [
    [22, 23],
    [39, 41],
    [51, 52],
  ];

  for (let x = 0; x < width; x++) {
    // Subterranean brick ceiling up to exit staircase area
    if (x < 60) {
      grid[1][x] = tile('underground_brick');
      grid[2][x] = tile('underground_brick');
    }
    const isPit = pits.some(([a, b]) => x >= a && x <= b);
    if (!isPit) {
      grid[13][x] = tile('underground_ground');
      grid[14][x] = tile('underground_ground');
    }
  }

  // ? Blocks at opening
  grid[9][9] = tile('question', 'mushroom');
  grid[9][10] = tile('question', 'coin');
  grid[9][11] = tile('question', 'coin');
  grid[9][12] = tile('exclam_yellow', 'coin');

  enemies.push({ type: 'goomba', x: 14 * 16, y: 12 * 16, facing: 'left' });
  enemies.push({ type: 'red_koopa', x: 18 * 16, y: 12 * 16, facing: 'left' });

  // Coin trail & pipe after pit [22, 23]
  coins.push({ x: 22 * 16 + 3, y: 9 * 16 });
  coins.push({ x: 23 * 16 + 3, y: 9 * 16 });

  placePipe(grid, 26, 12, 2);
  placePipe(grid, 32, 12, 3);
  enemies.push({ type: 'piranha', x: 32 * 16 + 8, y: 10 * 16 });

  // Suspended cavern bridge platform over pit [39, 41]
  for (let bx = 36; bx <= 44; bx++) {
    grid[9][bx] = bx === 40 ? tile('question', 'coin', 3) : tile('underground_brick');
  }
  coins.push({ x: 39 * 16 + 3, y: 7 * 16 });
  coins.push({ x: 40 * 16 + 3, y: 7 * 16 });
  coins.push({ x: 41 * 16 + 3, y: 7 * 16 });

  enemies.push({ type: 'goomba', x: 46 * 16, y: 12 * 16, facing: 'left' });
  enemies.push({ type: 'red_koopa', x: 48 * 16, y: 12 * 16, facing: 'left' });

  // Exit staircase & Flagpole
  placeStaircase(grid, 55, 12, 4, true, 'hard_block');
  const flagTileX = 64;
  grid[12][flagTileX] = tile('hard_block');

  return {
    id: 'wiki-2-caverna',
    name: 'W-2 · Caverna Subterrânea',
    shortLabel: 'W-2 Caverna',
    subtitle: 'Fase subterrânea com blocos de interrogação e Koopas vermelhos',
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
    castleX: 70 * 16,
    timeLimit: 180,
  };
}

/**
 * W-5 · Castelo de Bowser — Faithful compact adaptation of wiki-5-castelo.json & World 1-4
 */
function createWiki5CasteloStage(): LevelData {
  const width = 72;
  const height = 15;
  const grid = createEmptyGrid(width, height);
  const enemies: EnemySpec[] = [];
  const coins: Point[] = [];

  const lavaPits: [number, number][] = [
    [16, 18],
    [30, 32],
    [48, 61], // Main Bowser bridge pit
  ];

  for (let x = 0; x < width; x++) {
    grid[1][x] = tile('castle_brick');
    grid[2][x] = tile('castle_brick');

    const inLava = lavaPits.some(([a, b]) => x >= a && x <= b);
    if (inLava) {
      grid[14][x] = tile('lava');
    } else {
      grid[13][x] = tile('castle_stone');
      grid[14][x] = tile('castle_stone');
    }
  }

  // Opening ? Mushroom block
  grid[9][10] = tile('question', 'mushroom');
  grid[9][11] = tile('castle_brick');
  grid[9][12] = tile('question', 'coin');

  // Lava pit 1 with Lava Bubble
  enemies.push({ type: 'lava_bubble', x: 17 * 16, y: 14 * 16 });
  coins.push({ x: 17 * 16 + 3, y: 9 * 16 });

  // Middle corridor with Koopas & upper ledge
  for (let bx = 22; bx <= 26; bx++) {
    grid[9][bx] = tile('castle_brick');
  }
  enemies.push({ type: 'koopa', x: 24 * 16, y: 12 * 16, facing: 'left' });

  // Lava pit 2 with stone stepping block
  grid[12][31] = tile('castle_stone');
  enemies.push({ type: 'lava_bubble', x: 30 * 16 + 8, y: 14 * 16 });

  // Pre-boss patrol & overhead shortcut platform
  enemies.push({ type: 'goomba', x: 37 * 16, y: 12 * 16, facing: 'left' });
  enemies.push({ type: 'red_koopa', x: 42 * 16, y: 12 * 16, facing: 'left' });

  // Bowser Bridge across x = 48..60 at y = 11
  for (let bx = 48; bx <= 60; bx++) {
    grid[11][bx] = tile('bridge');
  }
  // Upper brick platform so players can jump over Bowser safely
  for (let bx = 50; bx <= 55; bx++) {
    grid[7][bx] = tile('castle_brick');
  }
  coins.push({ x: 52 * 16 + 3, y: 5 * 16 });
  coins.push({ x: 53 * 16 + 3, y: 5 * 16 });

  // Bowser patrolling on bridge
  enemies.push({ type: 'bowser', x: 56 * 16, y: 11 * 16 - 24, facing: 'left' });

  // Axe at end of bridge (x = 61, y = 10), wall behind at x = 62..64
  grid[11][61] = tile('castle_stone');
  grid[10][61] = tile('axe');

  return {
    id: 'wiki-5-castelo',
    name: 'W-5 · Castelo de Bowser',
    shortLabel: 'W-5 Castelo',
    subtitle: 'Fortaleza com poços de lava, Bowser e o machado da ponte',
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
    castleX: 66 * 16,
    timeLimit: 180,
  };
}

export function createMarioRecaptchaLevel(stageId: MarioRecaptchaStageId): LevelData {
  switch (stageId) {
    case 'wiki-2-caverna':
      return createWiki2CavernaStage();
    case 'wiki-5-castelo':
      return createWiki5CasteloStage();
    case 'wiki-1-overworld':
    default:
      return createWiki1OverworldStage();
  }
}
