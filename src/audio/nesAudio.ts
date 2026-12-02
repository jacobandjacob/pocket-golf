/**
 * Zero-asset NES 2A03-style Web Audio API synthesizer.
 * Unlocks cleanly on the very first pointerdown/keydown gesture (iOS Safari safe).
 */
export class NesAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 0.4);
    const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // 15-bit LFSR-ish crunchy 8-bit noise
    let reg = 0x7fff;
    for (let i = 0; i < length; i++) {
      if (i % 3 === 0) {
        const bit = (reg ^ (reg >> 1)) & 1;
        reg = (reg >> 1) | (bit << 14);
      }
      data[i] = (reg & 1) ? 0.6 : -0.6;
    }
    this.noiseBuffer = buf;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    gainPeak = 0.08,
    delay = 0,
    endFreq?: number,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private noise(duration: number, gainPeak = 0.09, filterFreq = 1200, delay = 0): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  playBlip(): void {
    this.tone(660, 0.04, 'square', 0.05);
  }

  playClubTick(): void {
    this.tone(523, 0.035, 'square', 0.055, 0, 784);
  }

  playMeterStart(): void {
    this.tone(440, 0.05, 'square', 0.06);
  }

  playMeterLock(): void {
    this.tone(880, 0.045, 'square', 0.065);
  }

  playOverSwingWarn(): void {
    this.tone(220, 0.07, 'square', 0.08, 0, 165);
    this.tone(185, 0.08, 'square', 0.08, 0.06, 130);
  }

  playPerfectImpact(): void {
    // Classic Hot Shots Golf ascending sparkle chime!
    this.tone(880, 0.055, 'square', 0.075, 0);
    this.tone(1174, 0.055, 'square', 0.075, 0.045);
    this.tone(1760, 0.11, 'square', 0.085, 0.09);
  }

  playFastMiss(): void {
    // Rabbit zippy high chirp
    this.tone(720, 0.07, 'square', 0.065, 0, 1080);
  }

  playSlowMiss(): void {
    // Turtle sluggish descending boop
    this.tone(330, 0.11, 'square', 0.07, 0, 180);
  }

  playShank(): void {
    // Skull chunky duff
    this.noise(0.14, 0.12, 550);
    this.tone(140, 0.14, 'square', 0.09, 0, 68);
  }

  playLipOut(): void {
    // Metallic cup rim clank!
    this.tone(1240, 0.04, 'square', 0.08, 0);
    this.tone(620, 0.09, 'triangle', 0.09, 0.04, 340);
  }

  playNiceOn(): void {
    this.tone(659, 0.07, 'square', 0.065, 0);
    this.tone(987, 0.11, 'square', 0.075, 0.07);
  }

  playSwingHit(isPutt: boolean, isBunker: boolean): void {
    if (isPutt) {
      this.tone(310, 0.05, 'triangle', 0.1, 0, 140);
      return;
    }
    if (isBunker) {
      this.noise(0.16, 0.11, 700);
      this.tone(180, 0.08, 'triangle', 0.08, 0, 75);
      return;
    }
    // Crisp NES driver/iron thwack!
    this.tone(420, 0.065, 'triangle', 0.14, 0, 95);
    this.noise(0.05, 0.08, 2200);
  }

  playBounce(isSand: boolean): void {
    if (isSand) {
      this.noise(0.08, 0.06, 650);
    } else {
      this.tone(240, 0.035, 'triangle', 0.07, 0, 110);
    }
  }

  playTreeHit(): void {
    this.tone(190, 0.07, 'square', 0.09, 0, 85);
  }

  playLeafRustle(): void {
    this.noise(0.11, 0.075, 1900);
  }

  playWaterSplash(): void {
    this.noise(0.28, 0.12, 950);
    this.tone(360, 0.18, 'square', 0.05, 0.04, 120);
  }

  playCupRattle(): void {
    this.tone(987, 0.04, 'square', 0.07, 0);
    this.tone(1318, 0.04, 'square', 0.07, 0.05);
    this.tone(1568, 0.08, 'square', 0.08, 0.1);
  }

  playHoleJingle(diffToPar: number): void {
    const notes =
      diffToPar <= -1
        ? [523, 659, 784, 1046] // Birdie/Eagle fanfare
        : diffToPar === 0
          ? [523, 659, 784] // Par
          : [440, 392, 349]; // Bogey
    notes.forEach((n, idx) => {
      this.tone(n, 0.11, 'square', 0.065, 0.18 + idx * 0.1);
    });
  }
}
