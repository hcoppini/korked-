import { GameConfig } from '../../game/config/GameConfig.js';
import type { DoveDebugSnapshot } from '../../game/types/CombatTypes.js';

export type AudioDiagnostics = DoveDebugSnapshot['audio'];

const PENTATONIC_FREQS = [523.25, 659.25, 783.99, 1046.5, 1318.51] as const;
const KILL_CHORD_FREQS = [1046.5, 1567.98, 2093.0] as const;
const MASTER_GAIN_LEVEL = 0.85;

/**
 * Drop-in local audio samples in public/sfx/.
 * If a file is present, AudioSynth plays it with subtle pitch variance;
 * otherwise it seamlessly falls back to procedural WebAudio synthesis.
 */
export const SFX_SAMPLE_MANIFEST = {
  cork_pop: 'sfx/cork_pop.ogg',
  cork_reload: 'sfx/cork_reload.ogg',
  glass_shatter: 'sfx/glass_shatter.ogg',
  hit_crunch: 'sfx/hit_crunch.ogg',
  ricochet_ping: 'sfx/ricochet_ping.ogg',
  slide_gravel: 'sfx/slide_gravel.ogg',
  wing_flap: 'sfx/wing_flap.ogg',
  shiv_whoosh: 'sfx/shiv_whoosh.ogg',
  kill_confirm: 'sfx/kill_confirm.ogg',
  pigeon_coo: 'sfx/pigeon_coo.ogg',
  footstep: 'sfx/footstep.ogg',
  player_hurt: 'sfx/player_hurt.ogg',
  ambience_piazza: 'sfx/ambience_piazza.ogg',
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

  // Drop-in real sample buffers + living piazza ambient bed
  private sampleBuffers: Map<SfxSampleKey, AudioBuffer> = new Map();
  private samplePreloadStarted: boolean = false;
  private ambienceStarted: boolean = false;
  private ambienceNodes: AudioNode[] = [];
  private ambienceStopFns: Array<() => void> = [];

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

  private createNoiseSource(duration: number): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noiseBuffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const maxOffset = Math.max(0, this.noiseBuffer.duration - duration - 0.01);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
    src.start(this.ctx.currentTime, offset, Math.min(duration, this.noiseBuffer.duration));
    return src;
  }

  public unlock(): void {
    const ctx = this.initContext(true);
    if (ctx) {
      this.preloadSamples();
      this.startAmbience();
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
          if (key === 'ambience_piazza' && this.ambienceStarted) {
            this.stopAmbience();
            this.startAmbience();
          }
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

  /** Starts a subtle living piazza ambient bed (real ambience_piazza.ogg if present, else gentle breeze/water). */
  public startAmbience(): void {
    if (this.ambienceStarted || !this.ctx || !this.masterGain || this.ctx.state === 'closed') {
      return;
    }
    this.ambienceStarted = true;

    try {
      const t = this.ctx.currentTime;
      const customLoop = this.sampleBuffers.get('ambience_piazza');
      if (customLoop) {
        const src = this.ctx.createBufferSource();
        src.buffer = customLoop;
        src.loop = true;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.8);
        src.connect(gain);
        gain.connect(this.masterGain);
        src.start(t);
        this.ambienceNodes.push(src, gain);
        this.ambienceStopFns.push(() => {
          try {
            src.stop();
          } catch {
            // ignore
          }
        });
        return;
      }

      // Soft warm Mediterranean breeze + gentle canal water lap (ultra-low gain so combat always cuts through)
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, t);
      bp.Q.setValueAtTime(0.85, t);

      const lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.18, t);
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(110, t);
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);

      const bedGain = this.ctx.createGain();
      bedGain.gain.setValueAtTime(0.001, t);
      bedGain.gain.linearRampToValueAtTime(0.038, t + 1.0);

      src.connect(bp);
      bp.connect(bedGain);
      bedGain.connect(this.masterGain);

      src.start(t);
      lfo.start(t);
      this.ambienceNodes.push(src, bp, lfo, lfoGain, bedGain);
      this.ambienceStopFns.push(() => {
        try {
          src.stop();
          lfo.stop();
        } catch {
          // ignore
        }
      });
    } catch {
      this.ambienceStarted = false;
    }
  }

  public stopAmbience(): void {
    for (const stop of this.ambienceStopFns) {
      stop();
    }
    for (const node of this.ambienceNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.ambienceStopFns.length = 0;
    this.ambienceNodes.length = 0;
    this.ambienceStarted = false;
  }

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

    // 1. Low-pass filtered noise burst (air uncork thump)
    const noise = this.createNoiseSource(0.055);
    if (noise) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.8, t);
      filter.frequency.setValueAtTime(Math.max(40, 650 * p), t);
      filter.frequency.exponentialRampToValueAtTime(110, t + 0.055);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(Math.max(0.002, 0.65 * v), t);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.masterGain);
    }

    // 2. Sine pitch drop (pressurized pop transient)
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(40, 380 * p), t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.09);

    oscGain.gain.setValueAtTime(Math.max(0.002, 0.85 * v), t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);

    osc.start(t);
    osc.stop(t + 0.1);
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

      // Layer real metallic-glass ping pitched up per bounce (keeps pentatonic triangle for tonal clarity & E2E)
      this.tryPlaySample('ricochet_ping', 0.92 + idx * 0.14, 0.78 * v, 0.03);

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

  // 3. Toothpick Shiv Stab: Fast filtered whoosh + sharp transient
  public playToothpickStab(volume: number = 1.0): void {
    this.recordCue('toothpick_stab');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;
    if (this.tryPlaySample('shiv_whoosh', 1.15, 0.85 * volume, 0.08)) return;
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;

      const noise = this.createNoiseSource(0.09);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.2, t);
        bp.frequency.setValueAtTime(2400, t);
        bp.frequency.exponentialRampToValueAtTime(700, t + 0.09);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(Math.max(0.002, 0.45 * v), t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
      }

      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(900, t);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.075);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, t);

      gain.gain.setValueAtTime(Math.max(0.002, 0.28 * v), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch {
      // Headless-safe
    }
  }

  // 4. GW2 Kill Chime: Juicy pop + harmonic bell chord (+ flourish on bank shots)
  public playKillChime(isBankShot: boolean = false): void {
    this.recordCue('kill_chime');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;
    if (this.tryPlaySample('kill_confirm', isBankShot ? 1.15 : 1.0, 0.9, 0.04)) return;

    try {
      const t = this.ctx.currentTime;

      // Internal synthCorkPop avoids double-counting eventsPlayed or overwriting lastCue
      this.synthCorkPop(isBankShot ? 1.55 : 1.4, 0.85);

      for (let idx = 0; idx < KILL_CHORD_FREQS.length; idx++) {
        const freq = KILL_CHORD_FREQS[idx];
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.32 / (idx + 1), t);
        gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.68);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.7);
      }

      if (isBankShot) {
        // Delayed celebratory harmonic flourish for trick-shot bank kills
        const e6 = this.ctx.createOscillator();
        const e6Gain = this.ctx.createGain();
        e6.type = 'triangle';
        e6.frequency.setValueAtTime(1318.51, t + 0.055);
        e6Gain.gain.setValueAtTime(0.22, t + 0.055);
        e6Gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.605);
        e6.connect(e6Gain);
        e6Gain.connect(this.masterGain);
        e6.start(t + 0.055);
        e6.stop(t + 0.62);

        const e7 = this.ctx.createOscillator();
        const e7Gain = this.ctx.createGain();
        e7.type = 'sine';
        e7.frequency.setValueAtTime(2637.02, t + 0.11);
        e7Gain.gain.setValueAtTime(0.18, t + 0.11);
        e7Gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.66);
        e7.connect(e7Gain);
        e7Gain.connect(this.masterGain);
        e7.start(t + 0.11);
        e7.stop(t + 0.68);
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
    if (this.tryPlaySample('wing_flap', 1.0, 0.85, 0.08)) return;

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
    if (this.tryPlaySample('cork_reload', 1.05, 0.85, 0.05)) return;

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
    if (this.tryPlaySample('hit_crunch', armorBroken ? 1.18 : 1.0, 0.8, 0.06)) return;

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
    if (this.tryPlaySample('player_hurt', 1.0, 0.95, 0.05)) return;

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
    if (this.tryPlaySample('slide_gravel', 1.0, 0.82, 0.06)) return;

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
    if (this.tryPlaySample('shiv_whoosh', 1.32, 0.72, 0.07)) return;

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

  // 16. Collateral Railgun Fire: Deep pressurized champagne cannon + harmonic shimmer
  public playRailgunFire(): void {
    this.recordCue('railgun_fire');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(0.75, 1.15);

      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(220, t);
      sub.frequency.exponentialRampToValueAtTime(48, t + 0.24);
      subGain.gain.setValueAtTime(0.45, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(260, t + 0.24);

      sub.connect(lp);
      lp.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.26);

      const ring = this.ctx.createOscillator();
      const ringGain = this.ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(1180, t);
      ring.frequency.exponentialRampToValueAtTime(1760, t + 0.14);
      ringGain.gain.setValueAtTime(0.16, t);
      ringGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      ring.connect(ringGain);
      ringGain.connect(this.masterGain);
      ring.start(t);
      ring.stop(t + 0.23);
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
    if (this.tryPlaySample('ricochet_ping', 1.28, 0.95, 0.03)) return;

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

  // 21. Explosive Fizz Cooler Shockwave
  public playCoolerBurst(): void {
    this.recordCue('cooler_burst');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;
    this.tryPlaySample('glass_shatter', 0.96, 0.85, 0.05);

    try {
      const t = this.ctx.currentTime;
      this.synthCorkPop(0.55, 1.25);

      const noise = this.createNoiseSource(0.32);
      if (noise) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(1600, t);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.4, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        noise.connect(hp);
        hp.connect(gain);
        gain.connect(this.masterGain);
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
    if (this.tryPlaySample('glass_shatter', 1.12, 0.92, 0.05)) return;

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
    if (this.tryPlaySample('pigeon_coo', pitchMul, v, 0.1)) return;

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
}

export const audioSynth = new AudioSynth();
