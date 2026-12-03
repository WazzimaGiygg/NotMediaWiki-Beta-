import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Dices,
  Play,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Zap,
} from 'lucide-react';
import {
  MARIO_RECAPTCHA_STAGES,
  MarioRecaptchaStageId,
  createRandomSeed,
  formatSeedCode,
} from '../game/marioRecaptchaLevels';
import {
  GamepadInput,
  MarioRecaptchaEngine,
  NES_HEIGHT,
  NES_WIDTH,
  renderMarioRecaptchaFrame,
} from '../game/marioRecaptchaEngine';
import { marioRecaptchaSound } from '../game/marioRecaptchaAudio';
import {
  MarioRecaptchaProof,
  clearMarioRecaptchaProof,
  issueMarioRecaptchaProof,
  registerMarioRecaptchaGate,
} from '../services/marioRecaptcha';

type ChallengePhase = 'READY' | 'PLAYING' | 'DEAD' | 'VERIFIED';

export interface MarioRecaptchaModalProps {
  initialOpen?: boolean;
  initialStageId?: MarioRecaptchaStageId;
  initialSeed?: number;
}

const DEFAULT_INPUT: GamepadInput = {
  left: false,
  right: false,
  up: false,
  down: false,
  jump: false,
  run: false,
};

function createChallengeId(): string {
  return `mrec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const MarioRecaptchaModal: React.FC<MarioRecaptchaModalProps> = ({
  initialOpen = false,
  initialStageId = 'wiki-1-overworld',
  initialSeed,
}) => {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [stageId, setStageId] = useState<MarioRecaptchaStageId>(initialStageId);
  const [currentSeed, setCurrentSeed] = useState<number>(() => initialSeed ?? createRandomSeed());
  const [phase, setPhase] = useState<ChallengePhase>('READY');
  const [isMuted, setIsMuted] = useState<boolean>(() => marioRecaptchaSound.isMuted());
  const [proof, setProof] = useState<MarioRecaptchaProof | null>(null);
  const [challengeId, setChallengeId] = useState<string>(() => createChallengeId());
  const [hud, setHud] = useState({
    score: 0,
    coins: 0,
    timeLeft: 180,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MarioRecaptchaEngine | null>(null);
  const inputRef = useRef<GamepadInput>({ ...DEFAULT_INPUT });
  const phaseRef = useRef<ChallengePhase>(phase);
  const challengeIdRef = useRef<string>(challengeId);
  const pendingResolverRef = useRef<((verified: boolean) => void) | null>(null);

  phaseRef.current = phase;
  challengeIdRef.current = challengeId;

  const currentStage = useMemo(
    () =>
      MARIO_RECAPTCHA_STAGES.find(s => s.id === stageId) || MARIO_RECAPTCHA_STAGES[0],
    [stageId]
  );

  const drawCurrentFrame = useCallback((tick = 0) => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderMarioRecaptchaFrame(ctx, engine, tick);
  }, []);

  const handleStageCleared = useCallback(
    (stats: {
      stageId: MarioRecaptchaStageId;
      seed: number;
      seedCode: string;
      score: number;
      coins: number;
      elapsedMs: number;
    }) => {
      const stageMeta =
        MARIO_RECAPTCHA_STAGES.find(s => s.id === stats.stageId) ||
        MARIO_RECAPTCHA_STAGES[0];
      const issued = issueMarioRecaptchaProof({
        challengeId: challengeIdRef.current,
        stageId: stats.stageId,
        stageName: stageMeta.title,
        seed: stats.seed,
        seedCode: stats.seedCode,
        elapsedMs: stats.elapsedMs,
        score: stats.score,
        coins: stats.coins,
      });
      setProof(issued);
      setHud(prev => ({
        ...prev,
        score: stats.score,
        coins: stats.coins,
      }));
      inputRef.current = { ...DEFAULT_INPUT };
      setPhase('VERIFIED');
    },
    []
  );

  const initEngine = useCallback(
    (nextStageId: MarioRecaptchaStageId, autoStart: boolean, explicitSeed?: number) => {
      const newCid = createChallengeId();
      const targetSeed = explicitSeed ?? createRandomSeed();
      setChallengeId(newCid);
      challengeIdRef.current = newCid;
      inputRef.current = { ...DEFAULT_INPUT };

      if (!engineRef.current) {
        engineRef.current = new MarioRecaptchaEngine(nextStageId, handleStageCleared, targetSeed);
      } else {
        engineRef.current.setOnStageClear(handleStageCleared);
        engineRef.current.reset(nextStageId, targetSeed);
      }

      const eng = engineRef.current;
      setCurrentSeed(eng.seed);
      setProof(null);
      setHud({
        score: eng.score,
        coins: eng.coins,
        timeLeft: eng.timeLeft,
      });
      setPhase(autoStart ? 'PLAYING' : 'READY');
      requestAnimationFrame(() => drawCurrentFrame(0));
    },
    [drawCurrentFrame, handleStageCleared]
  );

  const settlePendingGate = useCallback((result: boolean) => {
    const resolver = pendingResolverRef.current;
    pendingResolverRef.current = null;
    inputRef.current = { ...DEFAULT_INPUT };
    setIsOpen(false);
    if (resolver) {
      resolver(result);
    }
  }, []);

  const handleCancel = useCallback(() => {
    clearMarioRecaptchaProof();
    setProof(null);
    settlePendingGate(false);
  }, [settlePendingGate]);

  const handleContinueLogin = useCallback(() => {
    if (!proof) return;
    settlePendingGate(true);
  }, [proof, settlePendingGate]);

  // Register global pre-login reCAPTCHA gate
  useEffect(() => {
    const unregister = registerMarioRecaptchaGate(() => {
      return new Promise<boolean>(resolve => {
        if (pendingResolverRef.current) {
          pendingResolverRef.current(false);
        }
        pendingResolverRef.current = resolve;
        clearMarioRecaptchaProof();
        setIsOpen(true);
        initEngine(stageId, false);
      });
    });

    return () => {
      unregister();
      if (pendingResolverRef.current) {
        const resolver = pendingResolverRef.current;
        pendingResolverRef.current = null;
        resolver(false);
      }
    };
  }, [initEngine, stageId]);

  // Ensure initial frame draws whenever modal opens cleanly
  useEffect(() => {
    if (!isOpen) return;
    if (!engineRef.current) {
      initEngine(stageId, false, currentSeed);
    } else {
      drawCurrentFrame(0);
    }
  }, [currentSeed, drawCurrentFrame, initEngine, isOpen, stageId]);

  // Fixed 60fps simulation + canvas render loop while modal is open
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;
    let tick = 0;
    const STEP_MS = 1000 / 60;

    const frame = (now: number) => {
      const delta = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;

      const engine = engineRef.current;
      if (engine) {
        if (phaseRef.current === 'PLAYING') {
          accumulator += delta;
          engine.setControls(inputRef.current);
          while (accumulator >= STEP_MS) {
            engine.step(1);
            tick++;
            accumulator -= STEP_MS;
          }

          if (engine.isDead && engine.deathTimer > 38 && phaseRef.current === 'PLAYING') {
            setPhase('DEAD');
          }

          setHud(prev =>
            prev.score === engine.score &&
            prev.coins === engine.coins &&
            prev.timeLeft === engine.timeLeft
              ? prev
              : {
                  score: engine.score,
                  coins: engine.coins,
                  timeLeft: engine.timeLeft,
                }
          );
        } else {
          tick++;
        }

        drawCurrentFrame(tick);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [drawCurrentFrame, isOpen]);

  // Keyboard listener when modal is open
  useEffect(() => {
    if (!isOpen) return;

    const updateKey = (e: KeyboardEvent, pressed: boolean) => {
      const code = e.code;

      if (code === 'Escape' && pressed) {
        e.preventDefault();
        handleCancel();
        return;
      }

      if (code === 'KeyR' && pressed) {
        e.preventDefault();
        initEngine(stageId, true);
        return;
      }

      if (
        (code === 'Enter' || code === 'Space') &&
        pressed &&
        (phaseRef.current === 'READY' || phaseRef.current === 'DEAD')
      ) {
        e.preventDefault();
        if (phaseRef.current === 'READY') {
          setPhase('PLAYING');
        } else {
          initEngine(stageId, true);
        }
        return;
      }

      if (code === 'ArrowLeft' || code === 'KeyA') {
        e.preventDefault();
        inputRef.current.left = pressed;
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault();
        inputRef.current.right = pressed;
      } else if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'KeyW' ||
        code === 'KeyZ'
      ) {
        e.preventDefault();
        inputRef.current.jump = pressed;
        inputRef.current.up = pressed;
      } else if (
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'KeyX'
      ) {
        inputRef.current.run = pressed;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => updateKey(e, true);
    const onKeyUp = (e: KeyboardEvent) => updateKey(e, false);
    const onBlur = () => {
      inputRef.current = { ...DEFAULT_INPUT };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleCancel, initEngine, isOpen, stageId]);

  const handleSelectStage = (nextId: MarioRecaptchaStageId) => {
    setStageId(nextId);
    initEngine(nextId, false);
  };

  const handleToggleMute = () => {
    const nextMuted = marioRecaptchaSound.toggleMute();
    setIsMuted(nextMuted);
  };

  const bindTouchControl = (key: keyof GamepadInput) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (phaseRef.current === 'READY') {
        setPhase('PLAYING');
      }
      inputRef.current[key] = true;
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      inputRef.current[key] = false;
    },
    onPointerLeave: () => {
      inputRef.current[key] = false;
    },
    onPointerCancel: () => {
      inputRef.current[key] = false;
    },
  });

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mario-recaptcha-title"
      data-testid="mario-recaptcha-modal"
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-[680px] max-h-[95dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl shadow-2xl text-slate-900 dark:text-slate-100 my-auto">
        {/* Top verification bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/95">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="mario-recaptcha-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-tight truncate"
              >
                Verificação Super Mario TypeScript
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                Super Mario TypeScript Beta · Fases procedurais com seed aleatória
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Ativar áudio do jogo' : 'Silenciar áudio do jogo'}
              title={isMuted ? 'Ativar áudio' : 'Silenciar áudio'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Cancelar verificação e fechar"
              title="Cancelar"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stage selector */}
        <div
          role="tablist"
          aria-label="Seleção de fase do Super Mario TypeScript"
          className="px-4 py-2.5 bg-slate-100/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {MARIO_RECAPTCHA_STAGES.map(stage => {
              const selected = stage.id === stageId;
              return (
                <button
                  key={stage.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSelectStage(stage.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {stage.code === 'W-1'
                    ? 'W-1 Overworld'
                    : stage.code === 'W-2'
                    ? 'W-2 Caverna'
                    : 'W-5 Castelo'}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
            <span>{currentStage.biomeLabel}</span>
            <span>·</span>
            <span data-testid="mario-stage-seed" className="text-slate-900 dark:text-slate-200 font-semibold">
              SEED {formatSeedCode(currentSeed)}
            </span>
          </div>
        </div>

        {/* Arcade cabinet screen + HUD */}
        <div className="p-3 sm:p-4 bg-slate-950 text-white">
          {/* NES HUD */}
          <div className="grid grid-cols-4 gap-2 px-3 py-2 mb-2.5 rounded-lg bg-slate-900 border border-slate-800 font-mono text-[11px] sm:text-xs tabular-nums">
            <div>
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">PONTOS</div>
              <div className="font-bold text-white" data-testid="mario-hud-score">
                {String(hud.score).padStart(6, '0')}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">MOEDAS</div>
              <div className="font-bold text-amber-300" data-testid="mario-hud-coins">
                ×{String(hud.coins).padStart(2, '0')}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">FASE</div>
              <div className="font-bold text-emerald-300">{currentStage.code}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">TEMPO</div>
              <div
                className={`font-bold ${
                  hud.timeLeft <= 30 ? 'text-rose-400' : 'text-white'
                }`}
                data-testid="mario-hud-time"
              >
                {String(hud.timeLeft).padStart(3, '0')}
              </div>
            </div>
          </div>

          {/* 256x240 Pixel Canvas Viewport */}
          <div className="relative rounded-xl overflow-hidden border-2 border-slate-800 bg-black shadow-inner">
            <canvas
              ref={canvasRef}
              width={NES_WIDTH}
              height={NES_HEIGHT}
              data-testid="mario-recaptcha-canvas"
              style={{ imageRendering: 'pixelated' }}
              className="w-full aspect-[16/15] max-h-[36dvh] sm:max-h-[380px] block bg-black select-none"
            />

            {/* Ready overlay */}
            {phase === 'READY' && (
              <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center p-5 text-center">
                <div className="text-xs font-mono uppercase tracking-widest text-amber-300 mb-1">
                  {currentStage.biomeLabel}
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white mb-1.5">
                  {currentStage.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-200 max-w-sm mb-4">
                  {currentStage.goalLabel} · Mapa {formatSeedCode(currentSeed)}.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPhase('PLAYING')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold shadow-lg transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Iniciar Fase</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => initEngine(stageId, false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Dices className="w-4 h-4" />
                    <span>Nova Seed</span>
                  </button>
                </div>
                <p className="mt-3 text-[11px] text-slate-300 font-mono">
                  Setas / WASD para mover · Espaço para pular · Shift para correr
                </p>
              </div>
            )}

            {/* Death / retry overlay */}
            {phase === 'DEAD' && (
              <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center p-5 text-center">
                <h3 className="text-lg sm:text-xl font-bold text-rose-300 mb-1.5">
                  Quase lá! Mario perdeu uma vida
                </h3>
                <p className="text-xs sm:text-sm text-slate-200 max-w-sm mb-4">
                  Conclua a fase escolhida para provar que você é humano e liberar o login com o Google.
                </p>
                <button
                  type="button"
                  onClick={() => initEngine(stageId, true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-lg transition-colors cursor-pointer min-h-[44px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Tentar Novamente</span>
                </button>
              </div>
            )}

            {/* Verified overlay */}
            {phase === 'VERIFIED' && proof && (
              <div
                data-testid="mario-recaptcha-verified"
                className="absolute inset-0 bg-slate-950/88 flex flex-col items-center justify-center p-5 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 flex items-center justify-center mb-3">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-emerald-300 mb-1">
                  Verificação Humana Aprovada
                </h3>
                <p className="text-xs sm:text-sm text-slate-200 max-w-md mb-2">
                  {proof.stageName} concluída com sucesso. Token reCAPTCHA emitido.
                </p>
                <div className="text-[11px] font-mono text-slate-300 tabular-nums mb-4">
                  {(proof.elapsedMs / 1000).toFixed(1)}s · {proof.score} pontos · {proof.coins} moedas · Seed {proof.seedCode || formatSeedCode(currentSeed)}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleContinueLogin}
                    data-testid="mario-recaptcha-continue-login"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow-lg transition-colors cursor-pointer min-h-[44px]"
                  >
                    <span>Continuar Login com o Google</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => initEngine(stageId, true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer min-h-[44px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Jogar Novamente</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Touch / pointer arcade controls */}
          <div className="mt-3 flex items-center justify-between gap-2 select-none">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Mover para a esquerda"
                className="min-h-[44px] min-w-[52px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 border border-slate-700 text-white flex items-center justify-center touch-none cursor-pointer"
                {...bindTouchControl('left')}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Mover para a direita"
                className="min-h-[44px] min-w-[52px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 border border-slate-700 text-white flex items-center justify-center touch-none cursor-pointer"
                {...bindTouchControl('right')}
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            <div className="hidden sm:block text-[11px] font-mono text-slate-400 text-center">
              Setas/WASD · Espaço pular · Shift correr · R reiniciar
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Correr"
                className="min-h-[44px] min-w-[68px] px-3 rounded-xl bg-amber-600/90 hover:bg-amber-500 active:bg-amber-400 text-white text-xs font-bold flex items-center justify-center gap-1 touch-none cursor-pointer"
                {...bindTouchControl('run')}
              >
                <Zap className="w-4 h-4" />
                <span>Correr</span>
              </button>
              <button
                type="button"
                aria-label="Pular"
                className="min-h-[44px] min-w-[74px] px-3.5 rounded-xl bg-red-600 hover:bg-red-500 active:bg-red-400 text-white text-xs font-bold flex items-center justify-center gap-1 touch-none cursor-pointer"
                {...bindTouchControl('jump')}
              >
                <ArrowUp className="w-4 h-4" />
                <span>Pular</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="px-3 sm:px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => initEngine(stageId, true, currentSeed)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reiniciar</span>
            </button>
            <button
              type="button"
              onClick={() => initEngine(stageId, phase === 'PLAYING')}
              data-testid="mario-new-seed-button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium transition-colors cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>Nova Seed</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {phase === 'VERIFIED' && proof && (
              <button
                type="button"
                onClick={handleContinueLogin}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Continuar Login</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCancel}
              className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 font-medium transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
