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

import { MARIO_RECAPTCHA_STAGES, createMarioRecaptchaLevel } from '../src/game/marioRecaptchaLevels';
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
import { loginWithGoogle, logoutGoogle } from '../src/firebase';
import { MarioRecaptchaModal } from '../src/components/MarioRecaptchaModal';

describe('Super Mario TypeScript Beta pre-login reCAPTCHA', () => {
  beforeEach(() => {
    clearMarioRecaptchaProof();
    signInWithPopupMock.mockClear();
  });

  it('defines the 3 curated WikiWorldWeb / Castelo stages with faithful themes and entities', () => {
    expect(MARIO_RECAPTCHA_STAGES.map(s => s.id)).toEqual([
      'wiki-1-overworld',
      'wiki-2-caverna',
      'wiki-5-castelo',
    ]);

    const w1 = createMarioRecaptchaLevel('wiki-1-overworld');
    expect(w1.theme).toBe('overworld');
    expect(w1.bgColor).toBe('#5c94fc');
    expect(w1.enemies.some(e => e.type === 'goomba')).toBe(true);
    expect(w1.enemies.some(e => e.type === 'koopa')).toBe(true);

    const w2 = createMarioRecaptchaLevel('wiki-2-caverna');
    expect(w2.theme).toBe('underground');
    expect(w2.bgColor).toBe('#000000');
    expect(w2.enemies.some(e => e.type === 'red_koopa')).toBe(true);

    const w5 = createMarioRecaptchaLevel('wiki-5-castelo');
    expect(w5.theme).toBe('castle');
    expect(w5.enemies.some(e => e.type === 'bowser')).toBe(true);
    expect(w5.enemies.some(e => e.type === 'lava_bubble')).toBe(true);
    expect(w5.tiles[10][61]?.type).toBe('axe');
  });

  it('simulates W-1 Overworld: coin/? block, Super Mushroom growth, Goomba stomp, damage downgrade, and Flagpole clear', () => {
    const clearSpy = vi.fn();
    const engine = new MarioRecaptchaEngine('wiki-1-overworld', clearSpy);

    // Bump coin ? block at tx=10, ty=9
    engine.marioX = 10 * TILE_SIZE + 1;
    engine.marioY = 10 * TILE_SIZE + 2;
    engine.marioVy = -5;
    engine.setControls({ jump: true });
    engine.step(2);
    expect(engine.coins).toBeGreaterThanOrEqual(1);
    expect(engine.score).toBeGreaterThanOrEqual(200);

    // Bump mushroom ? block at tx=14, ty=9 and collect emerged mushroom
    engine.marioX = 14 * TILE_SIZE + 1;
    engine.marioY = 10 * TILE_SIZE + 2;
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

    // Damage while Super Mario downgrades cleanly to Small Mario with invulnerability
    const goomba = engine.enemies.find(e => e.type === 'goomba' && e.alive)!;
    engine.marioX = goomba.x;
    engine.marioY = goomba.y;
    engine.marioVy = 0;
    engine.invulnTimer = 0;
    engine.step(1);
    expect(engine.marioPower).toBe('small');
    expect(engine.isDead).toBe(false);
    expect(engine.invulnTimer).toBeGreaterThan(0);

    // Stomp another Goomba from above
    const secondGoomba = engine.enemies.find(e => e.type === 'goomba' && e.alive && e.id !== goomba.id)!;
    engine.marioX = secondGoomba.x;
    engine.marioY = secondGoomba.y - 16;
    engine.marioVy = 3;
    engine.invulnTimer = 0;
    engine.step(2);
    expect(secondGoomba.state).toBe('squashed');

    // Jump onto flagpole at flagX to clear W-1 Overworld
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
    expect(clearSpy.mock.calls[0][0].stageId).toBe('wiki-1-overworld');
  });

  it('handles W-2 Caverna pit death/reset and flagpole completion', () => {
    const clearSpy = vi.fn();
    const engine = new MarioRecaptchaEngine('wiki-2-caverna', clearSpy);

    // Fall into pit at x=22*TILE_SIZE
    engine.marioX = 22 * TILE_SIZE;
    engine.marioY = NES_HEIGHT + 8;
    engine.step(1);
    expect(engine.isDead).toBe(true);

    // Reset restores active playable state
    engine.reset('wiki-2-caverna');
    expect(engine.isDead).toBe(false);
    expect(engine.marioState).toBe('idle');

    // Clear W-2 via flagpole
    engine.marioX = engine.level.flagX - 4;
    engine.marioY = 9 * TILE_SIZE;
    engine.marioVx = 1.5;
    for (let i = 0; i < 200 && !engine.isStageClear; i++) {
      engine.step(1);
    }
    expect(engine.isStageClear).toBe(true);
    expect(clearSpy).toHaveBeenCalledWith(
      expect.objectContaining({ stageId: 'wiki-2-caverna' })
    );
  });

  it('handles W-5 Castelo lava hazard and Axe bridge-collapse victory', () => {
    const clearSpy = vi.fn();
    const engine = new MarioRecaptchaEngine('wiki-5-castelo', clearSpy);

    // Touching lava at x=17*TILE_SIZE kills Mario
    engine.marioX = 17 * TILE_SIZE;
    engine.marioY = 14 * TILE_SIZE - 4;
    engine.step(1);
    expect(engine.isDead).toBe(true);

    engine.reset('wiki-5-castelo');
    expect(engine.level.tiles[10][61]?.type).toBe('axe');

    // Reach Axe at (61, 10)
    engine.marioX = 61 * TILE_SIZE - 2;
    engine.marioY = 10 * TILE_SIZE;
    for (let i = 0; i < 240 && !engine.isStageClear; i++) {
      engine.step(1);
    }

    expect(engine.level.tiles[10][61]).toBeNull();
    expect(engine.isStageClear).toBe(true);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy.mock.calls[0][0].stageId).toBe('wiki-5-castelo');
  });

  it('issues, validates, rejects tampered/expired proofs, and consumes one-time reCAPTCHA proofs', async () => {
    const proof = issueMarioRecaptchaProof({
      challengeId: 'chal-1',
      stageId: 'wiki-1-overworld',
      stageName: 'W-1 · Ilha WikiWorldWeb',
      elapsedMs: 18400,
      score: 2600,
      coins: 5,
    });

    expect(isMarioRecaptchaProofValid(proof)).toBe(true);
    expect(getValidMarioRecaptchaProof()?.token).toBe(proof.token);

    // Tampered score fails verification
    expect(isMarioRecaptchaProofValid({ ...proof, score: 99999 })).toBe(false);
    // Expired proof fails verification
    expect(
      isMarioRecaptchaProofValid(proof, Date.parse(proof.expiresAt) + 1000)
    ).toBe(false);

    // Consuming invalidates subsequent reads
    const consumed = consumeMarioRecaptchaProof();
    expect(consumed?.token).toBe(proof.token);
    expect(getValidMarioRecaptchaProof()).toBeNull();

    // Unregistered gate returns false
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
        elapsedMs: 24000,
        score: 4500,
        coins: 4,
      });
      return true;
    });

    const user = await loginWithGoogle();
    expect(signInWithPopupMock).toHaveBeenCalledTimes(1);
    expect(user.email).toBe('mario.tester@example.com');
    // Proof consumed after successful login
    expect(getValidMarioRecaptchaProof()).toBeNull();

    unregisterApprove();

    // Logout clears any proof safely
    issueMarioRecaptchaProof({
      challengeId: 'chal-logout',
      stageId: 'wiki-2-caverna',
      stageName: 'W-2 · Caverna Subterrânea',
      elapsedMs: 12000,
      score: 1200,
      coins: 2,
    });
    await logoutGoogle();
    expect(getValidMarioRecaptchaProof()).toBeNull();
  });

  it('renders MarioRecaptchaModal cleanly with 3 stages, NES 256x240 canvas, touch controls, and mounts in App.tsx', () => {
    const html = renderToStaticMarkup(<MarioRecaptchaModal initialOpen />);
    expect(html).toContain('Verificação Super Mario TypeScript');
    expect(html).toContain('W-1 Overworld');
    expect(html).toContain('W-2 Caverna');
    expect(html).toContain('W-5 Castelo');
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
