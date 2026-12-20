import { GameConfig } from '../../game/config/GameConfig.js';
import type { DoveDebugSnapshot } from '../../game/types/CombatTypes.js';

export type AudioDiagnostics = DoveDebugSnapshot['audio'];

const PENTATONIC_FREQS = [523.25, 659.25, 783.99, 1046.5, 1318.51] as const;
const KILL_CHORD_FREQS = [1046.5, 1567.98, 2093.0] as const;
const KILL_COMBO_SEMITONES = [0, 2, 4, 7, 9, 12] as const;
const MASTER_GAIN_LEVEL = 0.85;

/**
 * Drop-in local audio samples in public/sfx/.
 * If a file is present, AudioSynth plays it with subtle pitch variance;
 * otherwise it seamlessly falls back to procedural WebAudio synthesis.
 */
export const SFX_SAMPLE_MANIFEST = {
  cork_pop: 'sfx/cork_pop.ogg',
  cork_whistle_pop: 'sfx/cork_whistle_pop.ogg',
} as const;

export type SfxSampleKey = keyof typeof SFX_SAMPLE_MANIFEST;

export class AudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean = false;
  private masterVolume: number = 1.0;
  private unlocked: boolean = false;
  private eventsPlayed: number = 0;
  private lastCue: string | null = null;
  private lastKillChimeMs: number = -1;
  private killChimeStreak: number = 0;

  // Drop-in real sample buffers (cork gun samples)
  private sampleBuffers: Map<SfxSampleKey, AudioBuffer> = new Map();
  private samplePreloadStarted: boolean = false;

  private initContext(allowResume: boolean): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        return null;
      }

      try {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, ctx.currentTime);
        compressor.knee.setValueAtTime(12, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, ctx.currentTime);
        compressor.release.setValueAtTime(0.15, ctx.currentTime);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(
          this.muted ? 0 : MASTER_GAIN_LEVEL * this.masterVolume,
          ctx.currentTime
        );

        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        // Cache reusable 1.0s mono white-noise buffer once
        const sampleRate = ctx.sampleRate || 44100;
        const length = Math.max(1, Math.floor(sampleRate * 1.0));
        const noiseBuffer = ctx.createBuffer(1, length, sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        ctx.onstatechange = () => {
          this.unlocked = this.ctx?.state === 'running';
        };

        this.ctx = ctx;
        this.compressor = compressor;
        this.masterGain = masterGain;
        this.noiseBuffer = noiseBuffer;
        this.unlocked = ctx.state === 'running';
      } catch {
        this.ctx = null;
        this.compressor = null;
        this.masterGain = null;
        this.noiseBuffer = null;
        this.unlocked = false;
        return null;
      }
    }

    if (allowResume && this.ctx && this.ctx.state === 'suspended') {
      try {
        void this.ctx
          .resume()
          .then(() => {
            if (this.ctx && this.ctx.state === 'running') {
              this.unlocked = true;
            }
          })
          .catch(() => {
            // Headless browsers without audio hardware may reject resume()
          });
      } catch {
        // Ignore synchronous resume errors in restricted environments
      }
    }

    return this.ctx;
  }

  private canSynthesize(): boolean {
    if (this.muted) return false;
    const ctx = this.initContext(false);
    return Boolean(ctx && this.masterGain && this.compressor && ctx.state !== 'closed');
  }

  private recordCue(cueName: string): void {
    this.eventsPlayed += 1;
    this.lastCue = cueName;
  }

  private clampVolume(volume: number): number {
    if (!Number.isFinite(volume)) return 1.0;
    return Math.max(0, Math.min(1.5, volume));
  }

  private createNoiseSource(duration: number, startTime?: number): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noiseBuffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const maxOffset = Math.max(0, this.noiseBuffer.duration - duration - 0.01);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
    const when = startTime ?? this.ctx.currentTime;
    src.start(when, offset, Math.min(duration, this.noiseBuffer.duration));
    return src;
  }

  private scheduleTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    attackSec: number = 0
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const safeStart = Math.max(20, startFreq);
    const safeEnd = Math.max(20, endFreq);
    const safePeak = Math.max(0.002, peakGain);

    osc.type = type;
    osc.frequency.setValueAtTime(safeStart, startTime);
    if (Math.abs(safeEnd - safeStart) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(safeEnd, startTime + duration);
    }

    if (attackSec > 0.001) {
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(safePeak, startTime + attackSec);
    } else {
      gain.gain.setValueAtTime(safePeak, startTime);
    }
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  public unlock(): void {
    const ctx = this.initContext(true);
    if (ctx) {
      this.preloadSamples();
    }
  }

  private preloadSamples(): void {
    if (this.samplePreloadStarted || typeof fetch === 'undefined' || !this.ctx) {
      return;
    }
    this.samplePreloadStarted = true;
    const ctx = this.ctx;
    const entries = Object.entries(SFX_SAMPLE_MANIFEST) as Array<[SfxSampleKey, string]>;
    for (const [key, url] of entries) {
      void fetch(url)
        .then(async (res) => {
          if (!res.ok) return;
          const ct = res.headers.get('content-type') ?? '';
          if (ct.includes('text/html')) return;
          const buf = await res.arrayBuffer();
          if (!buf || buf.byteLength < 64 || ctx.state === 'closed') return;
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          this.sampleBuffers.set(key, decoded);
        })
        .catch(() => {
          // Sample not installed yet — procedural fallback stays active
        });
    }
  }

  private tryPlaySample(
    key: SfxSampleKey,
    pitchMul: number = 1.0,
    volume: number = 1.0,
    jitter: number = 0.05
  ): boolean {
    if (!this.ctx || !this.masterGain || this.muted) return false;
    const buffer = this.sampleBuffers.get(key);
    if (!buffer) return false;
    const v = this.clampVolume(volume);
    if (v <= 0.002) return true;

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const randJitter = jitter > 0 ? 1 + (Math.random() * 2 - 1) * jitter : 1;
      const rate = Math.max(0.4, Math.min(3.0, pitchMul * randJitter));
      src.playbackRate.setValueAtTime(rate, this.ctx.currentTime);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(v, this.ctx.currentTime);

      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(this.ctx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  public startAmbience(): void {}

  public stopAmbience(): void {}

  private syncMasterGain(): void {
    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      try {
        const t = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(t);
        this.masterGain.gain.setTargetAtTime(
          this.muted ? 0 : MASTER_GAIN_LEVEL * this.masterVolume,
          t,
          0.015
        );
      } catch {
        // Ignore automation errors in headless environments
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public setMasterVolume(volume: number): void {
    if (!Number.isFinite(volume)) return;
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getDiagnostics(): AudioDiagnostics {
    return {
      unlocked: this.unlocked,
      muted: this.muted,
      eventsPlayed: this.eventsPlayed,
      lastCue: this.lastCue,
    };
  }

  public computeDistanceVolume(
    distance: number,
    maxDistance: number = GameConfig.audio.maxHearDistance
  ): number {
    if (!Number.isFinite(distance)) return 0;
    const safeMax = Math.max(0.001, maxDistance);
    const linear = Math.max(0, 1 - Math.max(0, distance) / safeMax);
    return Math.pow(linear, 1.5);
  }

  private synthCorkPop(pitchMul: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    const p = Number.isFinite(pitchMul) ? Math.max(0.25, Math.min(4.0, pitchMul)) : 1.0;
    const t = this.ctx.currentTime;

    // 1. Tight low-end body thump (160->65Hz, 55ms) for tactile punch
    this.scheduleTone('sine', 160 * Math.min(1.25, Math.max(0.7, p)), 65, t, 0.055, 0.48 * v);

    // 2. Low-pass filtered noise burst (air uncork thump)
    const noise = this.createNoiseSource(0.055);
    if (noise) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.8, t);
      filter.frequency.setValueAtTime(Math.max(40, 680 * p), t);
      filter.frequency.exponentialRampToValueAtTime(115, t + 0.055);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(Math.max(0.002, 0.56 * v), t);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.masterGain);
    }

    // 3. Sine pitch drop (pressurized pop transient)
    this.scheduleTone('sine', Math.max(40, 390 * p), 58, t, 0.095, 0.72 * v);
  }

  // 1. Cork Pop: Pressurized champagne uncork
  public playCorkPop(pitchMul: number = 1.0, volume: number = 1.0): void {
    this.recordCue('cork_pop');
    if (!this.canSynthesize()) return;
    if (this.tryPlaySample('cork_pop', pitchMul, volume, 0.06)) return;

    try {
      this.synthCorkPop(pitchMul, volume);
    } catch {
      // Headless-safe
    }
  }

  // 2. Ricochet Ping: Ascending pentatonic tones per bounce
  public playRicochet(bounceIndex: number = 0, volume: number = 1.0): void {
    this.recordCue('ricochet');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const idx = Math.max(0, Math.min(PENTATONIC_FREQS.length - 1, Math.floor(bounceIndex)));
      const freq = PENTATONIC_FREQS[idx];

      // Body triangle ping
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.04, t + 0.025);

      gain.gain.setValueAtTime(Math.max(0.002, 0.42 * v), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.17);

      // Octave shimmer
      const shimmer = this.ctx.createOscillator();
      const shimmerGain = this.ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 2, t);
      shimmerGain.gain.setValueAtTime(Math.max(0.002, 0.15 * v), t);
      shimmerGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

      shimmer.connect(shimmerGain);
      shimmerGain.connect(this.masterGain);
      shimmer.start(t);
      shimmer.stop(t + 0.11);
    } catch {
      // Headless-safe
    }
  }

  // 3. Toothpick Shiv Stab: Sharper metallic blade whoosh + crisp high transient
  public playToothpickStab(volume: number = 1.0): void {
    this.recordCue('toothpick_stab');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;

      const noise = this.createNoiseSource(0.085);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.8, t);
        bp.frequency.setValueAtTime(3400, t);
        bp.frequency.exponentialRampToValueAtTime(850, t + 0.085);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(Math.max(0.002, 0.45 * v), t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
      }

      // Crisp high metallic blade transients
      this.scheduleTone('triangle', 2650, 1850, t, 0.042, 0.22 * v);
      this.scheduleTone('sine', 3980, 2750, t, 0.036, 0.14 * v);

      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1150, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.07);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4200, t);

      gain.gain.setValueAtTime(Math.max(0.002, 0.25 * v), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.085);
    } catch {
      // Headless-safe
    }
  }

  // 4. GW2 Kill Chime: Juicy pop + pentatonic harmonic bell chord (+ flourish on bank shots)
  public playKillChime(isBankShot: boolean = false, comboCount?: number): void {
    this.recordCue('kill_chime');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : t * 1000;

      let effectiveCombo: number;
      if (comboCount !== undefined && Number.isFinite(comboCount)) {
        effectiveCombo = Math.max(1, Math.floor(comboCount));
        this.killChimeStreak = effectiveCombo;
      } else {
        this.killChimeStreak =
          this.lastKillChimeMs >= 0 && nowMs - this.lastKillChimeMs <= 1600
            ? this.killChimeStreak + 1
            : 1;
        effectiveCombo = this.killChimeStreak;
      }
      this.lastKillChimeMs = nowMs;

      const stepIdx = Math.min(KILL_COMBO_SEMITONES.length - 1, Math.max(0, effectiveCombo - 1));
      const pitchRatio = Math.pow(2, KILL_COMBO_SEMITONES[stepIdx] / 12);

      // Internal synthCorkPop avoids double-counting eventsPlayed or overwriting lastCue
      this.synthCorkPop((isBankShot ? 1.5 : 1.38) * Math.min(1.35, pitchRatio), 0.8);

      for (let idx = 0; idx < KILL_CHORD_FREQS.length; idx++) {
        const freq = KILL_CHORD_FREQS[idx] * pitchRatio;
        this.scheduleTone('sine', freq, freq, t, 0.68, 0.28 / (idx + 1));
      }

      if (isBankShot) {
        // Delayed celebratory harmonic flourish for trick-shot bank kills
        this.scheduleTone('triangle', 1318.51 * pitchRatio, 1318.51 * pitchRatio, t + 0.055, 0.55, 0.2);
        this.scheduleTone('sine', 2637.02 * pitchRatio, 2637.02 * pitchRatio, t + 0.11, 0.55, 0.16);
      }
    } catch {
      // Headless-safe
    }
  }

  // 5. Feather Armor Break: Alarmed pigeon squawk + flutter burst
  public playFeatherBreak(volume: number = 1.0): void {
    this.recordCue('feather_break');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const bp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.linearRampToValueAtTime(760, t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.18);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1200, t);
      bp.Q.setValueAtTime(1.5, t);

      gain.gain.setValueAtTime(Math.max(0.002, 0.35 * v), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);

      const noise = this.createNoiseSource(0.14);
      if (noise) {
        const nBp = this.ctx.createBiquadFilter();
        nBp.type = 'bandpass';
        nBp.Q.setValueAtTime(1.2, t);
        nBp.frequency.setValueAtTime(1800, t);
        nBp.frequency.exponentialRampToValueAtTime(900, t + 0.14);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(Math.max(0.002, 0.3 * v), t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

        noise.connect(nBp);
        nBp.connect(nGain);
        nGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 6. Jump Hop
  public playJump(): void {
    this.recordCue('jump');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.1);

      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch {
      // Headless-safe
    }
  }

  // 7. Mid-Air Pigeon Flap
  public playFlap(): void {
    this.recordCue('flap');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const noise = this.createNoiseSource(0.12);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.0, t);
        bp.frequency.setValueAtTime(750, t);
        bp.frequency.exponentialRampToValueAtTime(320, t + 0.12);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.01, t);
        nGain.gain.linearRampToValueAtTime(0.38, t + 0.025);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
      }

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.08);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch {
      // Headless-safe
    }
  }

  // 8. Landing Thud
  public playLand(intensity: number = 1.0): void {
    this.recordCue('land');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const k = Number.isFinite(intensity) ? Math.max(0.2, Math.min(1.5, intensity)) : 1.0;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(130, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.075);

      gain.gain.setValueAtTime(0.35 * k, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);

      const noise = this.createNoiseSource(0.05);
      if (noise) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(420, t);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.22 * k, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

        noise.connect(lp);
        lp.connect(nGain);
        nGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 9. Toothpick Adrenaline Rush Start Sting
  public playRushStart(): void {
    this.recordCue('rush_start');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const riser = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const riserGain = this.ctx.createGain();
      riser.type = 'sawtooth';
      riser.frequency.setValueAtTime(320, t);
      riser.frequency.exponentialRampToValueAtTime(880, t + 0.18);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, t);

      riserGain.gain.setValueAtTime(0.28, t);
      riserGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      riser.connect(lp);
      lp.connect(riserGain);
      riserGain.connect(this.masterGain);
      riser.start(t);
      riser.stop(t + 0.23);

      // Energetic fifth sting (A4 + E5)
      const stingFreqs = [440, 659.25];
      for (const freq of stingFreqs) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.25);
      }
    } catch {
      // Headless-safe
    }
  }

  // 10. Popgun Cork Reload Click
  public playReload(): void {
    this.recordCue('reload');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const click = this.ctx.createOscillator();
      const clickGain = this.ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(520, t);
      click.frequency.exponentialRampToValueAtTime(780, t + 0.03);
      clickGain.gain.setValueAtTime(0.22, t);
      clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      click.connect(clickGain);
      clickGain.connect(this.masterGain);
      click.start(t);
      click.stop(t + 0.04);

      const snap = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snap.type = 'sine';
      snap.frequency.setValueAtTime(240, t + 0.045);
      snap.frequency.exponentialRampToValueAtTime(480, t + 0.09);
      snapGain.gain.setValueAtTime(0.3, t + 0.045);
      snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      snap.connect(snapGain);
      snapGain.connect(this.masterGain);
      snap.start(t + 0.045);
      snap.stop(t + 0.1);
    } catch {
      // Headless-safe
    }
  }

  // 11. Crisp Hitmarker Tick (with extra harmonic crack on armor break)
  public playHitmarker(armorBroken: boolean = false): void {
    this.recordCue('hitmarker');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1500, t);
      osc.frequency.exponentialRampToValueAtTime(900, t + 0.035);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.045);

      if (armorBroken) {
        const crack = this.ctx.createOscillator();
        const crackGain = this.ctx.createGain();
        crack.type = 'sine';
        crack.frequency.setValueAtTime(2200, t + 0.015);
        crack.frequency.exponentialRampToValueAtTime(1400, t + 0.07);
        crackGain.gain.setValueAtTime(0.22, t + 0.015);
        crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        crack.connect(crackGain);
        crackGain.connect(this.masterGain);
        crack.start(t + 0.015);
        crack.stop(t + 0.08);
      }
    } catch {
      // Headless-safe
    }
  }

  // 12. Player Hurt Impact
  public playPlayerHurt(): void {
    this.recordCue('player_hurt');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(160, t);
      thud.frequency.exponentialRampToValueAtTime(55, t + 0.14);
      thudGain.gain.setValueAtTime(0.48, t);
      thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
      thud.connect(thudGain);
      thudGain.connect(this.masterGain);
      thud.start(t);
      thud.stop(t + 0.15);

      const grit = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gritGain = this.ctx.createGain();
      grit.type = 'sawtooth';
      grit.frequency.setValueAtTime(210, t);
      grit.frequency.exponentialRampToValueAtTime(110, t + 0.12);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(600, t);
      gritGain.gain.setValueAtTime(0.22, t);
      gritGain.gain.exponentialRampToValueAtTime(0.001, t + 0.125);
      grit.connect(lp);
      lp.connect(gritGain);
      gritGain.connect(this.masterGain);
      grit.start(t);
      grit.stop(t + 0.13);
    } catch {
      // Headless-safe
    }
  }

  // 13. Sneaker Crouch-Slide Scuff & Whoosh
  public playSlide(): void {
    this.recordCue('slide');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const noise = this.createNoiseSource(0.27);
      if (!noise) return;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, t);
      bp.frequency.exponentialRampToValueAtTime(420, t + 0.24);
      bp.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
    } catch {
      // Headless-safe
    }
  }

  // 14. Mid-Air Directional Dodge Whoosh
  public playAirDodge(): void {
    this.recordCue('air_dodge');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const noise = this.createNoiseSource(0.14);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.6;
        bp.frequency.setValueAtTime(1600, t);
        bp.frequency.exponentialRampToValueAtTime(520, t + 0.14);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

        noise.connect(bp);
        bp.connect(gain);
        gain.connect(this.masterGain);
      }

      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(540, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.11);
      oscGain.gain.setValueAtTime(0.09, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch {
      // Headless-safe
    }
  }

  // 15. Wave Escalation Brass/Chime Callout
  public playWaveStart(): void {
    this.recordCue('wave_start');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const notes = [329.63, 440.0, 554.37, 659.25];
      for (let i = 0; i < notes.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = t + i * 0.075;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.25);
      }
    } catch {
      // Headless-safe
    }
  }

  // 16. Collateral Railgun Fire: Deep sub-bass drop + crisp crack + resonant brass ring
  public playRailgunFire(): void {
    this.recordCue('railgun_fire');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;
    if (this.tryPlaySample('cork_whistle_pop', 1.0, 1.0, 0.04)) return;

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(0.72, 0.95);

      // Deep sub-bass drop (110->32Hz)
      this.scheduleTone('sine', 110, 32, t, 0.28, 0.62);

      // Crisp filtered crack
      const crack = this.createNoiseSource(0.09);
      if (crack) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.4, t);
        bp.frequency.setValueAtTime(2200, t);
        bp.frequency.exponentialRampToValueAtTime(900, t + 0.085);

        const crackGain = this.ctx.createGain();
        crackGain.gain.setValueAtTime(0.46, t);
        crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

        crack.connect(bp);
        bp.connect(crackGain);
        crackGain.connect(this.masterGain);
      }

      // Punchy sawtooth mid sweep
      const body = this.ctx.createOscillator();
      const bodyGain = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();
      body.type = 'sawtooth';
      body.frequency.setValueAtTime(240, t);
      body.frequency.exponentialRampToValueAtTime(52, t + 0.22);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2100, t);
      lp.frequency.exponentialRampToValueAtTime(240, t + 0.22);
      bodyGain.gain.setValueAtTime(0.32, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      body.connect(lp);
      lp.connect(bodyGain);
      bodyGain.connect(this.masterGain);
      body.start(t);
      body.stop(t + 0.24);

      // Resonant brass ring
      this.scheduleTone('triangle', 880, 1320, t, 0.24, 0.13);
      this.scheduleTone('sine', 1180, 1760, t, 0.26, 0.16);
    } catch {
      // Headless-safe
    }
  }

  // 17. Cafe Awning Trampoline Bounce: Elastic fabric thwump
  public playAwningBounce(): void {
    this.recordCue('awning_bounce');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, t);
      osc.frequency.exponentialRampToValueAtTime(460, t + 0.14);
      gain.gain.setValueAtTime(0.44, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.19);
    } catch {
      // Headless-safe
    }
  }

  // 18. Hanging Tavern Sign Church-Bell DONG
  public playBellDong(): void {
    this.recordCue('bell_dong');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const partials = [293.66, 587.33, 830.61, 1174.66];
      const amps = [0.34, 0.22, 0.15, 0.1];
      for (let i = 0; i < partials.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(partials[i], t);
        gain.gain.setValueAtTime(amps[i], t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + (0.75 - i * 0.1));
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.78);
      }
    } catch {
      // Headless-safe
    }
  }

  // 19. Enforcer Tin-Can Helmet CLANG
  public playArmorClang(): void {
    this.recordCue('armor_clang');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const freqs = [920, 1460, 2180];
      for (let i = 0; i < freqs.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freqs[i], t);
        osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.92, t + 0.14);
        gain.gain.setValueAtTime(0.14 / (i + 1), t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.16);
      }
    } catch {
      // Headless-safe
    }
  }

  // 20. Toothpick Cork Parry Steel TING
  public playParryTing(): void {
    this.recordCue('parry_ting');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const freqs = [1760, 2637.02, 3520];
      for (let i = 0; i < freqs.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[i], t);
        gain.gain.setValueAtTime(0.24 / (i + 1), t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.27);
      }
    } catch {
      // Headless-safe
    }
  }

  // 21. Explosive Fizz Cooler Shockwave: Low-end boom + pressurized soda hiss + staggered fizzy crackles
  public playCoolerBurst(): void {
    this.recordCue('cooler_burst');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(0.55, 0.9);

      // Punchy low-end boom
      this.scheduleTone('sine', 125, 30, t, 0.35, 0.66);
      this.scheduleTone('triangle', 180, 42, t, 0.24, 0.3);

      // Pressurized soda hiss
      const hiss = this.createNoiseSource(0.42);
      if (hiss) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(1250, t);
        hp.frequency.exponentialRampToValueAtTime(2400, t + 0.38);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.38, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        hiss.connect(hp);
        hp.connect(gain);
        gain.connect(this.masterGain);
      }

      // Staggered fizzy crackle pops
      const crackleOffsets = [0.04, 0.095, 0.16, 0.23];
      const crackleFreqs = [1380, 1080, 1560, 920];
      for (let i = 0; i < crackleOffsets.length; i++) {
        const start = t + crackleOffsets[i];
        const amp = 0.22 - i * 0.035;
        this.scheduleTone('triangle', crackleFreqs[i], crackleFreqs[i] * 0.42, start, 0.032, amp);

        const tick = this.createNoiseSource(0.03, start);
        if (tick) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.setValueAtTime(2.0, start);
          bp.frequency.setValueAtTime(2600 + i * 350, start);
          const tGain = this.ctx.createGain();
          tGain.gain.setValueAtTime(amp * 0.9, start);
          tGain.gain.exponentialRampToValueAtTime(0.001, start + 0.03);
          tick.connect(bp);
          bp.connect(tGain);
          tGain.connect(this.masterGain);
        }
      }
    } catch {
      // Headless-safe
    }
  }

  // 22. Golden Feather Vampiric Sustain Chime
  public playGoldenFeather(): void {
    this.recordCue('golden_feather');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const notes = [880, 1174.66, 1567.98];
      for (let i = 0; i < notes.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = t + i * 0.045;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.18, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.23);
      }
    } catch {
      // Headless-safe
    }
  }

  // 23. Lobber Bottle-Shake Telegraph
  public playBottleShake(volume: number = 0.65): void {
    this.recordCue('bottle_shake');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const start = t + i * 0.07;
        const noise = this.createNoiseSource(0.045);
        if (!noise) continue;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2800 + i * 400, start);
        bp.Q.setValueAtTime(2.5, start);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.22 * v, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.045);
        noise.connect(bp);
        bp.connect(gain);
        gain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 24. Bank-Shot 50% Fizz Refund: Bright ascending champagne-glass harmonic chord
  public playBankRefundChord(): void {
    this.recordCue('bank_refund_chord');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const notes = [659.25, 830.61, 987.77, 1318.51]; // E5 -> G#5 -> B5 -> E6
      for (let i = 0; i < notes.length; i++) {
        const start = t + i * 0.032;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(notes[i], start);
        osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.015, start + 0.06);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.18 / (1 + i * 0.15), start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.28);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.29);
      }
    } catch {
      // Headless-safe
    }
  }

  // 25. Tavern Sign / Street-Bumper / Collateral 100% Jackpot Ding
  public playSignJackpotDing(): void {
    this.recordCue('sign_jackpot_ding');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      // Punchy brass trattoria counter bell partials
      const bellPartials = [587.33, 1174.66, 1760.0, 2349.32];
      const bellAmps = [0.28, 0.2, 0.14, 0.1];
      for (let i = 0; i < bellPartials.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(bellPartials[i], t);
        gain.gain.setValueAtTime(bellAmps[i], t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + (0.55 - i * 0.06));
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.56);
      }

      // Harmonic sparkle arpeggio
      const sparkle = [1567.98, 2093.0, 2637.02];
      for (let i = 0; i < sparkle.length; i++) {
        const start = t + 0.045 + i * 0.038;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(sparkle[i], start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.24);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.25);
      }
    } catch {
      // Headless-safe
    }
  }

  // 26. Fizz Perk Draft Selection: Carbonation pop + celebratory triad
  public playPerkSelect(): void {
    this.recordCue('perk_select');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(1.3, 0.85);

      const fizz = this.createNoiseSource(0.16);
      if (fizz) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2600, t);
        const fizzGain = this.ctx.createGain();
        fizzGain.gain.setValueAtTime(0.001, t + 0.02);
        fizzGain.gain.linearRampToValueAtTime(0.22, t + 0.045);
        fizzGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        fizz.connect(hp);
        hp.connect(fizzGain);
        fizzGain.connect(this.masterGain);
      }

      const triad = [783.99, 987.77, 1174.66, 1567.98]; // G5 -> B5 -> D6 -> G6
      for (let i = 0; i < triad.length; i++) {
        const start = t + 0.03 + i * 0.04;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === triad.length - 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(triad[i], start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.19 - i * 0.02, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.34);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.35);
      }
    } catch {
      // Headless-safe
    }
  }

  // 27. Meteor Dive-Bomb / Corkscrew Drill Impact Slam
  public playDiveBombSlam(): void {
    this.recordCue('dive_bomb_slam');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(165, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.26);
      subGain.gain.setValueAtTime(0.55, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.29);

      const noise = this.createNoiseSource(0.24);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1200, t);
        bp.frequency.exponentialRampToValueAtTime(360, t + 0.24);
        bp.Q.setValueAtTime(1.2, t);
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.36, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 28. Sonic Uncork Parry / Whirlwind Corkscrew Sweep
  public playSonicParry(): void {
    this.recordCue('sonic_parry');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const freqs = [1318.51, 1975.53, 2637.02];
      for (let i = 0; i < freqs.length; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freqs[i], t);
        osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.18, t + 0.16);
        gain.gain.setValueAtTime(0.22 / (i + 1), t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.29);
      }
    } catch {
      // Headless-safe
    }
  }

  // 29. Throwing Toothpick Javelin Whip
  public playJavelinThrow(): void {
    this.recordCue('javelin_throw');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.11);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.13);
    } catch {
      // Headless-safe
    }
  }

  // 30. Fizz-Orb Black Hole Gravity Vortex Pull
  public playVortexPull(): void {
    this.recordCue('vortex_pull');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(95, t + 0.32);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(4.0, t);
      lp.frequency.setValueAtTime(1200, t);
      lp.frequency.exponentialRampToValueAtTime(260, t + 0.32);

      gain.gain.setValueAtTime(0.26, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.35);
    } catch {
      // Headless-safe
    }
  }

  // 31. Explosive Baguette Decoy Drop
  public playDecoyDrop(): void {
    this.recordCue('decoy_drop');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const notes = [587.33, 880.0];
      for (let i = 0; i < notes.length; i++) {
        const start = t + i * 0.055;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.18, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.17);
      }
    } catch {
      // Headless-safe
    }
  }

  // 32. Contagious Carbonation / Shrapnel Chain Pop
  public playChainPop(): void {
    this.recordCue('chain_pop');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(1.65, 0.78);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, t + 0.02);
      osc.frequency.exponentialRampToValueAtTime(1680, t + 0.12);
      gain.gain.setValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + 0.02);
      osc.stop(t + 0.15);
    } catch {
      // Headless-safe
    }
  }

  // 33. Jet-Fizz Afterburner Downward Vent Blast
  public playAfterburnerJet(): void {
    this.recordCue('afterburner_jet');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const noise = this.createNoiseSource(0.18);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1900, t);
        bp.frequency.exponentialRampToValueAtTime(480, t + 0.18);
        bp.Q.setValueAtTime(1.5, t);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        noise.connect(bp);
        bp.connect(gain);
        gain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 34. Vampiric Aperitivo Heal Chime
  public playVampiricHeal(): void {
    this.recordCue('vampiric_heal');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const notes = [523.25, 659.25, 987.77];
      for (let i = 0; i < notes.length; i++) {
        const start = t + i * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.2, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.25);
      }
    } catch {
      // Headless-safe
    }
  }

  // 35. Boss Arrival Frost: Deep sub-bass drop + crystalline wind sting
  public playBossArrivalFrost(): void {
    this.recordCue('boss_arrival_frost');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, t);
      sub.frequency.exponentialRampToValueAtTime(36, t + 0.62);
      subGain.gain.setValueAtTime(0.55, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.7);

      const wind = this.createNoiseSource(0.65);
      if (wind) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.6, t);
        bp.frequency.setValueAtTime(2800, t);
        bp.frequency.exponentialRampToValueAtTime(640, t + 0.65);

        const windGain = this.ctx.createGain();
        windGain.gain.setValueAtTime(0.002, t);
        windGain.gain.linearRampToValueAtTime(0.32, t + 0.08);
        windGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

        wind.connect(bp);
        bp.connect(windGain);
        windGain.connect(this.masterGain);
      }

      const frostChord = [1567.98, 2093.0, 2637.02];
      for (let i = 0; i < frostChord.length; i++) {
        const start = t + 0.06 + i * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(frostChord[i], start);
        osc.frequency.exponentialRampToValueAtTime(frostChord[i] * 0.985, start + 0.55);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14 / (i + 1), start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.62);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.64);
      }
    } catch {
      // Headless-safe
    }
  }

  // 36. Ice Shatter: Crisp high-frequency crystalline crack for phase shift & defeat
  public playIceShatter(): void {
    this.recordCue('ice_shatter');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;

      const noise = this.createNoiseSource(0.2);
      if (noise) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2800, t);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.42, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

        noise.connect(hp);
        hp.connect(gain);
        gain.connect(this.masterGain);
      }

      const shardFreqs = [2480, 3320, 4180, 1920];
      for (let i = 0; i < shardFreqs.length; i++) {
        const start = t + i * 0.022;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(shardFreqs[i], start);
        osc.frequency.exponentialRampToValueAtTime(shardFreqs[i] * 0.72, start + 0.14);
        gain.gain.setValueAtTime(0.2 / (1 + i * 0.2), start);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.16);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.17);
      }
    } catch {
      // Headless-safe
    }
  }

  // 37. Gold Upgrade Proc: Bright unmistakable harmonic gold chime when Rank 2 fires
  public playGoldUpgradeProc(): void {
    this.recordCue('gold_upgrade_proc');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const goldNotes = [1046.5, 1318.51, 1567.98, 2093.0, 2349.32];
      for (let i = 0; i < goldNotes.length; i++) {
        const start = t + i * 0.026;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === goldNotes.length - 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(goldNotes[i], start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.18 - i * 0.018, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.28);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.3);
      }
    } catch {
      // Headless-safe
    }
  }
  // 38. Expressive Pigeon Coo / Alert Trill (uses sfx/pigeon_coo.ogg if installed)
  public playPigeonCoo(pitchMul: number = 1.0, volume: number = 0.65): void {
    this.recordCue('pigeon_coo');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;
    const v = this.clampVolume(volume);
    if (v <= 0.004) return;

    try {
      const t = this.ctx.currentTime;
      const p = Number.isFinite(pitchMul) ? Math.max(0.65, Math.min(1.6, pitchMul)) : 1.0;

      // Two-syllable organic street-pigeon coo with gentle throat trill LFO
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(310 * p, t);
      osc.frequency.exponentialRampToValueAtTime(420 * p, t + 0.06);
      osc.frequency.exponentialRampToValueAtTime(275 * p, t + 0.19);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(26 * p, t);
      lfoGain.gain.setValueAtTime(16 * p, t);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1150, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24 * v, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.22);
      lfo.stop(t + 0.22);
    } catch {
      // Headless-safe
    }
  }

  // 39. Scatter Blast: Meaty low-mid shotgun punch + bandpass burst + bright fizzy spray snap
  public playScatterBlast(volume: number = 1.0): void {
    this.recordCue('scatter_blast');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(0.84, 0.72 * v);

      // Sub-thump (140->45Hz) + low-mid punch
      this.scheduleTone('sine', 140, 45, t, 0.135, 0.62 * v);
      this.scheduleTone('triangle', 260, 75, t, 0.1, 0.34 * v);

      // Crisp bandpass burst noise
      const burst = this.createNoiseSource(0.14);
      if (burst) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.1, t);
        bp.frequency.setValueAtTime(1350, t);
        bp.frequency.exponentialRampToValueAtTime(520, t + 0.14);
        const bGain = this.ctx.createGain();
        bGain.gain.setValueAtTime(0.52 * v, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        burst.connect(bp);
        bp.connect(bGain);
        bGain.connect(this.masterGain);
      }

      // Bright fizzy spray snap
      const spray = this.createNoiseSource(0.065);
      if (spray) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(3200, t);
        const sGain = this.ctx.createGain();
        sGain.gain.setValueAtTime(0.32 * v, t);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        spray.connect(hp);
        hp.connect(sGain);
        sGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 40. Seltzer Burst: Snappy high-velocity zip-pop pitched up per burst shot (0,1,2)
  public playSeltzerBurst(shotIndex: number = 0, volume: number = 1.0): void {
    this.recordCue('seltzer_burst');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const idx = Number.isFinite(shotIndex) ? Math.max(0, Math.min(4, Math.floor(shotIndex))) : 0;
      const step = 1 + idx * 0.12;

      this.scheduleTone('sine', 560 * step, 130 * step, t, 0.065, 0.46 * v);
      this.scheduleTone('triangle', 1240 * step, 2080 * step, t, 0.045, 0.22 * v);

      const noise = this.createNoiseSource(0.05);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.8, t);
        bp.frequency.setValueAtTime(2600 * step, t);
        bp.frequency.exponentialRampToValueAtTime(1200 * step, t + 0.05);
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.34 * v, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 41. Glacier Shot: Crystalline ice-chime crack + frosty high-pass hiss
  public playGlacierShot(volume: number = 1.0): void {
    this.recordCue('glacier_shot');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      this.scheduleTone('sine', 310, 88, t, 0.075, 0.42 * v);
      this.scheduleTone('triangle', 1980, 1420, t, 0.15, 0.25 * v);
      this.scheduleTone('sine', 2960, 2480, t, 0.14, 0.17 * v);

      const hiss = this.createNoiseSource(0.18);
      if (hiss) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(3000, t);
        hp.frequency.exponentialRampToValueAtTime(2100, t + 0.18);
        const hGain = this.ctx.createGain();
        hGain.gain.setValueAtTime(0.002, t);
        hGain.gain.linearRampToValueAtTime(0.34 * v, t + 0.012);
        hGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        hiss.connect(hp);
        hp.connect(hGain);
        hGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 42. Prism Shot: Shimmering harmonic laser-glass ping + sparkle transient
  public playPrismShot(volume: number = 1.0): void {
    this.recordCue('prism_shot');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      // Tactile snap underneath
      this.scheduleTone('sine', 210, 78, t, 0.055, 0.25 * v);
      // Dual detuned triangle/sine laser-glass sweep
      this.scheduleTone('triangle', 1320, 660, t, 0.14, 0.26 * v);
      this.scheduleTone('sine', 1338, 672, t, 0.15, 0.24 * v);
      // Sparkle transient
      this.scheduleTone('sine', 2200, 3520, t, 0.055, 0.2 * v);

      const air = this.createNoiseSource(0.04);
      if (air) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(3.2, t);
        bp.frequency.setValueAtTime(3600, t);
        const aGain = this.ctx.createGain();
        aGain.gain.setValueAtTime(0.14 * v, t);
        aGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        air.connect(bp);
        bp.connect(aGain);
        aGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 43. Archangel Beam: Commanding divine brass-chord zap + crisp bass punch
  public playArchangelBeam(volume: number = 1.0): void {
    this.recordCue('archangel_beam');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      // Crisp bass punch
      this.scheduleTone('sine', 145, 38, t, 0.24, 0.6 * v);

      // Zap crack noise
      const crack = this.createNoiseSource(0.075);
      if (crack) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.5, t);
        bp.frequency.setValueAtTime(2400, t);
        bp.frequency.exponentialRampToValueAtTime(820, t + 0.075);
        const cGain = this.ctx.createGain();
        cGain.gain.setValueAtTime(0.36 * v, t);
        cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        crack.connect(bp);
        bp.connect(cGain);
        cGain.connect(this.masterGain);
      }

      // Filtered zap sweep
      const zap = this.ctx.createOscillator();
      const zapLp = this.ctx.createBiquadFilter();
      const zapGain = this.ctx.createGain();
      zap.type = 'sawtooth';
      zap.frequency.setValueAtTime(980, t);
      zap.frequency.exponentialRampToValueAtTime(220, t + 0.16);
      zapLp.type = 'lowpass';
      zapLp.frequency.setValueAtTime(3600, t);
      zapLp.frequency.exponentialRampToValueAtTime(650, t + 0.16);
      zapGain.gain.setValueAtTime(0.26 * v, t);
      zapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      zap.connect(zapLp);
      zapLp.connect(zapGain);
      zapGain.connect(this.masterGain);
      zap.start(t);
      zap.stop(t + 0.18);

      // Commanding divine brass chord (A4, E5, A5, E6)
      const brassChord = [440.0, 659.25, 880.0, 1318.51];
      const brassAmps = [0.2, 0.16, 0.13, 0.09];
      for (let i = 0; i < brassChord.length; i++) {
        this.scheduleTone('triangle', brassChord[i], brassChord[i] * 1.01, t, 0.32, brassAmps[i] * v, 0.012);
      }
    } catch {
      // Headless-safe
    }
  }

  // 44. Weapon Switch: Ultra-clean 45ms tactile mechanical click/bottle-clink per slot (0..3)
  public playWeaponSwitch(slotIndex: number = 0): void {
    this.recordCue('weapon_switch');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const idx = Number.isFinite(slotIndex) ? Math.max(0, Math.min(3, Math.floor(slotIndex))) : 0;
      const pitch = 1 + idx * 0.14;

      const click = this.createNoiseSource(0.018);
      if (click) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.5, t);
        bp.frequency.setValueAtTime(2800 * pitch, t);
        const cGain = this.ctx.createGain();
        cGain.gain.setValueAtTime(0.14, t);
        cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
        click.connect(bp);
        bp.connect(cGain);
        cGain.connect(this.masterGain);
      }

      this.scheduleTone('triangle', 1120 * pitch, 1480 * pitch, t, 0.042, 0.15);
    } catch {
      // Headless-safe
    }
  }

  // 45. Multi-Kill Boom: Rising pentatonic arcade power-chord + sub punch scaling with combo (2,3,4+)
  public playMultiKillBoom(comboCount: number = 2): void {
    this.recordCue('multi_kill_boom');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const tier = Number.isFinite(comboCount)
        ? Math.max(0, Math.min(3, Math.floor(comboCount) - 2))
        : 0;
      const rootSteps = [1.0, 1.12246, 1.25992, 1.49831]; // C -> D -> E -> G
      const base = 523.25 * rootSteps[tier];

      // Sub punch
      this.scheduleTone('sine', 135, 42, t, 0.22, 0.5);

      // Rising pentatonic power-chord (root, fifth, octave)
      const chord = [base, base * 1.5, base * 2.0];
      for (let i = 0; i < chord.length; i++) {
        const start = t + i * 0.028;
        this.scheduleTone('triangle', chord[i], chord[i] * 1.01, start, 0.34, 0.19 - i * 0.03, 0.008);
        this.scheduleTone('sine', chord[i] * 2, chord[i] * 2, start, 0.26, 0.08, 0.008);
      }

      if (comboCount >= 4) {
        this.scheduleTone('sine', base * 2.5, base * 2.5, t + 0.084, 0.38, 0.13, 0.01);
      }
    } catch {
      // Headless-safe
    }
  }

  // 46. Chaos Mutator Sting: Bold 3-note rising energetic arcade synth riff for Wave 2+ Mutators
  public playChaosMutator(): void {
    this.recordCue('chaos_mutator');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const notes = [440.0, 587.33, 880.0]; // A4 -> D5 -> A5
      const offsets = [0, 0.085, 0.17];
      const durations = [0.12, 0.12, 0.36];

      this.scheduleTone('sine', 120, 48, t, 0.14, 0.36);
      this.scheduleTone('sine', 145, 44, t + 0.17, 0.24, 0.44);

      for (let i = 0; i < notes.length; i++) {
        const start = t + offsets[i];
        const dur = durations[i];
        const freq = notes[i];

        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2600, start);
        lp.frequency.exponentialRampToValueAtTime(1200, start + dur);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(i === 2 ? 0.2 : 0.16, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + dur + 0.01);

        // Clean triangle doubling + top octave on final note
        this.scheduleTone('triangle', freq, freq, start, dur, 0.13, 0.01);
        if (i === 2) {
          this.scheduleTone('sine', freq * 2, freq * 2, start, 0.34, 0.11, 0.01);
        }
      }
    } catch {
      // Headless-safe
    }
  }
}

export const audioSynth = new AudioSynth();
