import {
  BlockTile,
  EnemyType,
  LevelData,
  MarioPower,
  MarioRecaptchaStageId,
  MarioState,
  Point,
  createMarioRecaptchaLevel,
} from './marioRecaptchaLevels';
import { marioRecaptchaSound } from './marioRecaptchaAudio';

export interface ActiveEnemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  alive: boolean;
  state: 'walk' | 'squashed' | 'shell_idle' | 'shell_moving' | 'piranha_cycle' | 'lava_hop';
  stateTimer: number;
  facing: 'left' | 'right';
  animTimer: number;
  homeY: number;
}

export interface ActiveItem {
  id: number;
  kind: 'mushroom';
  x: number;
  y: number;
  vx: number;
  vy: number;
  emergeY: number;
  emerging: boolean;
  collected: boolean;
}

export interface ActiveCoinPopup {
  x: number;
  y: number;
  vy: number;
  life: number;
}

export interface ActiveParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
  text?: string;
}

export interface ActivePlatform {
  x: number;
  y: number;
  originX: number;
  originY: number;
  axis: 'horizontal' | 'vertical' | 'bob';
  width: number;
  height: number;
  range: number;
  speed: number;
  timer: number;
  dx: number;
  dy: number;
}

export interface GamepadInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  run: boolean;
}

export const NES_WIDTH = 256;
export const NES_HEIGHT = 240;
export const TILE_SIZE = 16;

const NES_PALETTE = {
  MARIO_RED: '#d82800',
  MARIO_SKIN: '#fcb478',
  MARIO_BROWN: '#682400',
  MARIO_BLUE: '#2448c8',
  GOOMBA_DARK: '#682000',
  GOOMBA_LIGHT: '#a84400',
  KOOPA_GREEN: '#00a800',
  KOOPA_LIGHT: '#58d838',
  KOOPA_RED: '#d82800',
  KOOPA_BELLY: '#f8d878',
  GROUND_ORANGE: '#e45c10',
  GROUND_DARK: '#682400',
  GROUND_LIGHT: '#fcb478',
  UG_GROUND: '#004890',
  UG_LIGHT: '#48a8f8',
  UG_DARK: '#001848',
  BRICK_RED: '#b83400',
  BRICK_LIGHT: '#f89440',
  QUESTION_BG: '#fc9838',
  QUESTION_DARK: '#883800',
  QUESTION_EMPTY: '#8c5020',
  EXCLAM_YELLOW: '#f8d800',
  PIPE_GREEN: '#00a800',
  PIPE_LIGHT: '#80d010',
  PIPE_DARK: '#005000',
  CASTLE_BRICK: '#c8c8d4',
  CASTLE_SHADOW: '#646478',
  LAVA_RED: '#d82800',
  LAVA_GLOW: '#fc9838',
  COIN_GOLD: '#f8b800',
  COIN_LIGHT: '#fce078',
  CLOUD_WHITE: '#ffffff',
  CLOUD_BLUE: '#a8c8fc',
  HILL_GREEN: '#00a800',
  HILL_DARK: '#006800',
};

const SOLID_TILES = new Set([
  'ground',
  'underground_ground',
  'underground_brick',
  'brick',
  'question',
  'question_empty',
  'hard_block',
  'pipe_top_left',
  'pipe_top_right',
  'pipe_body_left',
  'pipe_body_right',
  'castle_brick',
  'castle_stone',
  'bridge',
  'exclam_yellow',
]);

export class MarioRecaptchaEngine {
  public stageId: MarioRecaptchaStageId;
  public seed: number;
  public seedCode: string;
  public level: LevelData;

  public marioX = 40;
  public marioY = 192;
  public marioVx = 0;
  public marioVy = 0;
  public marioPower: MarioPower = 'small';
  public marioState: MarioState = 'idle';
  public marioFacing: 'left' | 'right' = 'right';
  public marioGrounded = true;
  public invulnTimer = 0;
  public animTimer = 0;
  public animFrame = 0;

  public cameraX = 0;
  public score = 0;
  public coins = 0;
  public timeLeft = 180;
  private frameCounter = 0;
  public elapsedMs = 0;

  public isStageClear = false;
  public isDead = false;
  public deathTimer = 0;
  public flagY = 48;
  private bridgeCollapseQueue: { tx: number; ty: number }[] = [];
  private bridgeCollapseTimer = 0;

  public enemies: ActiveEnemy[] = [];
  public items: ActiveItem[] = [];
  public coinPopups: ActiveCoinPopup[] = [];
  public particles: ActiveParticle[] = [];
  public floatingPlatforms: ActivePlatform[] = [];
  public collectedCoins: Set<number> = new Set();

  private controls: GamepadInput = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    run: false,
  };
  private prevJump = false;
  private nextEntityId = 1;
  private onStageClearCallback?: (stats: {
    stageId: MarioRecaptchaStageId;
    seed: number;
    seedCode: string;
    score: number;
    coins: number;
    elapsedMs: number;
  }) => void;
  private clearNotified = false;

  constructor(
    stageId: MarioRecaptchaStageId = 'wiki-1-overworld',
    onStageClear?: (stats: {
      stageId: MarioRecaptchaStageId;
      seed: number;
      seedCode: string;
      score: number;
      coins: number;
      elapsedMs: number;
    }) => void,
    seed?: number
  ) {
    this.stageId = stageId;
    this.onStageClearCallback = onStageClear;
    this.level = createMarioRecaptchaLevel(stageId, seed);
    this.seed = this.level.seed;
    this.seedCode = this.level.seedCode;
    this.reset(stageId, this.seed);
  }

  public setOnStageClear(
    cb?: (stats: {
      stageId: MarioRecaptchaStageId;
      seed: number;
      seedCode: string;
      score: number;
      coins: number;
      elapsedMs: number;
    }) => void
  ): void {
    this.onStageClearCallback = cb;
  }

  public reset(stageId: MarioRecaptchaStageId = this.stageId, seed?: number): void {
    this.stageId = stageId;
    this.level = createMarioRecaptchaLevel(stageId, seed);
    this.seed = this.level.seed;
    this.seedCode = this.level.seedCode;
    this.marioX = this.level.marioStart.x;
    this.marioY = this.level.marioStart.y;
    this.marioVx = 0;
    this.marioVy = 0;
    this.marioPower = 'small';
    this.marioState = 'idle';
    this.marioFacing = 'right';
    this.marioGrounded = true;
    this.invulnTimer = 0;
    this.animTimer = 0;
    this.animFrame = 0;
    this.cameraX = 0;
    this.score = 0;
    this.coins = 0;
    this.timeLeft = this.level.timeLimit;
    this.frameCounter = 0;
    this.elapsedMs = 0;
    this.isStageClear = false;
    this.isDead = false;
    this.deathTimer = 0;
    this.flagY = 48;
    this.bridgeCollapseQueue = [];
    this.bridgeCollapseTimer = 0;
    this.clearNotified = false;
    this.prevJump = false;

    this.items = [];
    this.coinPopups = [];
    this.particles = [];
    this.collectedCoins = new Set();

    this.enemies = this.level.enemies.map(spec => this.spawnEnemy(spec));
    this.floatingPlatforms = (this.level.floatingPlatforms || []).map(p => ({
      x: p.x,
      y: p.y,
      originX: p.x,
      originY: p.y,
      axis: p.axis,
      width: p.width,
      height: p.height || 8,
      range: p.range,
      speed: p.speed,
      timer: p.phase || 0,
      dx: 0,
      dy: 0,
    }));
  }

  private spawnEnemy(spec: { type: EnemyType; x: number; y: number; facing?: 'left' | 'right' }): ActiveEnemy {
    const id = this.nextEntityId++;
    const isBowser = spec.type === 'bowser';
    const isPiranha = spec.type === 'piranha';
    const isLavaBubble = spec.type === 'lava_bubble';
    const facing = spec.facing || 'left';
    const vx = isPiranha || isLavaBubble ? 0 : facing === 'left' ? (isBowser ? -0.35 : -0.65) : 0.65;

    return {
      id,
      type: spec.type,
      x: spec.x,
      y: spec.y,
      vx,
      vy: isLavaBubble ? -4.2 : 0,
      width: isBowser ? 24 : 16,
      height: isBowser ? 24 : isPiranha ? 22 : spec.type === 'koopa' || spec.type === 'red_koopa' ? 22 : 16,
      alive: true,
      state: isPiranha ? 'piranha_cycle' : isLavaBubble ? 'lava_hop' : 'walk',
      stateTimer: 0,
      facing,
      animTimer: 0,
      homeY: spec.y,
    };
  }

  public setControls(next: Partial<GamepadInput>): void {
    this.controls = { ...this.controls, ...next };
  }

  public getMarioWidth(): number {
    return 14;
  }

  public getMarioHeight(): number {
    return this.marioPower === 'super' ? 28 : 16;
  }

  private getTile(tx: number, ty: number): BlockTile | null {
    if (ty < 0 || ty >= this.level.height || tx < 0 || tx >= this.level.width) return null;
    return this.level.tiles[ty]?.[tx] || null;
  }

  private isSolidAt(tx: number, ty: number): boolean {
    const t = this.getTile(tx, ty);
    return Boolean(t && SOLID_TILES.has(t.type));
  }

  public step(frames = 1): void {
    const steps = Math.max(1, Math.round(frames));
    for (let i = 0; i < steps; i++) {
      this.stepSingleFrame();
    }
  }

  private stepSingleFrame(): void {
    this.frameCounter++;
    if (!this.isDead && !this.isStageClear) {
      this.elapsedMs += 1000 / 60;
      if (this.frameCounter % 60 === 0 && this.timeLeft > 0) {
        this.timeLeft--;
        if (this.timeLeft === 0) {
          this.killMario();
        }
      }
    }

    // Animate block bump offsets
    for (let y = 0; y < this.level.height; y++) {
      for (let x = 0; x < this.level.width; x++) {
        const t = this.level.tiles[y][x];
        if (t && (t.bumpOffset !== 0 || t.bumpVel !== 0)) {
          t.bumpOffset += t.bumpVel;
          t.bumpVel += 0.55;
          if (t.bumpOffset >= 0) {
            t.bumpOffset = 0;
            t.bumpVel = 0;
          }
        }
      }
    }

    // Bridge collapse queue (W-5 Castle Axe victory)
    if (this.bridgeCollapseQueue.length > 0) {
      this.bridgeCollapseTimer++;
      if (this.bridgeCollapseTimer >= 3) {
        this.bridgeCollapseTimer = 0;
        const nextTile = this.bridgeCollapseQueue.shift();
        if (nextTile) {
          this.level.tiles[nextTile.ty][nextTile.tx] = null;
          this.particles.push({
            x: nextTile.tx * TILE_SIZE + 8,
            y: nextTile.ty * TILE_SIZE + 4,
            vx: 0,
            vy: 1.8,
            life: 24,
            color: '#f89440',
            size: 6,
          });
        }
      }
    }

    // Update coin popups & particles
    this.coinPopups = this.coinPopups.filter(cp => {
      cp.y += cp.vy;
      cp.vy += 0.28;
      cp.life--;
      return cp.life > 0;
    });

    this.particles = this.particles.filter(p => {
      p.x += p.vx;
      p.y += p.vy;
      if (!p.text) p.vy += 0.22;
      p.life--;
      return p.life > 0;
    });

    // Update floating platforms
    for (const plat of this.floatingPlatforms) {
      const prevX = plat.x;
      const prevY = plat.y;
      plat.timer += plat.speed;
      if (plat.axis === 'horizontal') {
        plat.x = plat.originX + Math.sin(plat.timer) * plat.range;
      } else {
        plat.y = plat.originY + Math.sin(plat.timer) * plat.range;
      }
      plat.dx = plat.x - prevX;
      plat.dy = plat.y - prevY;
    }

    if (this.invulnTimer > 0) this.invulnTimer--;

    // Dead animation
    if (this.marioState === 'dead') {
      this.deathTimer++;
      if (this.deathTimer > 12) {
        this.marioY += this.marioVy;
        this.marioVy = Math.min(7, this.marioVy + 0.26);
      }
      this.prevJump = this.controls.jump;
      return;
    }

    // Pole slide clear animation
    if (this.marioState === 'pole_slide') {
      const bottomY = 12 * TILE_SIZE - this.getMarioHeight();
      if (this.marioY < bottomY) {
        this.marioY = Math.min(bottomY, this.marioY + 2.5);
        this.flagY = Math.min(11 * TILE_SIZE, this.flagY + 2.5);
      } else {
        this.marioState = 'castle_walk';
        this.marioFacing = 'right';
        this.marioY = 13 * TILE_SIZE - this.getMarioHeight();
      }
      this.prevJump = this.controls.jump;
      return;
    }

    // Castle walk to door / completion
    if (this.marioState === 'castle_walk') {
      if (this.bridgeCollapseQueue.length > 0) {
        this.prevJump = this.controls.jump;
        return;
      }
      const floorY = 13 * TILE_SIZE - this.getMarioHeight();
      if (this.marioY < floorY) {
        this.marioY = Math.min(floorY, this.marioY + 2.6);
      }
      this.marioX += 1.5;
      this.animTimer++;
      if (this.animTimer % 6 === 0) this.animFrame = (this.animFrame + 1) % 3;

      const targetX = Math.min((this.level.width - 2) * TILE_SIZE, this.level.castleX);
      if (this.marioX >= targetX) {
        this.marioX = targetX;
        this.marioState = 'castle_entered';
        this.completeStage();
      }
      this.updateCamera();
      this.prevJump = this.controls.jump;
      return;
    }

    if (this.marioState === 'castle_entered') {
      this.prevJump = this.controls.jump;
      return;
    }

    // --- Active Player Movement (Super Mario TypeScript Beta physics) ---
    const isRunning = this.controls.run;
    const maxSpeed = isRunning ? 3.2 : 2.1;
    const accel = isRunning ? 0.22 : 0.16;
    const friction = this.marioGrounded ? 0.78 : 0.91;

    if (this.controls.left && !this.controls.right) {
      this.marioFacing = 'left';
      if (this.marioVx > 0.35) {
        this.marioVx -= 0.45;
        if (this.marioGrounded) this.marioState = 'skidding';
      } else {
        this.marioVx = Math.max(-maxSpeed, this.marioVx - accel);
        if (this.marioGrounded) this.marioState = 'running';
      }
    } else if (this.controls.right && !this.controls.left) {
      this.marioFacing = 'right';
      if (this.marioVx < -0.35) {
        this.marioVx += 0.45;
        if (this.marioGrounded) this.marioState = 'skidding';
      } else {
        this.marioVx = Math.min(maxSpeed, this.marioVx + accel);
        if (this.marioGrounded) this.marioState = 'running';
      }
    } else {
      this.marioVx *= friction;
      if (Math.abs(this.marioVx) < 0.18) {
        this.marioVx = 0;
        if (this.marioGrounded) this.marioState = 'idle';
      }
    }

    // Jump & Variable Jump Height
    const jumpPressed = (this.controls.jump || this.controls.up) && !this.prevJump;
    const jumpHeld = this.controls.jump || this.controls.up;
    if (jumpPressed && this.marioGrounded) {
      const speedBonus = Math.abs(this.marioVx) > 2.2 ? -0.45 : 0;
      this.marioVy = -6.5 + speedBonus;
      this.marioGrounded = false;
      this.marioState = 'jumping';
      marioRecaptchaSound.playJump(this.marioPower === 'super');
    } else if (!jumpHeld && this.marioVy < -2.4) {
      this.marioVy *= 0.56;
    }

    // Gravity
    this.marioVy = Math.min(7.5, this.marioVy + 0.28);

    // Move horizontally + resolve tile collision
    this.marioX += this.marioVx;
    const maxWorldX = this.level.width * TILE_SIZE - this.getMarioWidth();
    if (this.marioX < this.cameraX) {
      this.marioX = this.cameraX;
      this.marioVx = 0;
    } else if (this.marioX > maxWorldX) {
      this.marioX = maxWorldX;
      this.marioVx = 0;
    }
    this.resolveHorizontalCollision();

    // Move vertically + resolve tile & platform collisions
    this.marioY += this.marioVy;
    this.marioGrounded = false;
    this.resolveVerticalCollision();
    this.resolvePlatformCollision();

    if (!this.marioGrounded) {
      this.marioState = this.marioVy < 0 ? 'jumping' : 'falling';
    } else if (Math.abs(this.marioVx) > 0.2) {
      this.animTimer++;
      if (this.animTimer % (isRunning ? 4 : 6) === 0) {
        this.animFrame = (this.animFrame + 1) % 3;
      }
    } else {
      this.animFrame = 0;
    }

    // Check pit or lava hazard
    if (this.marioY > NES_HEIGHT + 4) {
      this.killMario();
      this.prevJump = jumpHeld;
      return;
    }
    if (this.checkHazardOrAxeTouch()) {
      this.prevJump = jumpHeld;
      return;
    }

    // Check coins
    this.checkCoinCollection();

    // Update & collide items (Mushroom)
    this.updateItems();

    // Update & collide enemies
    this.updateEnemies();

    // Check Flagpole goal (W-1 / W-2)
    if (this.level.flagX < 99000) {
      const marioRight = this.marioX + this.getMarioWidth();
      if (marioRight >= this.level.flagX + 4 && this.marioX <= this.level.flagX + 14) {
        this.triggerFlagpoleClear();
      }
    }

    this.updateCamera();
    this.prevJump = jumpHeld;
  }

  private resolveHorizontalCollision(): void {
    const w = this.getMarioWidth();
    const h = this.getMarioHeight();
    const topTy = Math.floor((this.marioY + 2) / TILE_SIZE);
    const botTy = Math.floor((this.marioY + h - 2) / TILE_SIZE);

    if (this.marioVx > 0) {
      const rightTx = Math.floor((this.marioX + w) / TILE_SIZE);
      for (let ty = topTy; ty <= botTy; ty++) {
        if (this.isSolidAt(rightTx, ty)) {
          this.marioX = rightTx * TILE_SIZE - w - 0.01;
          this.marioVx = 0;
          break;
        }
      }
    } else if (this.marioVx < 0) {
      const leftTx = Math.floor(this.marioX / TILE_SIZE);
      for (let ty = topTy; ty <= botTy; ty++) {
        if (this.isSolidAt(leftTx, ty)) {
          this.marioX = (leftTx + 1) * TILE_SIZE + 0.01;
          this.marioVx = 0;
          break;
        }
      }
    }
  }

  private resolveVerticalCollision(): void {
    const w = this.getMarioWidth();
    const h = this.getMarioHeight();
    const leftTx = Math.floor((this.marioX + 2) / TILE_SIZE);
    const rightTx = Math.floor((this.marioX + w - 2) / TILE_SIZE);

    if (this.marioVy >= 0) {
      const feetTy = Math.floor((this.marioY + h) / TILE_SIZE);
      for (let tx = leftTx; tx <= rightTx; tx++) {
        if (this.isSolidAt(tx, feetTy)) {
          this.marioY = feetTy * TILE_SIZE - h;
          this.marioVy = 0;
          this.marioGrounded = true;
          break;
        }
      }
    } else {
      const headTy = Math.floor(this.marioY / TILE_SIZE);
      let bumped = false;
      const centerTx = Math.floor((this.marioX + w / 2) / TILE_SIZE);
      const tryOrder = [centerTx, leftTx, rightTx];
      for (const tx of tryOrder) {
        if (this.isSolidAt(tx, headTy)) {
          this.marioY = (headTy + 1) * TILE_SIZE;
          this.marioVy = 0.5;
          if (!bumped) {
            this.handleHeadBump(tx, headTy);
            bumped = true;
          }
          break;
        }
      }
    }
  }

  private resolvePlatformCollision(): void {
    if (this.marioVy < 0) return;
    const w = this.getMarioWidth();
    const h = this.getMarioHeight();
    const feetY = this.marioY + h;

    for (const plat of this.floatingPlatforms) {
      const horizOverlap = this.marioX + w > plat.x && this.marioX < plat.x + plat.width;
      const landed = feetY >= plat.y && feetY <= plat.y + plat.height + 4 && this.marioVy >= 0;
      if (horizOverlap && landed) {
        this.marioY = plat.y - h;
        this.marioX += plat.dx;
        this.marioVy = 0;
        this.marioGrounded = true;
        break;
      }
    }
  }

  private handleHeadBump(tx: number, ty: number): void {
    const t = this.getTile(tx, ty);
    if (!t) return;

    if (t.type === 'question' || t.type === 'exclam_yellow') {
      t.bumpVel = -2.8;
      if (t.content === 'mushroom') {
        marioRecaptchaSound.playPowerUp();
        this.items.push({
          id: this.nextEntityId++,
          kind: 'mushroom',
          x: tx * TILE_SIZE,
          y: ty * TILE_SIZE - 2,
          vx: 1.0,
          vy: 0,
          emergeY: (ty - 1) * TILE_SIZE,
          emerging: true,
          collected: false,
        });
      } else {
        this.coins++;
        this.score += 200;
        marioRecaptchaSound.playCoin();
        this.coinPopups.push({
          x: tx * TILE_SIZE + 4,
          y: ty * TILE_SIZE - 12,
          vy: -3.2,
          life: 24,
        });
        this.spawnScoreText(tx * TILE_SIZE + 8, ty * TILE_SIZE - 8, '200');
      }

      if (t.coinsLeft && t.coinsLeft > 1) {
        t.coinsLeft--;
      } else {
        t.type = 'question_empty';
        t.content = 'none';
      }
      return;
    }

    if (t.type === 'brick') {
      if (this.marioPower === 'super') {
        this.level.tiles[ty][tx] = null;
        this.score += 50;
        marioRecaptchaSound.playBump();
        for (const [vx, vy] of [
          [-1.5, -4],
          [1.5, -4],
          [-1, -2.5],
          [1, -2.5],
        ]) {
          this.particles.push({
            x: tx * TILE_SIZE + 8,
            y: ty * TILE_SIZE + 8,
            vx,
            vy,
            life: 28,
            color: NES_PALETTE.BRICK_RED,
            size: 5,
          });
        }
      } else {
        t.bumpVel = -2.4;
        marioRecaptchaSound.playBump();
      }
      return;
    }

    marioRecaptchaSound.playBump();
  }

  private checkHazardOrAxeTouch(): boolean {
    const w = this.getMarioWidth();
    const h = this.getMarioHeight();
    const leftTx = Math.floor((this.marioX + 2) / TILE_SIZE);
    const rightTx = Math.floor((this.marioX + w - 2) / TILE_SIZE);
    const topTy = Math.floor((this.marioY + 2) / TILE_SIZE);
    const botTy = Math.floor((this.marioY + h - 2) / TILE_SIZE);

    for (let ty = topTy; ty <= botTy; ty++) {
      for (let tx = leftTx; tx <= rightTx; tx++) {
        const t = this.getTile(tx, ty);
        if (!t) continue;
        if (t.type === 'lava') {
          this.killMario();
          return true;
        }
        if (t.type === 'axe') {
          this.triggerAxeClear(tx, ty);
          return true;
        }
      }
    }
    return false;
  }

  private checkCoinCollection(): void {
    const mx = this.marioX;
    const my = this.marioY;
    const mw = this.getMarioWidth();
    const mh = this.getMarioHeight();

    this.level.coins.forEach((c: Point, idx: number) => {
      if (this.collectedCoins.has(idx)) return;
      if (mx + mw > c.x && mx < c.x + 10 && my + mh > c.y && my < c.y + 14) {
        this.collectedCoins.add(idx);
        this.coins++;
        this.score += 200;
        marioRecaptchaSound.playCoin();
        this.spawnScoreText(c.x + 5, c.y, '200');
      }
    });
  }

  private updateItems(): void {
    const mx = this.marioX;
    const my = this.marioY;
    const mw = this.getMarioWidth();
    const mh = this.getMarioHeight();

    for (const item of this.items) {
      if (item.collected) continue;

      if (item.emerging) {
        item.y -= 0.7;
        if (item.y <= item.emergeY) {
          item.y = item.emergeY;
          item.emerging = false;
        }
      } else {
        item.vy = Math.min(6, item.vy + 0.25);
        item.x += item.vx;
        const hitRight = item.vx > 0 && this.isSolidAt(Math.floor((item.x + 16) / TILE_SIZE), Math.floor((item.y + 8) / TILE_SIZE));
        const hitLeft = item.vx < 0 && this.isSolidAt(Math.floor(item.x / TILE_SIZE), Math.floor((item.y + 8) / TILE_SIZE));
        if (hitRight || hitLeft) {
          item.vx = -item.vx;
        }

        item.y += item.vy;
        const feetTy = Math.floor((item.y + 16) / TILE_SIZE);
        const midTx = Math.floor((item.x + 8) / TILE_SIZE);
        if (item.vy >= 0 && this.isSolidAt(midTx, feetTy)) {
          item.y = feetTy * TILE_SIZE - 16;
          item.vy = 0;
        }
      }

      if (mx + mw > item.x && mx < item.x + 16 && my + mh > item.y && my < item.y + 16) {
        item.collected = true;
        this.score += 1000;
        this.spawnScoreText(item.x + 8, item.y - 4, '1000');
        marioRecaptchaSound.playPowerUp();
        if (this.marioPower === 'small') {
          this.marioY -= 12;
          this.marioPower = 'super';
        }
      }
    }
    this.items = this.items.filter(it => !it.collected && it.y < NES_HEIGHT + 32);
  }

  private updateEnemies(): void {
    const mx = this.marioX;
    const my = this.marioY;
    const mw = this.getMarioWidth();
    const mh = this.getMarioHeight();

    for (const en of this.enemies) {
      if (!en.alive) continue;
      en.animTimer++;

      if (en.state === 'squashed') {
        en.stateTimer--;
        if (en.stateTimer <= 0) en.alive = false;
        continue;
      }

      // Skip simulation for enemies far offscreen right
      if (en.x > this.cameraX + NES_WIDTH + 96) continue;

      if (en.type === 'piranha') {
        en.stateTimer = (en.stateTimer + 1) % 140;
        if (en.stateTimer < 45) {
          en.y = en.homeY - 22;
        } else if (en.stateTimer < 70) {
          en.y = en.homeY - 22 + ((en.stateTimer - 45) / 25) * 22;
        } else if (en.stateTimer < 115) {
          en.y = en.homeY;
        } else {
          en.y = en.homeY - ((en.stateTimer - 115) / 25) * 22;
        }
      } else if (en.type === 'lava_bubble') {
        en.y += en.vy;
        en.vy += 0.16;
        if (en.y >= en.homeY) {
          en.y = en.homeY;
          en.stateTimer++;
          if (en.stateTimer > 35) {
            en.stateTimer = 0;
            en.vy = -5.2;
          }
        }
      } else {
        // Walking / Koopa / Shell / Bowser physics
        if (en.state === 'shell_moving') {
          en.x += en.vx;
          // Hit other enemies
          for (const other of this.enemies) {
            if (other.id !== en.id && other.alive && other.state !== 'squashed' && other.type !== 'piranha' && other.type !== 'lava_bubble') {
              if (
                en.x + en.width > other.x &&
                en.x < other.x + other.width &&
                en.y + en.height > other.y &&
                en.y < other.y + other.height
              ) {
                other.alive = false;
                this.score += 200;
                this.spawnScoreText(other.x + 8, other.y - 4, '200');
                marioRecaptchaSound.playKick();
              }
            }
          }
        } else if (en.state !== 'shell_idle') {
          if (en.type === 'bowser') {
            en.stateTimer++;
            if (en.stateTimer % 95 === 45 && en.vy === 0) {
              en.vy = -4.2;
            }
            // Keep Bowser on generated bridge bounds
            const bounds = this.level.bridgeBounds || { startTx: 48, endTx: 60, ty: 11 };
            const minBowserX = bounds.startTx * TILE_SIZE;
            const maxBowserX = Math.max(minBowserX + TILE_SIZE, (bounds.endTx - 2) * TILE_SIZE);
            if (en.x <= minBowserX) en.vx = Math.abs(en.vx);
            if (en.x >= maxBowserX) en.vx = -Math.abs(en.vx);
          }
          en.x += en.vx;
        }

        en.vy = Math.min(6, en.vy + 0.26);
        en.y += en.vy;

        // Horizontal wall bounce
        const midTy = Math.floor((en.y + en.height * 0.5) / TILE_SIZE);
        const hitLeft = en.vx < 0 && this.isSolidAt(Math.floor(en.x / TILE_SIZE), midTy);
        const hitRight = en.vx > 0 && this.isSolidAt(Math.floor((en.x + en.width) / TILE_SIZE), midTy);
        if (hitLeft || hitRight) {
          en.vx = -en.vx;
          en.facing = en.vx < 0 ? 'left' : 'right';
        }

        // Red Koopa ledge turn-around
        if (en.type === 'red_koopa' && en.state === 'walk' && en.vy >= 0) {
          const leadX = en.vx < 0 ? en.x - 2 : en.x + en.width + 2;
          const feetTy = Math.floor((en.y + en.height + 2) / TILE_SIZE);
          if (!this.isSolidAt(Math.floor(leadX / TILE_SIZE), feetTy)) {
            en.vx = -en.vx;
            en.facing = en.vx < 0 ? 'left' : 'right';
          }
        }

        // Floor collision
        const feetTy = Math.floor((en.y + en.height) / TILE_SIZE);
        const leftTx = Math.floor((en.x + 2) / TILE_SIZE);
        const rightTx = Math.floor((en.x + en.width - 2) / TILE_SIZE);
        if (en.vy >= 0 && (this.isSolidAt(leftTx, feetTy) || this.isSolidAt(rightTx, feetTy))) {
          en.y = feetTy * TILE_SIZE - en.height;
          en.vy = 0;
        }

        if (en.y > NES_HEIGHT + 32) {
          en.alive = false;
          continue;
        }
      }

      // Collision with Mario
      const hitX = mx + mw > en.x + 2 && mx < en.x + en.width - 2;
      const hitY = my + mh > en.y + 2 && my < en.y + en.height - 2;
      if (!hitX || !hitY) continue;

      const isStompable = en.type !== 'piranha' && en.type !== 'lava_bubble' && en.type !== 'bowser';
      const marioStomping = isStompable && this.marioVy > 0.2 && my + mh - this.marioVy <= en.y + en.height * 0.6;

      if (en.state === 'shell_idle') {
        const kickDir = mx + mw / 2 < en.x + en.width / 2 ? 1 : -1;
        en.state = 'shell_moving';
        en.vx = kickDir * 3.8;
        this.score += 100;
        marioRecaptchaSound.playKick();
        this.marioX += kickDir < 0 ? -4 : 4;
        continue;
      }

      if (marioStomping) {
        this.marioVy = -5.0;
        this.marioGrounded = false;
        this.score += 100;
        this.spawnScoreText(en.x + 8, en.y - 4, '100');
        marioRecaptchaSound.playStomp();

        if (en.type === 'koopa' || en.type === 'red_koopa') {
          en.state = 'shell_idle';
          en.vx = 0;
          en.height = 14;
          en.y += 8;
        } else {
          en.state = 'squashed';
          en.vx = 0;
          en.stateTimer = 18;
        }
      } else if (this.invulnTimer === 0) {
        this.damageMario();
      }
    }
  }

  private damageMario(): void {
    if (this.marioPower === 'super') {
      this.marioPower = 'small';
      this.marioY += 12;
      this.invulnTimer = 90;
      marioRecaptchaSound.playHurt();
      return;
    }
    this.killMario();
  }

  private killMario(): void {
    if (this.isDead || this.isStageClear) return;
    this.isDead = true;
    this.marioState = 'dead';
    this.marioVx = 0;
    this.marioVy = -5.6;
    this.deathTimer = 0;
    marioRecaptchaSound.playDie();
  }

  private triggerFlagpoleClear(): void {
    if (this.isStageClear || this.marioState === 'pole_slide' || this.marioState === 'castle_walk') return;
    this.marioState = 'pole_slide';
    this.marioVx = 0;
    this.marioVy = 0;
    this.marioX = this.level.flagX + 2;
    this.score += 1000;
    this.spawnScoreText(this.marioX, this.marioY - 8, '1000');
    marioRecaptchaSound.playStageClear();
  }

  private triggerAxeClear(axeTx: number, axeTy: number): void {
    if (this.isStageClear || this.marioState === 'castle_walk' || this.marioState === 'castle_entered') return;
    this.level.tiles[axeTy][axeTx] = null;
    const bounds = this.level.bridgeBounds || { startTx: 48, endTx: 60, ty: 11 };
    for (let tx = bounds.startTx; tx <= bounds.endTx; tx++) {
      if (this.level.tiles[bounds.ty]?.[tx]?.type === 'bridge') {
        this.bridgeCollapseQueue.push({ tx, ty: bounds.ty });
      }
    }
    for (const en of this.enemies) {
      if (en.type === 'bowser') {
        en.vx = 0;
        en.vy = 2;
      }
    }
    this.marioState = 'castle_walk';
    this.marioVx = 0;
    this.marioVy = 0;
    this.score += 2000;
    this.spawnScoreText(this.marioX, this.marioY - 8, '2000');
    marioRecaptchaSound.playStageClear();
  }

  private completeStage(): void {
    if (this.clearNotified) return;
    this.isStageClear = true;
    this.clearNotified = true;
    const timeBonus = this.timeLeft * 25;
    this.score += timeBonus;
    this.onStageClearCallback?.({
      stageId: this.stageId,
      seed: this.seed,
      seedCode: this.seedCode,
      score: this.score,
      coins: this.coins,
      elapsedMs: Math.round(this.elapsedMs),
    });
  }

  private spawnScoreText(x: number, y: number, text: string): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: -0.6,
      life: 26,
      color: '#ffffff',
      size: 8,
      text,
    });
  }

  private updateCamera(): void {
    const maxCam = Math.max(0, this.level.width * TILE_SIZE - NES_WIDTH);
    const target = Math.max(this.cameraX, Math.min(maxCam, this.marioX - NES_WIDTH * 0.38));
    this.cameraX = Math.round(target);
  }
}

/**
 * Renders the current MarioRecaptchaEngine state onto a 256x240 NES canvas
 * using pixel-crisp tiles, Mario sprites, enemies, flagpole/castle, and particles.
 */
export function renderMarioRecaptchaFrame(
  ctx: CanvasRenderingContext2D,
  engine: MarioRecaptchaEngine,
  tick: number
): void {
  ctx.imageSmoothingEnabled = false;
  const lv = engine.level;
  const camX = Math.floor(engine.cameraX);

  // 1. Background sky / cavern / castle
  ctx.fillStyle = lv.bgColor;
  ctx.fillRect(0, 0, NES_WIDTH, NES_HEIGHT);

  if (lv.theme === 'overworld') {
    // Scenery clouds & hills (NES parallax feel)
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 190 - camX * 0.45) % (NES_WIDTH + 160)) - 40;
      const cy = i % 2 === 0 ? 34 : 56;
      drawCloud(ctx, Math.round(cx), cy);
    }
    for (let i = 0; i < 8; i++) {
      const hx = i * 240 - camX;
      if (hx > -80 && hx < NES_WIDTH + 40) {
        drawHill(ctx, Math.round(hx), 13 * TILE_SIZE);
      }
    }
  } else if (lv.theme === 'castle') {
    // Subtle dungeon stone pillars in background
    ctx.fillStyle = '#24182e';
    for (let px = -(camX % 64); px < NES_WIDTH; px += 64) {
      ctx.fillRect(px + 20, 32, 16, 176);
    }
  }

  // 2. Castle & Flagpole behind Mario
  if (lv.flagX < 99000) {
    const fx = lv.flagX - camX;
    if (fx > -24 && fx < NES_WIDTH + 24) {
      // Pole
      ctx.fillStyle = '#d8f8d8';
      ctx.fillRect(fx + 7, 3 * TILE_SIZE, 2, 9 * TILE_SIZE);
      // Pole top ball
      ctx.fillStyle = NES_PALETTE.PIPE_LIGHT;
      ctx.fillRect(fx + 5, 3 * TILE_SIZE - 4, 6, 6);
      // Flag triangle
      ctx.fillStyle = NES_PALETTE.MARIO_RED;
      ctx.fillRect(fx - 7, engine.flagY, 14, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx - 4, engine.flagY + 3, 4, 4);
    }
  }

  const castleScreenX = lv.castleX - camX;
  if (castleScreenX > -80 && castleScreenX < NES_WIDTH + 80) {
    drawCastle(ctx, Math.round(castleScreenX), 13 * TILE_SIZE, lv.theme === 'castle');
  }

  // 3. Tiles
  const startTx = Math.max(0, Math.floor(camX / TILE_SIZE));
  const endTx = Math.min(lv.width - 1, Math.ceil((camX + NES_WIDTH) / TILE_SIZE));

  for (let ty = 0; ty < lv.height; ty++) {
    for (let tx = startTx; tx <= endTx; tx++) {
      const tile = lv.tiles[ty][tx];
      if (!tile) continue;
      const sx = tx * TILE_SIZE - camX;
      const sy = ty * TILE_SIZE + Math.round(tile.bumpOffset);
      drawTile(ctx, tile, sx, sy, tick);
    }
  }

  // 4. Coins
  lv.coins.forEach((c, idx) => {
    if (engine.collectedCoins.has(idx)) return;
    const sx = c.x - camX;
    if (sx < -16 || sx > NES_WIDTH + 16) return;
    const pulse = Math.floor(tick / 10) % 2 === 0;
    ctx.fillStyle = NES_PALETTE.COIN_GOLD;
    ctx.fillRect(sx + (pulse ? 2 : 3), c.y, pulse ? 8 : 6, 12);
    ctx.fillStyle = NES_PALETTE.COIN_LIGHT;
    ctx.fillRect(sx + 4, c.y + 2, 2, 8);
  });

  // 5. Floating platforms
  for (const plat of engine.floatingPlatforms) {
    const sx = Math.round(plat.x - camX);
    const sy = Math.round(plat.y);
    ctx.fillStyle = '#f8d878';
    ctx.fillRect(sx, sy, plat.width, plat.height);
    ctx.fillStyle = '#883800';
    ctx.fillRect(sx, sy + plat.height - 2, plat.width, 2);
  }

  // 6. Items (Super Mushroom)
  for (const item of engine.items) {
    const sx = Math.round(item.x - camX);
    const sy = Math.round(item.y);
    // Mushroom cap
    ctx.fillStyle = NES_PALETTE.MARIO_RED;
    ctx.fillRect(sx + 2, sy, 12, 8);
    ctx.fillRect(sx, sy + 2, 16, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx + 3, sy + 2, 3, 3);
    ctx.fillRect(sx + 10, sy + 2, 3, 3);
    // Stem
    ctx.fillStyle = NES_PALETTE.MARIO_SKIN;
    ctx.fillRect(sx + 3, sy + 8, 10, 7);
    ctx.fillStyle = '#000000';
    ctx.fillRect(sx + 5, sy + 10, 2, 3);
    ctx.fillRect(sx + 9, sy + 10, 2, 3);
  }

  // 7. Enemies
  for (const en of engine.enemies) {
    if (!en.alive) continue;
    const sx = Math.round(en.x - camX);
    if (sx < -32 || sx > NES_WIDTH + 32) continue;
    drawEnemy(ctx, en, sx, Math.round(en.y), tick);
  }

  // 8. Mario
  const marioVisible = engine.invulnTimer === 0 || Math.floor(engine.invulnTimer / 4) % 2 === 0;
  if (marioVisible) {
    drawMario(
      ctx,
      Math.round(engine.marioX - camX),
      Math.round(engine.marioY),
      engine.marioPower === 'super',
      engine.marioFacing,
      engine.marioState,
      engine.animFrame
    );
  }

  // 9. Coin popups & Particles
  for (const cp of engine.coinPopups) {
    const sx = Math.round(cp.x - camX);
    ctx.fillStyle = NES_PALETTE.COIN_GOLD;
    ctx.fillRect(sx, Math.round(cp.y), 6, 10);
  }

  for (const p of engine.particles) {
    const sx = Math.round(p.x - camX);
    if (p.text) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px monospace';
      ctx.fillText(p.text, sx - 6, Math.round(p.y));
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, Math.round(p.y), p.size, p.size);
    }
  }
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = NES_PALETTE.CLOUD_WHITE;
  ctx.fillRect(x + 8, y, 20, 12);
  ctx.fillRect(x, y + 6, 36, 10);
  ctx.fillStyle = NES_PALETTE.CLOUD_BLUE;
  ctx.fillRect(x + 2, y + 14, 32, 2);
}

function drawHill(ctx: CanvasRenderingContext2D, x: number, groundY: number): void {
  ctx.fillStyle = NES_PALETTE.HILL_GREEN;
  ctx.fillRect(x, groundY - 24, 48, 24);
  ctx.fillRect(x + 8, groundY - 36, 32, 12);
  ctx.fillRect(x + 16, groundY - 44, 16, 8);
  ctx.fillStyle = NES_PALETTE.HILL_DARK;
  ctx.fillRect(x + 14, groundY - 20, 4, 8);
  ctx.fillRect(x + 30, groundY - 14, 4, 6);
}

function drawCastle(ctx: CanvasRenderingContext2D, x: number, groundY: number, isFinal: boolean): void {
  const w = 64;
  const h = 64;
  ctx.fillStyle = isFinal ? NES_PALETTE.CASTLE_SHADOW : NES_PALETTE.BRICK_RED;
  ctx.fillRect(x, groundY - h, w, h);
  ctx.fillRect(x + 14, groundY - h - 18, 36, 18);
  // Battlements
  for (let bx = 0; bx < w; bx += 12) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(x + bx + 6, groundY - h - 4, 6, 4);
  }
  // Arched door
  ctx.fillStyle = '#000000';
  ctx.fillRect(x + 24, groundY - 28, 16, 28);
  ctx.fillRect(x + 26, groundY - 32, 12, 4);
  // Windows
  ctx.fillRect(x + 18, groundY - h - 10, 6, 8);
  ctx.fillRect(x + 40, groundY - h - 10, 6, 8);
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: BlockTile,
  x: number,
  y: number,
  tick: number
): void {
  switch (tile.type) {
    case 'ground':
      ctx.fillStyle = NES_PALETTE.GROUND_ORANGE;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.GROUND_LIGHT;
      ctx.fillRect(x, y, 16, 2);
      ctx.fillStyle = NES_PALETTE.GROUND_DARK;
      ctx.fillRect(x + 3, y + 6, 4, 4);
      ctx.fillRect(x + 10, y + 10, 4, 4);
      break;
    case 'underground_ground':
      ctx.fillStyle = NES_PALETTE.UG_GROUND;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.UG_LIGHT;
      ctx.fillRect(x, y, 16, 2);
      ctx.fillStyle = NES_PALETTE.UG_DARK;
      ctx.fillRect(x + 4, y + 6, 4, 4);
      ctx.fillRect(x + 11, y + 11, 3, 3);
      break;
    case 'underground_brick':
      ctx.fillStyle = NES_PALETTE.UG_GROUND;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = '#000000';
      ctx.fillRect(x, y + 7, 16, 2);
      ctx.fillRect(x + 7, y, 2, 8);
      ctx.fillRect(x + 15, y + 8, 1, 8);
      break;
    case 'brick':
      ctx.fillStyle = NES_PALETTE.BRICK_RED;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.BRICK_LIGHT;
      ctx.fillRect(x, y, 16, 1);
      ctx.fillStyle = '#000000';
      ctx.fillRect(x, y + 7, 16, 2);
      ctx.fillRect(x + 7, y, 2, 8);
      ctx.fillRect(x + 15, y + 8, 1, 8);
      break;
    case 'question':
    case 'exclam_yellow': {
      const flash = Math.floor(tick / 16) % 2 === 0;
      ctx.fillStyle =
        tile.type === 'exclam_yellow'
          ? NES_PALETTE.EXCLAM_YELLOW
          : flash
            ? NES_PALETTE.QUESTION_BG
            : '#fca848';
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.QUESTION_DARK;
      ctx.strokeRect(x + 0.5, y + 0.5, 15, 15);
      ctx.fillRect(x + 2, y + 2, 2, 2);
      ctx.fillRect(x + 12, y + 2, 2, 2);
      ctx.fillStyle = '#682000';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(tile.type === 'exclam_yellow' ? '!' : '?', x + 5, y + 12);
      break;
    }
    case 'question_empty':
      ctx.fillStyle = NES_PALETTE.QUESTION_EMPTY;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = '#000000';
      ctx.fillRect(x + 2, y + 2, 2, 2);
      ctx.fillRect(x + 12, y + 2, 2, 2);
      ctx.fillRect(x + 2, y + 12, 2, 2);
      ctx.fillRect(x + 12, y + 12, 2, 2);
      break;
    case 'hard_block':
      ctx.fillStyle = NES_PALETTE.GROUND_LIGHT;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.GROUND_DARK;
      ctx.fillRect(x + 2, y + 2, 12, 12);
      ctx.fillStyle = NES_PALETTE.GROUND_ORANGE;
      ctx.fillRect(x + 4, y + 4, 8, 8);
      break;
    case 'pipe_top_left':
    case 'pipe_top_right':
    case 'pipe_body_left':
    case 'pipe_body_right': {
      const isLeft = tile.type.endsWith('_left');
      ctx.fillStyle = NES_PALETTE.PIPE_GREEN;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = isLeft ? NES_PALETTE.PIPE_LIGHT : NES_PALETTE.PIPE_DARK;
      ctx.fillRect(isLeft ? x + 2 : x + 10, y, 4, 16);
      if (tile.type.startsWith('pipe_top_')) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(x, y, 16, 1);
        ctx.fillRect(x, y + 15, 16, 1);
      }
      break;
    }
    case 'castle_brick':
    case 'castle_stone':
      ctx.fillStyle = NES_PALETTE.CASTLE_BRICK;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.CASTLE_SHADOW;
      ctx.fillRect(x, y + 8, 16, 2);
      ctx.fillRect(x + 8, y, 2, 8);
      break;
    case 'bridge':
      ctx.fillStyle = '#c84c0c';
      ctx.fillRect(x, y, 16, 8);
      ctx.fillStyle = '#f8b800';
      ctx.fillRect(x + 2, y + 2, 12, 3);
      break;
    case 'lava': {
      const wave = Math.floor(tick / 12) % 2 === 0;
      ctx.fillStyle = NES_PALETTE.LAVA_RED;
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = NES_PALETTE.LAVA_GLOW;
      ctx.fillRect(x + (wave ? 0 : 4), y, 8, 3);
      break;
    }
    case 'axe':
      ctx.fillStyle = '#883800';
      ctx.fillRect(x + 7, y + 2, 3, 13);
      ctx.fillStyle = Math.floor(tick / 10) % 2 === 0 ? '#fce078' : '#d8d8d8';
      ctx.fillRect(x + 2, y + 1, 7, 7);
      break;
  }
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  en: ActiveEnemy,
  x: number,
  y: number,
  tick: number
): void {
  if (en.type === 'goomba') {
    if (en.state === 'squashed') {
      ctx.fillStyle = NES_PALETTE.GOOMBA_LIGHT;
      ctx.fillRect(x + 1, y + 10, 14, 6);
      return;
    }
    ctx.fillStyle = NES_PALETTE.GOOMBA_LIGHT;
    ctx.fillRect(x + 2, y + 1, 12, 10);
    ctx.fillStyle = NES_PALETTE.MARIO_SKIN;
    ctx.fillRect(x + 4, y + 5, 3, 3);
    ctx.fillRect(x + 9, y + 5, 3, 3);
    ctx.fillStyle = '#000000';
    ctx.fillRect(x + 5, y + 6, 1, 2);
    ctx.fillRect(x + 10, y + 6, 1, 2);
    const step = Math.floor(en.animTimer / 8) % 2 === 0;
    ctx.fillRect(x + (step ? 2 : 4), y + 12, 4, 4);
    ctx.fillRect(x + (step ? 10 : 8), y + 12, 4, 4);
    return;
  }

  if (en.type === 'koopa' || en.type === 'red_koopa') {
    const shellColor = en.type === 'red_koopa' ? NES_PALETTE.KOOPA_RED : NES_PALETTE.KOOPA_GREEN;
    if (en.state === 'shell_idle' || en.state === 'shell_moving') {
      ctx.fillStyle = shellColor;
      ctx.fillRect(x + 1, y + 2, 14, 10);
      ctx.fillStyle = NES_PALETTE.KOOPA_BELLY;
      ctx.fillRect(x + 3, y + 11, 10, 3);
      return;
    }
    // Head
    ctx.fillStyle = NES_PALETTE.KOOPA_BELLY;
    ctx.fillRect(en.facing === 'left' ? x + 2 : x + 9, y + 2, 6, 7);
    // Shell
    ctx.fillStyle = shellColor;
    ctx.fillRect(x + 2, y + 8, 12, 10);
    ctx.fillStyle = NES_PALETTE.KOOPA_BELLY;
    ctx.fillRect(x + 3, y + 18, 4, 4);
    ctx.fillRect(x + 9, y + 18, 4, 4);
    return;
  }

  if (en.type === 'piranha') {
    ctx.fillStyle = NES_PALETTE.PIPE_GREEN;
    ctx.fillRect(x + 5, y + 10, 6, 12);
    ctx.fillStyle = NES_PALETTE.MARIO_RED;
    ctx.fillRect(x + 1, y, 14, 11);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 3, y + 3, 3, 3);
    ctx.fillRect(x + 10, y + 3, 3, 3);
    return;
  }

  if (en.type === 'lava_bubble') {
    ctx.fillStyle = Math.floor(tick / 6) % 2 === 0 ? NES_PALETTE.LAVA_GLOW : NES_PALETTE.LAVA_RED;
    ctx.fillRect(x + 2, y + 2, 12, 12);
    ctx.fillStyle = '#fce078';
    ctx.fillRect(x + 5, y + 5, 6, 6);
    return;
  }

  if (en.type === 'bowser') {
    ctx.fillStyle = NES_PALETTE.KOOPA_GREEN;
    ctx.fillRect(x + 4, y + 2, 16, 16);
    ctx.fillStyle = '#f8b800';
    ctx.fillRect(x, y + 4, 8, 10); // Snout/horns
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 10, y, 4, 3); // Spikes
    ctx.fillRect(x + 16, y + 2, 4, 3);
    ctx.fillStyle = NES_PALETTE.KOOPA_BELLY;
    ctx.fillRect(x + 4, y + 18, 6, 6);
    ctx.fillRect(x + 14, y + 18, 6, 6);
  }
}

function drawMario(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isSuper: boolean,
  facing: 'left' | 'right',
  state: MarioState,
  animFrame: number
): void {
  const h = isSuper ? 28 : 16;
  // Cap
  ctx.fillStyle = NES_PALETTE.MARIO_RED;
  ctx.fillRect(x + 2, y, 10, 4);
  ctx.fillRect(facing === 'right' ? x + 2 : x, y + 2, 12, 2);

  // Face
  ctx.fillStyle = NES_PALETTE.MARIO_SKIN;
  ctx.fillRect(x + 2, y + 4, 10, isSuper ? 7 : 5);
  ctx.fillStyle = '#000000';
  ctx.fillRect(facing === 'right' ? x + 9 : x + 4, y + 5, 2, 2);

  // Body & Overalls
  const bodyTop = isSuper ? y + 11 : y + 9;
  const bodyH = isSuper ? 12 : 5;
  ctx.fillStyle = NES_PALETTE.MARIO_RED;
  ctx.fillRect(x + 2, bodyTop, 10, Math.floor(bodyH * 0.5));
  ctx.fillStyle = NES_PALETTE.MARIO_BLUE;
  ctx.fillRect(x + 2, bodyTop + Math.floor(bodyH * 0.45), 10, Math.ceil(bodyH * 0.55));

  // Feet / Run stride
  ctx.fillStyle = NES_PALETTE.MARIO_BROWN;
  if (state === 'running' && animFrame % 2 === 1) {
    ctx.fillRect(x + 1, y + h - 3, 5, 3);
    ctx.fillRect(x + 9, y + h - 4, 5, 3);
  } else {
    ctx.fillRect(x + 2, y + h - 3, 4, 3);
    ctx.fillRect(x + 8, y + h - 3, 4, 3);
  }
}
