/**
 * Synthesized NES Web Audio SFX engine for the Super Mario TypeScript Beta reCAPTCHA.
 * Gracefully no-ops in headless/test environments without AudioContext.
 */
class MarioRecaptchaSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'square',
    gainPeak = 0.08,
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio errors when autoplay is blocked
    }
  }

  public playJump(isSuper = false): void {
    this.playTone(isSuper ? 220 : 280, isSuper ? 560 : 660, 0.14, 'square', 0.07);
  }

  public playCoin(): void {
    this.playTone(987.77, 987.77, 0.07, 'square', 0.08, 0);
    this.playTone(1318.51, 1318.51, 0.18, 'square', 0.08, 0.065);
  }

  public playBump(): void {
    this.playTone(150, 95, 0.08, 'triangle', 0.09);
  }

  public playStomp(): void {
    this.playTone(360, 120, 0.11, 'square', 0.08);
  }

  public playKick(): void {
    this.playTone(260, 520, 0.09, 'triangle', 0.08);
  }

  public playPowerUp(): void {
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.07, 'square', 0.07, idx * 0.055);
    });
  }

  public playHurt(): void {
    this.playTone(340, 130, 0.22, 'sawtooth', 0.08);
  }

  public playDie(): void {
    const notes = [493.88, 466.16, 440, 392, 329.63, 261.63];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 0.96, 0.09, 'square', 0.075, idx * 0.08);
    });
  }

  public playStageClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const durations = [0.09, 0.09, 0.09, 0.16, 0.09, 0.34];
    let offset = 0;
    notes.forEach((n, idx) => {
      this.playTone(n, n, durations[idx], 'square', 0.08, offset);
      offset += durations[idx] * 0.95;
    });
  }
}

export const marioRecaptchaSound = new MarioRecaptchaSoundEngine();
