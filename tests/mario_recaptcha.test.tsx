import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const signInWithPopupMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: {
      uid: 'mario-user-001',
      displayName: 'Mario Test',
      email: 'mario.tester@example.com',
      photoURL: null,
    },
  }))
);

const mockAuth = vi.hoisted(() => ({
  currentUser: null as null | { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null },
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => mockAuth),
  GoogleAuthProvider: vi.fn(function () {
    return { setCustomParameters: vi.fn() };
  }),
  signInWithPopup: signInWithPopupMock,
  signInWithCredential: vi.fn(),
  signOut: vi.fn(async () => {}),
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn((_db: any, collName: string) => ({ collName })),
  doc: vi.fn((_db: any, collName: string, id: string) => ({ path: `${collName}/${id}`, collName, id })),
  setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  getDocs: vi.fn(async () => ({ empty: true, docs: [], forEach: () => {} })),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  getDocFromServer: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import {
  BlockTile,
  LevelData,
  MARIO_RECAPTCHA_STAGES,
  MarioRecaptchaStageId,
  createMarioRecaptchaLevel,
  formatSeedCode,
} from '../src/game/marioRecaptchaLevels';
import { MarioRecaptchaEngine, NES_HEIGHT, NES_WIDTH, TILE_SIZE } from '../src/game/marioRecaptchaEngine';
import {
  clearMarioRecaptchaProof,
  consumeMarioRecaptchaProof,
  ensureMarioRecaptchaVerified,
  getValidMarioRecaptchaProof,
  isMarioRecaptchaProofValid,
  issueMarioRecaptchaProof,
  registerMarioRecaptchaGate,
} from '../src/services/marioRecaptcha';
import {
  clearGoogleAuthenticatorSession,
  issueGoogleAuthenticatorSessionProof,
  registerGoogleAuthenticatorGate,
} from '../src/services/googleAuthenticator';
import { loginWithGoogle, logoutGoogle } from '../src/firebase';
import { MarioRecaptchaModal } from '../src/components/MarioRecaptchaModal';

function findFirstTile(
  level: LevelData,
  predicate: (tile: BlockTile, tx: number, ty: number) => boolean
): { tx: number; ty: number; tile: BlockTile } | null {
  for (let ty = 0; ty < level.height; ty++) {
    for (let tx = 0; tx < level.width; tx++) {
      const cell = level.tiles[ty][tx];
      if (cell && predicate(cell, tx, ty)) {
        return { tx, ty, tile: cell };
      }
    }
  }
  return null;
}

describe('Super Mario TypeScript Beta pre-login reCAPTCHA (Random Seed Procedural Stages)', () => {
  beforeEach(() => {
    clearMarioRecaptchaProof();
    clearGoogleAuthenticatorSession();
    signInWithPopupMock.mockClear();
  });

  it('generates randomized, passable procedural layouts from random seeds and reproduces exact layouts for fixed seeds', () => {
    expect(MARIO_RECAPTCHA_STAGES.map(s => s.id)).toEqual([
      'wiki-1-overworld',
      'wiki-2-caverna',
      'wiki-5-castelo',
    ]);

    const stages: MarioRecaptchaStageId[] = [
      'wiki-1-overworld',
      'wiki-2-caverna',
      'wiki-5-castelo',
    ];

    for (const stageId of stages) {
      const seeds = [104729, 224737, 519283, 881921, 991237];
      const fingerprints = new Set<string>();

      for (const seed of seeds) {
        const level = createMarioRecaptchaLevel(stageId, seed);
        expect(level.seed).toBe(seed);
        expect(level.seedCode).toBe(formatSeedCode(seed));

        // Safe spawn zone (x = 0..7 has solid floor at row 13)
        for (let tx = 0; tx <= 7; tx++) {
          expect(level.tiles[13][tx]).not.toBeNull();
        }
        expect(level.enemies.every(e => e.x >= 8 * TILE_SIZE)).toBe(true);

        // No unbridged pit/lava wider than 4 tiles
        let emptyFloorRun = 0;
        for (let tx = 0; tx < level.width; tx++) {
          const hasFloor = Boolean(level.tiles[13][tx]) || Boolean(level.tiles[11][tx]);
          if (!hasFloor) {
            emptyFloorRun++;
            expect(emptyFloorRun).toBeLessThanOrEqual(4);
          } else {
            emptyFloorRun = 0;
          }
        }

        if (stageId === 'wiki-5-castelo') {
          expect(level.bridgeBounds).toBeDefined();
          const axeTile = findFirstTile(level, t => t.type === 'axe');
          expect(axeTile).not.toBeNull();
          expect(level.enemies.some(e => e.type === 'bowser')).toBe(true);
        } else {
          const flagTx = Math.round(level.flagX / TILE_SIZE);
          expect(level.tiles[12][flagTx]?.type).toBe('hard_block');
          expect(level.castleX).toBeGreaterThan(level.flagX);
        }

        fingerprints.add(
          `${level.width}|${level.enemies.map(e => `${e.type}@${e.x}`).join(',')}`
        );
      }

      // Different seeds produce varied formats
      expect(fingerprints.size).toBeGreaterThanOrEqual(3);

      // Same seed produces identical deterministic layout
      const fixedA = createMarioRecaptchaLevel(stageId, 424242);
      const fixedB = createMarioRecaptchaLevel(stageId, 424242);
      expect(fixedA.width).toBe(fixedB.width);
      expect(fixedA.enemies).toEqual(fixedB.enemies);
      expect(fixedA.tiles).toEqual(fixedB.tiles);
    }

    // Omitting seed generates fresh random seeds across consecutive calls
    const randomA = createMarioRecaptchaLevel('wiki-1-overworld');
    const randomB = createMarioRecaptchaLevel('wiki-1-overworld');
    expect(randomA.seed).toBeGreaterThan(0);
    expect(randomB.seed).toBeGreaterThan(0);
  });

  it('simulates seeded W-1 Overworld: coin/? block, Super Mushroom growth, enemy stomp, damage downgrade, and Flagpole clear', () => {
    const clearSpy = vi.fn();
    const engine = new MarioRecaptchaEngine('wiki-1-overworld', clearSpy, 104729);
    expect(engine.seed).toBe(104729);
    expect(engine.seedCode).toBe(formatSeedCode(104729));

    const coinBlock = findFirstTile(
      engine.level,
      t => (t.type === 'question' || t.type === 'exclam_yellow') && t.content === 'coin'
    )!;
    expect(coinBlock).not.toBeNull();

    engine.marioX = coinBlock.tx * TILE_SIZE + 1;
    engine.marioY = (coinBlock.ty + 1) * TILE_SIZE + 2;
    engine.marioVy = -5;
    engine.setControls({ jump: true });
    engine.step(2);
    expect(engine.coins).toBeGreaterThanOrEqual(1);
    expect(engine.score).toBeGreaterThanOrEqual(200);

    const mushroomBlock = findFirstTile(
      engine.level,
      t => t.type === 'question' && t.content === 'mushroom'
    )!;
    expect(mushroomBlock).not.toBeNull();

    engine.cameraX = Math.max(0, mushroomBlock.tx * TILE_SIZE - 80);
    engine.marioX = mushroomBlock.tx * TILE_SIZE + 1;
    engine.marioY = (mushroomBlock.ty + 1) * TILE_SIZE + 2;
    engine.marioVy = -5;
    engine.step(3);
    expect(engine.items.length).toBeGreaterThanOrEqual(1);

    const mushroom = engine.items[0];
    mushroom.emerging = false;
    engine.marioX = mushroom.x;
    engine.marioY = mushroom.y;
    engine.marioVy = 0;
    engine.step(2);
    expect(engine.marioPower).toBe('super');

    const stompable = engine.enemies.filter(
      e => e.alive && (e.type === 'goomba' || e.type === 'koopa' || e.type === 'red_koopa')
    );
    expect(stompable.length).toBeGreaterThanOrEqual(2);

    // Damage while Super Mario downgrades to Small Mario with invulnerability
    const firstEnemy = stompable[0];
    engine.marioX = firstEnemy.x;
    engine.marioY = firstEnemy.y;
    engine.marioVy = 0;
    engine.invulnTimer = 0;
    engine.step(1);
    expect(engine.marioPower).toBe('small');
    expect(engine.isDead).toBe(false);
    expect(engine.invulnTimer).toBeGreaterThan(0);

    // Stomp another enemy from above
    const secondEnemy = stompable[1];
    engine.marioX = secondEnemy.x;
    engine.marioY = secondEnemy.y - 16;
    engine.marioVy = 3;
    engine.invulnTimer = 0;
    engine.step(2);
    expect(
      secondEnemy.state === 'squashed' || secondEnemy.state === 'shell_idle'
    ).toBe(true);

    // Jump onto dynamic flagpole to clear W-1
    engine.setControls({ jump: false, right: false, left: false });
    engine.marioX = engine.level.flagX - 4;
    engine.marioY = 9 * TILE_SIZE;
    engine.marioVx = 1.5;
    engine.marioVy = 0;
    for (let i = 0; i < 200 && !engine.isStageClear; i++) {
      engine.step(1);
    }

    expect(engine.isStageClear).toBe(true);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy.mock.calls[0][0]).toMatchObject({
      stageId: 'wiki-1-overworld',
      seed: 104729,
      seedCode: formatSeedCode(104729),
    });
  });

  it('handles seeded W-2 Caverna pit death, random-seed reset, and flagpole completion', () => {
    const clearSpy = vi.fn();
    const engine = new MarioRecaptchaEngine('wiki-2-caverna', clearSpy, 224737);

    // Fall into void triggers death
    engine.marioY = NES_HEIGHT + 8;
    engine.step(1);
    expect(engine.isDead).toBe(true);

    // Reset without explicit seed rolls a new random seed
    engine.reset('wiki-2-caverna');
    expect(engine.isDead).toBe(false);
    expect(engine.marioState).toBe('idle');
    expect(engine.seed).toBeGreaterThan(0);

    // Clear W-2 via dynamic flagpole
    engine.marioX = engine.level.flagX - 4;
    engine.marioY = 9 * TILE_SIZE;
    engine.marioVx = 1.5;
    for (let i = 0; i < 200 && !engine.isStageClear; i++) {
      engine.step(1);
    }
    expect(engine.isStageClear).toBe(true);
    expect(clearSpy).toHaveBeenCalledWith(
      expect.objectContaining({ stageId: 'wiki-2-caverna', seed: engine.seed })
    );
  });

  it('handles seeded W-5 Castelo lava hazard and dynamic Axe bridge-collapse victory', () => {
    const clearSpy = vi.fn();
    const engine = new MarioRecaptchaEngine('wiki-5-castelo', clearSpy, 519283);

    const lavaTile = findFirstTile(engine.level, t => t.type === 'lava')!;
    expect(lavaTile).not.toBeNull();

    engine.marioX = lavaTile.tx * TILE_SIZE;
    engine.marioY = lavaTile.ty * TILE_SIZE - 4;
    engine.step(1);
    expect(engine.isDead).toBe(true);

    engine.reset('wiki-5-castelo', 519283);
    const axeTile = findFirstTile(engine.level, t => t.type === 'axe')!;
    expect(axeTile).not.toBeNull();

    // Reach dynamic Axe coordinates
    engine.marioX = axeTile.tx * TILE_SIZE - 2;
    engine.marioY = axeTile.ty * TILE_SIZE;
    for (let i = 0; i < 240 && !engine.isStageClear; i++) {
      engine.step(1);
    }

    expect(engine.level.tiles[axeTile.ty][axeTile.tx]).toBeNull();
    expect(engine.isStageClear).toBe(true);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy.mock.calls[0][0]).toMatchObject({
      stageId: 'wiki-5-castelo',
      seed: 519283,
    });
  });

  it('issues, validates, rejects tampered seed/score or expired proofs, and consumes one-time proofs', async () => {
    const proof = issueMarioRecaptchaProof({
      challengeId: 'chal-1',
      stageId: 'wiki-1-overworld',
      stageName: 'W-1 · Ilha WikiWorldWeb',
      seed: 104729,
      seedCode: formatSeedCode(104729),
      elapsedMs: 18400,
      score: 2600,
      coins: 5,
    });

    expect(isMarioRecaptchaProofValid(proof)).toBe(true);
    expect(getValidMarioRecaptchaProof()?.token).toBe(proof.token);

    expect(isMarioRecaptchaProofValid({ ...proof, score: 99999 })).toBe(false);
    expect(isMarioRecaptchaProofValid({ ...proof, seedCode: '#ZZZZZZ' })).toBe(false);
    expect(
      isMarioRecaptchaProofValid(proof, Date.parse(proof.expiresAt) + 1000)
    ).toBe(false);

    const consumed = consumeMarioRecaptchaProof();
    expect(consumed?.token).toBe(proof.token);
    expect(getValidMarioRecaptchaProof()).toBeNull();

    await expect(ensureMarioRecaptchaVerified()).resolves.toBe(false);
  });

  it('blocks loginWithGoogle when Mario reCAPTCHA gate cancels, and allows login after stage verification', async () => {
    const unregisterReject = registerMarioRecaptchaGate(async () => false);
    await expect(loginWithGoogle()).rejects.toMatchObject({
      code: 'auth/recaptcha-cancelled',
    });
    expect(signInWithPopupMock).not.toHaveBeenCalled();
    unregisterReject();

    const unregisterApprove = registerMarioRecaptchaGate(async () => {
      issueMarioRecaptchaProof({
        challengeId: 'chal-login',
        stageId: 'wiki-5-castelo',
        stageName: 'W-5 · Castelo de Bowser',
        seed: 519283,
        seedCode: formatSeedCode(519283),
        elapsedMs: 24000,
        score: 4500,
        coins: 4,
      });
      return true;
    });

    const unregisterTotpApprove = registerGoogleAuthenticatorGate(async user => {
      issueGoogleAuthenticatorSessionProof({ uid: user.uid, method: 'totp' });
      return true;
    });

    const user = await loginWithGoogle();
    expect(signInWithPopupMock).toHaveBeenCalledTimes(1);
    expect(user.email).toBe('mario.tester@example.com');
    expect(getValidMarioRecaptchaProof()).toBeNull();

    unregisterApprove();
    unregisterTotpApprove();

    issueMarioRecaptchaProof({
      challengeId: 'chal-logout',
      stageId: 'wiki-2-caverna',
      stageName: 'W-2 · Caverna Subterrânea',
      seed: 224737,
      seedCode: formatSeedCode(224737),
      elapsedMs: 12000,
      score: 1200,
      coins: 2,
    });
    await logoutGoogle();
    expect(getValidMarioRecaptchaProof()).toBeNull();
  });

  it('renders MarioRecaptchaModal with random seed badge, Nova Seed button, 3 stages, NES 256x240 canvas, and mounts in App.tsx', () => {
    const html = renderToStaticMarkup(
      <MarioRecaptchaModal initialOpen initialSeed={777333} />
    );
    expect(html).toContain('Verificação Super Mario TypeScript');
    expect(html).toContain('W-1 Overworld');
    expect(html).toContain('W-2 Caverna');
    expect(html).toContain('W-5 Castelo');
    expect(html).toContain(`SEED ${formatSeedCode(777333)}`);
    expect(html).toContain('Nova Seed');
    expect(html).toContain(`width="${NES_WIDTH}"`);
    expect(html).toContain(`height="${NES_HEIGHT}"`);
    expect(html).toContain('Iniciar Fase');
    expect(html).toContain('Mover para a esquerda');
    expect(html).toContain('Mover para a direita');
    expect(html).toContain('Correr');
    expect(html).toContain('Pular');
    expect(html).not.toContain('border-l-4');
    expect(html).not.toContain('animate-pulse');

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSource).toContain('<MarioRecaptchaModal');
  });
});
