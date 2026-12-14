/**
 * 100% Procedural Web Audio API Sound Engine for Alpine Plow.
 * Zero external audio files — generates engine rumble, snow-scraping crunch,
 * drift swooshes, ascending musical combo bells, and playful shop/UI chimes.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private scrapeGain: GainNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;

  private driftGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;

  private initialized = false;
  private muted = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  unlock() {
    if (!this.initialized) {
      this.init();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private init() {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.42;
    this.masterGain.connect(this.ctx.destination);

    // 1. Continuous Cozy Engine Hum (triangle + sub sine -> warm lowpass)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 1.5;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 58;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 29;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineSubOsc.start();

    // Shared 2-second white noise buffer for snow scrape & drift swoosh
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 2. Snow Plow Scrape Loop
    const scrapeSrc = this.ctx.createBufferSource();
    scrapeSrc.buffer = noiseBuffer;
    scrapeSrc.loop = true;

    this.scrapeFilter = this.ctx.createBiquadFilter();
    this.scrapeFilter.type = 'bandpass';
    this.scrapeFilter.frequency.value = 950;
    this.scrapeFilter.Q.value = 1.1;

    this.scrapeGain = this.ctx.createGain();
    this.scrapeGain.gain.value = 0;

    scrapeSrc.connect(this.scrapeFilter);
    this.scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.masterGain);
    scrapeSrc.start();

    // 3. Drift Powder Swoosh Loop
    const driftSrc = this.ctx.createBufferSource();
    driftSrc.buffer = noiseBuffer;
    driftSrc.loop = true;

    this.driftFilter = this.ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 1650;
    this.driftFilter.Q.value = 2.4;

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;

    driftSrc.connect(this.driftFilter);
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.masterGain);
    driftSrc.start();

    this.initialized = true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateContinuous(
    active: boolean,
    speedNorm: number, // 0..1.4
    snowIntensity: number, // 0..1
    driftIntensity: number, // 0..1
    isTurbo: boolean,
  ) {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;

    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.scrapeGain?.gain.setTargetAtTime(0, now, 0.06);
      this.driftGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const baseFreq = 52 + speedNorm * 58 + (isTurbo ? 24 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(160 + speedNorm * 280 + (isTurbo ? 180 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.08 + speedNorm * 0.07, now, 0.08);

    if (this.scrapeGain && this.scrapeFilter) {
      this.scrapeGain.gain.setTargetAtTime(snowIntensity * 0.22, now, 0.05);
      this.scrapeFilter.frequency.setTargetAtTime(750 + speedNorm * 650, now, 0.06);
    }

    if (this.driftGain && this.driftFilter) {
      this.driftGain.gain.setTargetAtTime(driftIntensity * 0.16, now, 0.05);
      this.driftFilter.frequency.setTargetAtTime(1350 + driftIntensity * 900, now, 0.06);
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.18,
    delay = 0,
    slideToFreq?: number,
  ) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideToFreq, t + duration);
    }

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playComboStep(multiplier: number) {
    // Cozy marimba/bell pentatonic scale ascending with multiplier
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const idx = Math.min(notes.length - 1, Math.max(0, Math.floor(multiplier) - 1));
    this.playTone(notes[idx], 0.18, 'triangle', 0.18);
    this.playTone(notes[idx] * 2, 0.12, 'sine', 0.08, 0.02);
  }

  playBankCombo(amount: number) {
    const big = amount >= 150;
    this.playTone(587.33, 0.16, 'triangle', 0.2, 0);
    this.playTone(880.0, 0.24, 'triangle', 0.22, 0.06);
    if (big) {
      this.playTone(1174.66, 0.3, 'sine', 0.16, 0.12);
    }
  }

  playZoneClear() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this.playTone(f, 0.28, 'triangle', 0.18, i * 0.07);
    });
  }

  playShiftComplete() {
    const melody = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    melody.forEach((f, i) => {
      this.playTone(f, 0.36, 'triangle', 0.22, i * 0.09);
      this.playTone(f * 0.5, 0.36, 'sine', 0.12, i * 0.09);
    });
  }

  playBump() {
    // Playful low rubbery thud
    this.playTone(150, 0.18, 'triangle', 0.26, 0, 62);
    this.playTone(95, 0.14, 'sine', 0.22, 0.01, 48);
  }

  playSnowmanBonk() {
    this.playTone(260, 0.14, 'sine', 0.18, 0, 390);
    this.playTone(390, 0.16, 'triangle', 0.14, 0.06, 220);
  }

  playTurbo() {
    this.playTone(220, 0.28, 'sawtooth', 0.1, 0, 520);
    this.playTone(440, 0.25, 'triangle', 0.12, 0.03, 760);
  }

  playUpgrade() {
    // Mechanic ratchet clicks + bright upgrade ding
    this.playTone(320, 0.05, 'square', 0.08, 0);
    this.playTone(380, 0.05, 'square', 0.08, 0.06);
    this.playTone(783.99, 0.24, 'triangle', 0.2, 0.12);
    this.playTone(1046.5, 0.3, 'sine', 0.18, 0.18);
  }

  playClick() {
    this.playTone(620, 0.06, 'triangle', 0.1, 0, 740);
  }

  dispose() {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors if AudioContext wasn't started
    }
  }
}
