export type RingtoneKind = 'incoming' | 'outgoing';
export type CallCueKind = 'connected' | 'ended';

export interface RingtoneNoteSpec {
  frequencies: number[];
  startOffsetSec: number;
  durationSec: number;
  gain: number;
  waveform: OscillatorType;
}

export interface RingtonePatternSpec {
  kind: RingtoneKind;
  cycleMs: number;
  notes: RingtoneNoteSpec[];
}

const RINGTONE_MUTE_STORAGE_KEY = 'wazzima_call_ringtone_muted';

type AudioContextConstructor = new () => AudioContext;

interface ActiveRingtoneState {
  kind: RingtoneKind;
  timerId: ReturnType<typeof setInterval>;
  oscillators: Set<OscillatorNode>;
}

let sharedAudioContext: AudioContext | null = null;
let activeRingtone: ActiveRingtoneState | null = null;
let runtimeMutedFallback = false;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new Ctor();
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

export function buildRingtonePattern(kind: RingtoneKind): RingtonePatternSpec {
  if (kind === 'incoming') {
    // Toque melódico suave em dois pulsos para chamada de vídeo recebida
    return {
      kind: 'incoming',
      cycleMs: 2200,
      notes: [
        {
          frequencies: [523.25, 659.25], // C5 + E5
          startOffsetSec: 0,
          durationSec: 0.24,
          gain: 0.11,
          waveform: 'sine',
        },
        {
          frequencies: [659.25, 783.99], // E5 + G5
          startOffsetSec: 0.26,
          durationSec: 0.34,
          gain: 0.12,
          waveform: 'sine',
        },
        {
          frequencies: [523.25, 659.25], // C5 + E5
          startOffsetSec: 0.78,
          durationSec: 0.24,
          gain: 0.11,
          waveform: 'sine',
        },
        {
          frequencies: [783.99, 987.77], // G5 + B5
          startOffsetSec: 1.04,
          durationSec: 0.38,
          gain: 0.12,
          waveform: 'sine',
        },
      ],
    };
  }

  // Som discreto de chamando (ringback) para quem iniciou a ligação
  return {
    kind: 'outgoing',
    cycleMs: 3200,
    notes: [
      {
        frequencies: [440, 480],
        startOffsetSec: 0,
        durationSec: 1.0,
        gain: 0.05,
        waveform: 'sine',
      },
    ],
  };
}

export function isCallRingtoneMuted(): boolean {
  if (typeof window === 'undefined') return runtimeMutedFallback;
  try {
    return window.localStorage.getItem(RINGTONE_MUTE_STORAGE_KEY) === '1';
  } catch {
    return runtimeMutedFallback;
  }
}

export function setCallRingtoneMuted(muted: boolean): void {
  runtimeMutedFallback = muted;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RINGTONE_MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignora restrições de armazenamento local
    }
  }
  if (muted) {
    stopCallRingtone();
  }
}

export function unlockCallAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

function scheduleNote(
  ctx: AudioContext,
  note: RingtoneNoteSpec,
  baseTime: number,
  tracker?: Set<OscillatorNode>
): void {
  const startAt = baseTime + note.startOffsetSec;
  const endAt = startAt + note.durationSec;
  const attackEnd = startAt + Math.min(0.03, note.durationSec * 0.25);
  const releaseStart = Math.max(attackEnd, endAt - Math.min(0.08, note.durationSec * 0.35));

  const perOscGain = note.gain / Math.max(1, note.frequencies.length);

  for (const freq of note.frequencies) {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = note.waveform;
    osc.frequency.setValueAtTime(freq, startAt);

    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.exponentialRampToValueAtTime(perOscGain, attackEnd);
    gainNode.gain.setValueAtTime(perOscGain, releaseStart);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, endAt);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    tracker?.add(osc);
    osc.onended = () => {
      tracker?.delete(osc);
      try {
        osc.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignora desconexão redundante
      }
    };

    try {
      osc.start(startAt);
      osc.stop(endAt + 0.02);
    } catch {
      tracker?.delete(osc);
    }
  }
}

function playPatternCycle(pattern: RingtonePatternSpec, tracker: Set<OscillatorNode>): void {
  if (isCallRingtoneMuted()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const baseTime = ctx.currentTime + 0.02;
  for (const note of pattern.notes) {
    scheduleNote(ctx, note, baseTime, tracker);
  }
}

export function stopCallRingtone(): void {
  if (!activeRingtone) return;
  clearInterval(activeRingtone.timerId);
  activeRingtone.oscillators.forEach(osc => {
    try {
      osc.stop();
    } catch {
      // Oscilador já finalizado
    }
    try {
      osc.disconnect();
    } catch {
      // Ignora desconexão redundante
    }
  });
  activeRingtone.oscillators.clear();
  activeRingtone = null;
}

export function startCallRingtone(kind: RingtoneKind): boolean {
  if (isCallRingtoneMuted()) {
    stopCallRingtone();
    return false;
  }
  if (activeRingtone?.kind === kind) {
    return true;
  }
  stopCallRingtone();

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  const pattern = buildRingtonePattern(kind);
  const oscillators = new Set<OscillatorNode>();

  playPatternCycle(pattern, oscillators);
  const timerId = setInterval(() => {
    playPatternCycle(pattern, oscillators);
  }, pattern.cycleMs);

  activeRingtone = { kind, timerId, oscillators };
  return true;
}

export function playCallCue(cue: CallCueKind): void {
  if (isCallRingtoneMuted()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const baseTime = ctx.currentTime + 0.01;
  if (cue === 'connected') {
    scheduleNote(
      ctx,
      {
        frequencies: [523.25],
        startOffsetSec: 0,
        durationSec: 0.11,
        gain: 0.09,
        waveform: 'sine',
      },
      baseTime
    );
    scheduleNote(
      ctx,
      {
        frequencies: [783.99],
        startOffsetSec: 0.1,
        durationSec: 0.18,
        gain: 0.09,
        waveform: 'sine',
      },
      baseTime
    );
    return;
  }

  scheduleNote(
    ctx,
    {
      frequencies: [440],
      startOffsetSec: 0,
      durationSec: 0.12,
      gain: 0.08,
      waveform: 'sine',
    },
    baseTime
  );
  scheduleNote(
    ctx,
    {
      frequencies: [329.63],
      startOffsetSec: 0.11,
      durationSec: 0.18,
      gain: 0.08,
      waveform: 'sine',
    },
    baseTime
  );
}

export function getActiveRingtoneKind(): RingtoneKind | null {
  return activeRingtone?.kind || null;
}
