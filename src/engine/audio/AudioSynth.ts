import { GameConfig } from '../../game/config/GameConfig.js';
import type { DoveDebugSnapshot } from '../../game/types/CombatTypes.js';

export type AudioDiagnostics = DoveDebugSnapshot['audio'];

const PENTATONIC_FREQS = [523.25, 659.25, 783.99, 1046.5, 1318.51] as const;
const KILL_CHORD_FREQS = [523.25, 783.99, 1046.5] as const;
const KILL_COMBO_SEMITONES = [0, 2, 4, 7, 9, 12] as const;
const MASTER_GAIN_LEVEL = 0.85;
const SPATIAL_MAX_DISTANCE = 45.0;
const SPATIAL_REF_DISTANCE = 3.5;
const KILL_CHIME_GATE_MS = 60;

export interface SpatialAudioParams {
  gain: number;
  pan: number;
}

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
  private adMuted: boolean = false;
  private tabHidden: boolean = typeof document !== 'undefined' ? document.hidden : false;
  private windowBlurred: boolean = false;
  private lifecycleBound: boolean = false;
  private masterVolume: number = 1.0;
  private unlocked: boolean = false;
  private eventsPlayed: number = 0;
  private lastCue: string | null = null;
  private lastKillChimeMs: number = -1;
  private lastKillChimeGateMs: number = -1;
  private killChimeStreak: number = 0;

  // 3D listener pose for stereo panning & distance attenuation
  private listenerX: number = 0;
  private listenerY: number = 0;
  private listenerZ: number = 0;
  private listenerYaw: number = 0;
  private hasListener: boolean = false;

  // Procedural world ambience bed
  private ambienceBuffer: AudioBuffer | null = null;
  private desiredAmbienceWorld: string | null = null;
  private ambienceWorldId: string | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceSources: AudioScheduledSourceNode[] = [];

  // Continuous Railgun charge loop
  private railgunChargeGain: GainNode | null = null;
  private railgunChargeFilter: BiquadFilterNode | null = null;
  private railgunChargeOsc: OscillatorNode | null = null;
  private railgunChargeNoise: AudioBufferSourceNode | null = null;

  // Drop-in real sample buffers (cork gun samples)
  private sampleBuffers: Map<SfxSampleKey, AudioBuffer> = new Map();
  private samplePreloadStarted: boolean = false;

  constructor() {
    this.bindLifecycleListeners();
  }

  private readonly handleVisibilityChange = (): void => {
    this.tabHidden = typeof document !== 'undefined' ? document.hidden : false;
    if (this.tabHidden) {
      this.suspendContext();
    } else {
      this.resumeContextIfAllowed();
    }
  };

  private readonly handleWindowBlur = (): void => {
    this.windowBlurred = true;
    this.suspendContext();
  };

  private readonly handleWindowFocus = (): void => {
    this.windowBlurred = false;
    this.tabHidden = typeof document !== 'undefined' ? document.hidden : false;
    this.resumeContextIfAllowed();
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleBound) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.lifecycleBound = true;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('focus', this.handleWindowFocus);
  }

  public dispose(): void {
    if (!this.lifecycleBound) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.lifecycleBound = false;
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('focus', this.handleWindowFocus);
  }

  private shouldSuspendAudio(): boolean {
    return this.adMuted || this.tabHidden || this.windowBlurred;
  }

  private isEffectivelyMuted(): boolean {
    return this.muted || this.shouldSuspendAudio();
  }

  private suspendContext(): void {
    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      try {
        const t = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(t);
        this.masterGain.gain.setValueAtTime(0, t);
      } catch {
        // Ignore automation errors in headless environments
      }
    }
    if (this.ctx && this.ctx.state === 'running') {
      this.unlocked = false;
      try {
        void this.ctx.suspend().catch(() => {
          // Ignore suspend errors in restricted environments
        });
      } catch {
        // Ignore synchronous suspend errors
      }
    }
  }

  private resumeContextIfAllowed(): void {
    if (this.shouldSuspendAudio()) {
      return;
    }
    this.syncMasterGain();
    if (this.ctx && this.ctx.state === 'suspended') {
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
  }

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
          this.isEffectivelyMuted() ? 0 : MASTER_GAIN_LEVEL * this.masterVolume,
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

    if (this.shouldSuspendAudio() && this.ctx.state === 'running') {
      this.suspendContext();
      return this.ctx;
    }

    if (allowResume && !this.shouldSuspendAudio() && this.ctx && this.ctx.state === 'suspended') {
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
    if (this.isEffectivelyMuted()) return false;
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

  private getDestination(pan: number = 0): AudioNode {
    if (
      !this.ctx ||
      !this.masterGain ||
      !Number.isFinite(pan) ||
      Math.abs(pan) <= 0.01 ||
      typeof this.ctx.createStereoPanner !== 'function'
    ) {
      return this.masterGain!;
    }
    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), this.ctx.currentTime);
    panner.connect(this.masterGain);
    return panner;
  }

  private scheduleTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    attackSec: number = 0.004,
    destination?: AudioNode
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const safeStart = Math.max(20, startFreq);
    const safeEnd = Math.max(20, endFreq);
    const safePeak = Math.max(0.002, peakGain);
    const safeDur = Math.max(0.008, duration);
    const safeAttack = Math.min(safeDur * 0.45, Math.max(0.0035, attackSec));

    osc.type = type;
    osc.frequency.setValueAtTime(safeStart, startTime);
    if (Math.abs(safeEnd - safeStart) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(safeEnd, startTime + safeDur);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(safePeak, startTime + safeAttack);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + safeDur);

    osc.connect(gain);
    gain.connect(destination ?? this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + safeDur + 0.01);
  }

  public unlock(): void {
    if (typeof document !== 'undefined') {
      this.tabHidden = document.hidden;
      if (typeof document.hasFocus === 'function' && document.hasFocus()) {
        this.windowBlurred = false;
      }
    }
    const ctx = this.initContext(true);
    if (ctx) {
      this.preloadSamples();
      if (this.desiredAmbienceWorld && !this.ambienceGain && this.canSynthesize()) {
        this.startAmbience(this.desiredAmbienceWorld);
      }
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
    jitter: number = 0.05,
    pan: number = 0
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
      gain.connect(this.getDestination(pan));
      src.start(this.ctx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  private getOrCreateAmbienceBuffer(ctx: AudioContext): AudioBuffer {
    if (this.ambienceBuffer && this.ambienceBuffer.sampleRate === ctx.sampleRate) {
      return this.ambienceBuffer;
    }
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * 2.5));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.4));
    }
    const fadeSamples = Math.min(512, Math.floor(length * 0.05));
    for (let i = 0; i < fadeSamples; i++) {
      const w = i / fadeSamples;
      data[i] = data[i] * w + data[length - 1 - i] * (1 - w);
    }
    this.ambienceBuffer = buffer;
    return buffer;
  }

  private stopAmbienceInternal(): void {
    const sources = this.ambienceSources;
    this.ambienceSources = [];
    const gain = this.ambienceGain;
    this.ambienceGain = null;
    this.ambienceWorldId = null;

    if (!this.ctx || this.ctx.state === 'closed') return;
    const t = this.ctx.currentTime;
    if (gain) {
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.linearRampToValueAtTime(0.0001, t + 0.08);
      } catch {
        // Ignore
      }
    }
    for (let i = 0; i < sources.length; i++) {
      try {
        sources[i].stop(t + 0.09);
      } catch {
        // Ignore
      }
    }
  }

  public startAmbience(worldId: string = 'venice'): void {
    const normalized =
      worldId === 'paris' || worldId === 'paris_duel'
        ? 'paris'
        : worldId === 'newyork' || worldId === 'newyork_duel'
          ? 'newyork'
          : 'venice';
    this.desiredAmbienceWorld = normalized;
    if (this.ambienceWorldId === normalized && this.ambienceGain) {
      return;
    }
    this.stopAmbienceInternal();
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) {
      return;
    }

    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const buf = this.getOrCreateAmbienceBuffer(ctx);
      const busGain = ctx.createGain();
      busGain.gain.setValueAtTime(0.0001, t);
      busGain.gain.linearRampToValueAtTime(0.032, t + 0.65);
      busGain.connect(this.masterGain);

      const startedSources: AudioScheduledSourceNode[] = [];

      // Layer 1: Subtle filtered breeze common to all arenas
      const breezeSrc = ctx.createBufferSource();
      breezeSrc.buffer = buf;
      breezeSrc.loop = true;
      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = normalized === 'newyork' ? 'bandpass' : 'lowpass';
      breezeFilter.Q.setValueAtTime(normalized === 'newyork' ? 1.2 : 0.7, t);
      breezeFilter.frequency.setValueAtTime(
        normalized === 'newyork' ? 620 : normalized === 'paris' ? 500 : 420,
        t
      );

      const breezeLfo = ctx.createOscillator();
      breezeLfo.type = 'sine';
      breezeLfo.frequency.setValueAtTime(normalized === 'newyork' ? 0.22 : 0.14, t);
      const breezeLfoGain = ctx.createGain();
      breezeLfoGain.gain.setValueAtTime(normalized === 'newyork' ? 180 : 110, t);
      breezeLfo.connect(breezeLfoGain);
      breezeLfoGain.connect(breezeFilter.frequency);

      const breezeGain = ctx.createGain();
      breezeGain.gain.setValueAtTime(normalized === 'newyork' ? 0.75 : 0.65, t);
      breezeSrc.connect(breezeFilter);
      breezeFilter.connect(breezeGain);
      breezeGain.connect(busGain);
      breezeSrc.start(t);
      breezeLfo.start(t);
      startedSources.push(breezeSrc, breezeLfo);

      // Layer 2: World-specific subtle texture (Venice canal water / Paris boulevard / NY rooftop wind)
      const detailSrc = ctx.createBufferSource();
      detailSrc.buffer = buf;
      detailSrc.loop = true;
      const detailFilter = ctx.createBiquadFilter();
      const detailGain = ctx.createGain();
      const detailLfo = ctx.createOscillator();
      const detailLfoGain = ctx.createGain();

      if (normalized === 'venice') {
        detailFilter.type = 'bandpass';
        detailFilter.frequency.setValueAtTime(780, t);
        detailFilter.Q.setValueAtTime(1.6, t);
        detailGain.gain.setValueAtTime(0.32, t);
        detailLfo.frequency.setValueAtTime(0.28, t);
        detailLfoGain.gain.setValueAtTime(0.16, t);
      } else if (normalized === 'paris') {
        detailFilter.type = 'lowpass';
        detailFilter.frequency.setValueAtTime(240, t);
        detailFilter.Q.setValueAtTime(0.8, t);
        detailGain.gain.setValueAtTime(0.38, t);
        detailLfo.frequency.setValueAtTime(0.18, t);
        detailLfoGain.gain.setValueAtTime(0.12, t);
      } else {
        detailFilter.type = 'lowpass';
        detailFilter.frequency.setValueAtTime(185, t);
        detailFilter.Q.setValueAtTime(1.0, t);
        detailGain.gain.setValueAtTime(0.45, t);
        detailLfo.frequency.setValueAtTime(0.16, t);
        detailLfoGain.gain.setValueAtTime(0.15, t);
      }

      detailLfo.type = 'sine';
      detailLfo.connect(detailLfoGain);
      detailLfoGain.connect(detailGain.gain);
      detailSrc.connect(detailFilter);
      detailFilter.connect(detailGain);
      detailGain.connect(busGain);
      detailSrc.start(t, 0.7);
      detailLfo.start(t);
      startedSources.push(detailSrc, detailLfo);

      this.ambienceGain = busGain;
      this.ambienceSources = startedSources;
      this.ambienceWorldId = normalized;
    } catch {
      // Headless-safe
    }
  }

  public stopAmbience(): void {
    this.desiredAmbienceWorld = null;
    this.stopAmbienceInternal();
  }

  private syncMasterGain(): void {
    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      try {
        const t = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(t);
        this.masterGain.gain.setTargetAtTime(
          this.isEffectivelyMuted() ? 0 : MASTER_GAIN_LEVEL * this.masterVolume,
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

  public setAdMuted(muted: boolean): void {
    const next = Boolean(muted);
    if (this.adMuted === next) {
      if (next) {
        this.suspendContext();
      }
      return;
    }
    this.adMuted = next;
    if (next) {
      this.suspendContext();
    } else {
      this.resumeContextIfAllowed();
    }
  }

  public isAdMuted(): boolean {
    return this.adMuted;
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

  public updateListener(x: number, y: number, z: number, yaw: number): void {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(yaw)
    ) {
      return;
    }
    this.listenerX = x;
    this.listenerY = y;
    this.listenerZ = z;
    this.listenerYaw = yaw;
    this.hasListener = true;
  }

  public hasListenerPose(): boolean {
    return this.hasListener;
  }

  public computeSpatial(
    pos: { x: number; y: number; z: number } | null | undefined,
    maxDistance: number = SPATIAL_MAX_DISTANCE
  ): SpatialAudioParams {
    if (
      !pos ||
      !this.hasListener ||
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y) ||
      !Number.isFinite(pos.z)
    ) {
      return { gain: 1.0, pan: 0 };
    }

    const dx = pos.x - this.listenerX;
    const dy = pos.y - this.listenerY;
    const dz = pos.z - this.listenerZ;
    const dist = Math.hypot(dx, dy, dz);
    const safeMax = Math.max(1, maxDistance);

    if (dist >= safeMax) {
      return { gain: 0, pan: 0 };
    }

    const inv = SPATIAL_REF_DISTANCE / Math.max(SPATIAL_REF_DISTANCE, dist);
    const falloffWindow = Math.max(0, 1 - Math.pow(dist / safeMax, 2));
    const gain = Math.max(0, Math.min(1, inv * falloffWindow));

    const rightX = Math.cos(this.listenerYaw);
    const rightZ = -Math.sin(this.listenerYaw);
    const denom = Math.max(0.5, dist);
    const rawPan = (dx * rightX + dz * rightZ) / denom;
    const pan = Math.max(-0.95, Math.min(0.95, rawPan));

    return { gain, pan };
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

  private synthCorkPop(pitchMul: number, volume: number, pan: number = 0): void {
    if (!this.ctx || !this.masterGain) return;
    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    const p = Number.isFinite(pitchMul) ? Math.max(0.25, Math.min(4.0, pitchMul)) : 1.0;
    const t = this.ctx.currentTime;
    const dest = this.getDestination(pan);

    // 1. Tight low-end body thump (160->65Hz, 55ms) for tactile punch
    this.scheduleTone('sine', 160 * Math.min(1.25, Math.max(0.7, p)), 65, t, 0.055, 0.48 * v, 0.004, dest);

    // 2. Low-pass filtered noise burst (air uncork thump)
    const noise = this.createNoiseSource(0.055);
    if (noise) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.8, t);
      filter.frequency.setValueAtTime(Math.max(40, 680 * p), t);
      filter.frequency.exponentialRampToValueAtTime(115, t + 0.055);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, t);
      noiseGain.gain.linearRampToValueAtTime(Math.max(0.002, 0.56 * v), t + 0.004);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(dest);
    }

    // 3. Sine pitch drop (pressurized pop transient)
    this.scheduleTone('sine', Math.max(40, 390 * p), 58, t, 0.095, 0.72 * v, 0.004, dest);
  }

  // 1. Cork Pop: Pressurized champagne uncork
  public playCorkPop(pitchMul: number = 1.0, volume: number = 1.0, pan: number = 0): void {
    this.recordCue('cork_pop');
    if (!this.canSynthesize()) return;
    if (this.tryPlaySample('cork_pop', pitchMul, volume, 0.06, pan)) return;

    try {
      this.synthCorkPop(pitchMul, volume, pan);
    } catch {
      // Headless-safe
    }
  }

  // 2. Ricochet Ping: Ascending pentatonic tones per bounce
  public playRicochet(bounceIndex: number = 0, volume: number = 1.0, pan: number = 0): void {
    this.recordCue('ricochet');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);
      const idx = Math.max(0, Math.min(PENTATONIC_FREQS.length - 1, Math.floor(bounceIndex)));
      const freq = PENTATONIC_FREQS[idx];

      // Body triangle ping + octave shimmer with soft attack
      this.scheduleTone('triangle', freq, freq * 1.04, t, 0.16, 0.42 * v, 0.004, dest);
      this.scheduleTone('sine', freq * 2, freq * 2, t, 0.1, 0.15 * v, 0.004, dest);
    } catch {
      // Headless-safe
    }
  }

  // 3. Toothpick Shiv Stab: Sharper metallic blade whoosh + crisp high transient
  public playToothpickStab(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('toothpick_stab');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);

      const noise = this.createNoiseSource(0.085);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.8, t);
        bp.frequency.setValueAtTime(3400, t);
        bp.frequency.exponentialRampToValueAtTime(850, t + 0.085);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, t);
        nGain.gain.linearRampToValueAtTime(Math.max(0.002, 0.45 * v), t + 0.004);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
      }

      // Crisp high metallic blade transients
      this.scheduleTone('triangle', 2650, 1850, t, 0.042, 0.22 * v, 0.004, dest);
      this.scheduleTone('sine', 3980, 2750, t, 0.036, 0.14 * v, 0.004, dest);

      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1150, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.07);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4200, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(Math.max(0.002, 0.25 * v), t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.085);
    } catch {
      // Headless-safe
    }
  }

  // 4. GW2 Kill Chime: Juicy pop + warm celebratory harmonic chord (60ms priority gate)
  public playKillChime(isBankShot: boolean = false, comboCount?: number): void {
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) {
      this.recordCue('kill_chime');
      return;
    }

    try {
      const t = this.ctx.currentTime;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : t * 1000;

      // 60ms priority gate: prevent stacking 5 piercing chords on a multi-kill frame
      if (this.lastKillChimeGateMs >= 0 && nowMs - this.lastKillChimeGateMs < KILL_CHIME_GATE_MS) {
        return;
      }
      this.lastKillChimeGateMs = nowMs;
      this.recordCue('kill_chime');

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
      const pitchRatio = Math.min(1.5, Math.pow(2, KILL_COMBO_SEMITONES[stepIdx] / 12));

      // Internal synthCorkPop avoids double-counting eventsPlayed or overwriting lastCue
      this.synthCorkPop((isBankShot ? 1.42 : 1.32) * Math.min(1.3, pitchRatio), 0.78);

      // Gentle lowpass bus keeps chord warm & punchy without piercing 2-4kHz spikes
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, t);
      lp.connect(this.masterGain);

      for (let idx = 0; idx < KILL_CHORD_FREQS.length; idx++) {
        const freq = KILL_CHORD_FREQS[idx] * pitchRatio;
        const oscType: OscillatorType = idx === 0 ? 'triangle' : 'sine';
        this.scheduleTone(oscType, freq, freq, t, 0.52, 0.24 / (idx + 1), 0.005, lp);
      }

      if (isBankShot) {
        // Delayed celebratory harmonic flourish for trick-shot bank kills
        this.scheduleTone('triangle', 783.99 * pitchRatio, 783.99 * pitchRatio, t + 0.048, 0.45, 0.16, 0.005, lp);
        this.scheduleTone('sine', 1318.51 * pitchRatio, 1318.51 * pitchRatio, t + 0.095, 0.45, 0.13, 0.005, lp);
      }
    } catch {
      // Headless-safe
    }
  }

  // 5. Feather Armor Break: Alarmed pigeon squawk + flutter burst
  public playFeatherBreak(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('feather_break');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);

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

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(Math.max(0.002, 0.35 * v), t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(dest);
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
        nGain.gain.setValueAtTime(0.0001, t);
        nGain.gain.linearRampToValueAtTime(Math.max(0.002, 0.3 * v), t + 0.004);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

        noise.connect(nBp);
        nBp.connect(nGain);
        nGain.connect(dest);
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
  public playFlap(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('flap');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);

      const noise = this.createNoiseSource(0.12);
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.0, t);
        bp.frequency.setValueAtTime(750, t);
        bp.frequency.exponentialRampToValueAtTime(320, t + 0.12);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.001, t);
        nGain.gain.linearRampToValueAtTime(0.38 * v, t + 0.025);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
      }

      this.scheduleTone('sine', 280, 180, t, 0.085, 0.14 * v, 0.004, dest);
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

  // 10. Popgun Cork Reload Click & Bottle-Seat Pop
  public playReload(): void {
    this.recordCue('reload');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.scheduleTone('triangle', 520, 780, t, 0.035, 0.22, 0.004);
      this.scheduleTone('sine', 240, 480, t + 0.045, 0.055, 0.3, 0.004);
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

  // 19. Enforcer Tin-Can Helmet CLANG (bandpass/lowpass filtered square partials + soft attack)
  public playArmorClang(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('armor_clang');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1550, t);
      bp.frequency.exponentialRampToValueAtTime(980, t + 0.15);
      bp.Q.setValueAtTime(1.15, t);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600, t);
      lp.frequency.exponentialRampToValueAtTime(1350, t + 0.15);

      bp.connect(lp);
      lp.connect(dest);

      const freqs = [920, 1460, 2180];
      for (let i = 0; i < freqs.length; i++) {
        this.scheduleTone(
          'square',
          freqs[i],
          freqs[i] * 0.92,
          t,
          0.15,
          (0.14 * v) / (i + 1),
          0.004,
          bp
        );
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
        this.scheduleTone('triangle', freqs[i], freqs[i], t, 0.26, 0.24 / (i + 1), 0.004);
      }
    } catch {
      // Headless-safe
    }
  }

  // 21. Explosive Fizz Cooler Shockwave: Low-end boom + pressurized soda hiss + staggered fizzy crackles
  public playCoolerBurst(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('cooler_burst');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);
      this.synthCorkPop(0.55, 0.9 * v, pan);

      // Punchy low-end boom
      this.scheduleTone('sine', 125, 30, t, 0.35, 0.66 * v, 0.004, dest);
      this.scheduleTone('triangle', 180, 42, t, 0.24, 0.3 * v, 0.004, dest);

      // Pressurized soda hiss
      const hiss = this.createNoiseSource(0.42);
      if (hiss) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(1250, t);
        hp.frequency.exponentialRampToValueAtTime(2400, t + 0.38);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.38 * v, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        hiss.connect(hp);
        hp.connect(gain);
        gain.connect(dest);
      }

      // Staggered fizzy crackle pops
      const crackleOffsets = [0.04, 0.095, 0.16, 0.23];
      const crackleFreqs = [1380, 1080, 1560, 920];
      for (let i = 0; i < crackleOffsets.length; i++) {
        const start = t + crackleOffsets[i];
        const amp = (0.22 - i * 0.035) * v;
        this.scheduleTone('triangle', crackleFreqs[i], crackleFreqs[i] * 0.42, start, 0.032, amp, 0.004, dest);

        const tick = this.createNoiseSource(0.03, start);
        if (tick) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.setValueAtTime(2.0, start);
          bp.frequency.setValueAtTime(2600 + i * 350, start);
          const tGain = this.ctx.createGain();
          tGain.gain.setValueAtTime(0.0001, start);
          tGain.gain.linearRampToValueAtTime(Math.max(0.002, amp * 0.9), start + 0.0035);
          tGain.gain.exponentialRampToValueAtTime(0.001, start + 0.03);
          tick.connect(bp);
          bp.connect(tGain);
          tGain.connect(dest);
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
  public playBottleShake(volume: number = 0.65, pan: number = 0): void {
    this.recordCue('bottle_shake');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);
      for (let i = 0; i < 3; i++) {
        const start = t + i * 0.07;
        const noise = this.createNoiseSource(0.045, start);
        if (!noise) continue;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2800 + i * 400, start);
        bp.Q.setValueAtTime(2.5, start);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.22 * v, start + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.045);
        noise.connect(bp);
        bp.connect(gain);
        gain.connect(dest);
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
  public playIceShatter(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('ice_shatter');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);

      const noise = this.createNoiseSource(0.2);
      if (noise) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2800, t);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.42 * v, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

        noise.connect(hp);
        hp.connect(gain);
        gain.connect(dest);
      }

      const shardFreqs = [2480, 3320, 4180, 1920];
      for (let i = 0; i < shardFreqs.length; i++) {
        const start = t + i * 0.022;
        this.scheduleTone(
          i % 2 === 0 ? 'triangle' : 'sine',
          shardFreqs[i],
          shardFreqs[i] * 0.72,
          start,
          0.15,
          (0.2 * v) / (1 + i * 0.2),
          0.004,
          dest
        );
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
  // 38. Expressive Pigeon Coo / Alert Trill
  public playPigeonCoo(pitchMul: number = 1.0, volume: number = 0.65, pan: number = 0): void {
    this.recordCue('pigeon_coo');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;
    const v = this.clampVolume(volume);
    if (v <= 0.004) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);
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

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.24 * v, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);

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

  // 47. Spatial Sniper Scope Lock Chirp
  public playSniperLock(volume: number = 1.0, pan: number = 0): void {
    this.recordCue('sniper_lock');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);
      this.scheduleTone('triangle', 1760, 2349.32, t, 0.055, 0.18 * v, 0.004, dest);
      this.scheduleTone('sine', 2637.02, 2637.02, t + 0.04, 0.075, 0.14 * v, 0.004, dest);
    } catch {
      // Headless-safe
    }
  }

  // 48. Crisp Soft Sneaker-Patter Footstep (and wet Venice canal water splash!)
  public playFootstep(isRush: boolean = false, inWater: boolean = false): void {
    this.recordCue(inWater ? 'footstep_water' : 'footstep');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const pitchJitter = 0.92 + Math.random() * 0.18;
      const rushGain = isRush ? 1.25 : 1.0;

      if (inWater) {
        const splash = this.createNoiseSource(0.13, t);
        if (splash) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.setValueAtTime(0.95, t);
          bp.frequency.setValueAtTime(1650 * pitchJitter, t);
          bp.frequency.exponentialRampToValueAtTime(680, t + 0.13);
          const sGain = this.ctx.createGain();
          sGain.gain.setValueAtTime(0.0001, t);
          sGain.gain.linearRampToValueAtTime(0.16 * rushGain, t + 0.006);
          sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
          splash.connect(bp);
          bp.connect(sGain);
          sGain.connect(this.masterGain);
        }
        const droplet = this.createNoiseSource(0.08, t + 0.02);
        if (droplet) {
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(2700, t + 0.02);
          const dGain = this.ctx.createGain();
          dGain.gain.setValueAtTime(0.0001, t + 0.02);
          dGain.gain.linearRampToValueAtTime(0.085 * rushGain, t + 0.026);
          dGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
          droplet.connect(hp);
          hp.connect(dGain);
          dGain.connect(this.masterGain);
        }
        this.scheduleTone('sine', 420 * pitchJitter, 760 * pitchJitter, t + 0.01, 0.045, 0.045 * rushGain, 0.004);
      } else {
        const patter = this.createNoiseSource(0.04, t);
        if (patter) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.setValueAtTime(1.2, t);
          bp.frequency.setValueAtTime(1100 * pitchJitter, t);
          bp.frequency.exponentialRampToValueAtTime(580, t + 0.04);
          const pGain = this.ctx.createGain();
          pGain.gain.setValueAtTime(0.0001, t);
          pGain.gain.linearRampToValueAtTime(0.08 * rushGain, t + 0.004);
          pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
          patter.connect(bp);
          bp.connect(pGain);
          pGain.connect(this.masterGain);
        }
        this.scheduleTone('sine', 128 * pitchJitter, 58, t, 0.038, 0.065 * rushGain, 0.004);
      }
    } catch {
      // Headless-safe
    }
  }

  // 49. Rising Fizzy Railgun Charge Loop & Ready Dings
  public startRailgunCharge(): void {
    if (this.railgunChargeGain) return;
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const buf = this.getOrCreateAmbienceBuffer(ctx);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.04);
      gain.connect(this.masterGain);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.0, t);
      filter.frequency.setValueAtTime(900, t);

      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      noise.connect(filter);
      filter.connect(gain);
      noise.start(t);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      oscGain.gain.setValueAtTime(0.42, t);
      osc.connect(oscGain);
      oscGain.connect(gain);
      osc.start(t);

      this.railgunChargeGain = gain;
      this.railgunChargeFilter = filter;
      this.railgunChargeOsc = osc;
      this.railgunChargeNoise = noise;
    } catch {
      // Headless-safe
    }
  }

  public updateRailgunCharge(charge: number): void {
    if (!this.canSynthesize() || !this.ctx) return;
    if (!this.railgunChargeGain) {
      this.startRailgunCharge();
    }
    if (!this.railgunChargeGain || !this.railgunChargeFilter || !this.railgunChargeOsc) return;

    try {
      const t = this.ctx.currentTime;
      const c = Number.isFinite(charge) ? Math.max(0, Math.min(1, charge)) : 0;
      this.railgunChargeFilter.frequency.setTargetAtTime(900 + c * 2700, t, 0.025);
      this.railgunChargeOsc.frequency.setTargetAtTime(240 + c * 520, t, 0.025);
      this.railgunChargeGain.gain.setTargetAtTime(0.055 + c * 0.085, t, 0.025);
    } catch {
      // Headless-safe
    }
  }

  public stopRailgunCharge(): void {
    const gain = this.railgunChargeGain;
    const osc = this.railgunChargeOsc;
    const noise = this.railgunChargeNoise;
    this.railgunChargeGain = null;
    this.railgunChargeFilter = null;
    this.railgunChargeOsc = null;
    this.railgunChargeNoise = null;

    if (!this.ctx || this.ctx.state === 'closed') return;
    const t = this.ctx.currentTime;
    try {
      if (gain) {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.linearRampToValueAtTime(0.0001, t + 0.03);
      }
      osc?.stop(t + 0.04);
      noise?.stop(t + 0.04);
    } catch {
      // Ignore
    }
  }

  public playRailgunReady(isFull: boolean = false): void {
    this.recordCue(isFull ? 'railgun_full' : 'railgun_ready');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      if (isFull) {
        this.scheduleTone('triangle', 1567.98, 1567.98, t, 0.13, 0.13, 0.004);
        this.scheduleTone('sine', 2349.32, 2349.32, t + 0.02, 0.14, 0.1, 0.004);
      } else {
        this.scheduleTone('sine', 1174.66, 1244.51, t, 0.09, 0.1, 0.004);
      }
    } catch {
      // Headless-safe
    }
  }

  // 50. Dry-Fire / Low-Fizz Trigger Click
  public playDryFire(): void {
    this.recordCue('dry_fire');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.scheduleTone('triangle', 680, 280, t, 0.032, 0.16, 0.0035);
      const click = this.createNoiseSource(0.022, t);
      if (click) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.2, t);
        bp.frequency.setValueAtTime(2200, t);
        const cGain = this.ctx.createGain();
        cGain.gain.setValueAtTime(0.0001, t);
        cGain.gain.linearRampToValueAtTime(0.14, t + 0.0035);
        cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
        click.connect(bp);
        bp.connect(cGain);
        cGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 51. Subtle UI Button Click
  public playUiClick(): void {
    this.recordCue('ui_click');
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      this.scheduleTone('triangle', 920, 640, t, 0.028, 0.11, 0.0035);
      const tick = this.createNoiseSource(0.014, t);
      if (tick) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.0, t);
        bp.frequency.setValueAtTime(2600, t);
        const tGain = this.ctx.createGain();
        tGain.gain.setValueAtTime(0.0001, t);
        tGain.gain.linearRampToValueAtTime(0.07, t + 0.0035);
        tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.014);
        tick.connect(bp);
        bp.connect(tGain);
        tGain.connect(this.masterGain);
      }
    } catch {
      // Headless-safe
    }
  }

  // 52. Spatial Boss Telegraph Cues
  public playBossTelegraph(
    kind: 'frost' | 'inhale' | 'prism' | 'divine' | 'dash' | 'phase2',
    volume: number = 1.0,
    pan: number = 0
  ): void {
    this.recordCue(`boss_${kind}`);
    if (!this.canSynthesize() || !this.ctx || !this.masterGain) return;

    const v = this.clampVolume(volume);
    if (v <= 0.002) return;

    try {
      const t = this.ctx.currentTime;
      const dest = this.getDestination(pan);

      if (kind === 'frost') {
        this.scheduleTone('triangle', 1480, 2240, t, 0.24, 0.18 * v, 0.01, dest);
        this.scheduleTone('sine', 2960, 2080, t + 0.04, 0.22, 0.12 * v, 0.008, dest);
      } else if (kind === 'inhale') {
        this.scheduleTone('sine', 120, 340, t, 0.32, 0.26 * v, 0.02, dest);
        const hiss = this.createNoiseSource(0.28, t);
        if (hiss) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.setValueAtTime(2.0, t);
          bp.frequency.setValueAtTime(650, t);
          bp.frequency.exponentialRampToValueAtTime(1900, t + 0.28);
          const hGain = this.ctx.createGain();
          hGain.gain.setValueAtTime(0.0001, t);
          hGain.gain.linearRampToValueAtTime(0.2 * v, t + 0.06);
          hGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
          hiss.connect(bp);
          bp.connect(hGain);
          hGain.connect(dest);
        }
      } else if (kind === 'prism') {
        this.scheduleTone('triangle', 1174.66, 1760, t, 0.18, 0.18 * v, 0.008, dest);
        this.scheduleTone('sine', 1567.98, 2349.32, t + 0.045, 0.18, 0.14 * v, 0.008, dest);
      } else if (kind === 'divine') {
        this.scheduleTone('triangle', 587.33, 880, t, 0.26, 0.22 * v, 0.01, dest);
        this.scheduleTone('sine', 1174.66, 1760, t + 0.03, 0.26, 0.15 * v, 0.01, dest);
      } else if (kind === 'dash') {
        const whoosh = this.createNoiseSource(0.16, t);
        if (whoosh) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.setValueAtTime(1.5, t);
          bp.frequency.setValueAtTime(1800, t);
          bp.frequency.exponentialRampToValueAtTime(480, t + 0.16);
          const wGain = this.ctx.createGain();
          wGain.gain.setValueAtTime(0.0001, t);
          wGain.gain.linearRampToValueAtTime(0.24 * v, t + 0.015);
          wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          whoosh.connect(bp);
          bp.connect(wGain);
          wGain.connect(dest);
        }
        this.scheduleTone('triangle', 460, 210, t, 0.12, 0.15 * v, 0.005, dest);
      } else {
        this.scheduleTone('sine', 140, 52, t, 0.35, 0.34 * v, 0.01, dest);
        this.scheduleTone('triangle', 330, 660, t, 0.28, 0.18 * v, 0.015, dest);
      }
    } catch {
      // Headless-safe
    }
  }
}

export const audioSynth = new AudioSynth();
