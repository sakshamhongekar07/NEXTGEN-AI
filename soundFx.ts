class VelocitySoundFx {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private vary(freq: number): number {
    return freq * (0.92 + Math.random() * 0.16);
  }

  private tone(
    freq: number,
    endFreq: number,
    durSec: number,
    type: OscillatorType,
    gainVal: number
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(this.vary(freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, this.vary(endFreq)), now + durSec);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec);
  }

  playStart() {
    this.tone(320, 680, 0.2, 'sine', 0.11);
  }

  playShift() {
    this.tone(290, 420, 0.07, 'triangle', 0.06);
  }

  playJump() {
    this.tone(240, 580, 0.14, 'sine', 0.095);
  }

  playOrb(combo = 1) {
    const boost = Math.min(8, Math.max(1, combo));
    const base = 480 + boost * 42;
    this.tone(base, base * 1.65, 0.13, 'sine', 0.11);
  }

  playCrash() {
    this.tone(175, 48, 0.28, 'sawtooth', 0.15);
  }

  playGameOver() {
    this.tone(220, 55, 0.42, 'sawtooth', 0.16);
  }
}

export const velocitySfx = new VelocitySoundFx();
export const arenaSfx = velocitySfx;
