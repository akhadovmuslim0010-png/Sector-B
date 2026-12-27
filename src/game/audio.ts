import { computeAirAbsorptionCutoff, computeSpatialGain } from './rules';
import type { SurfaceType, WeaponId } from './types';

interface SpatialEmitter {
  panner: PannerNode;
  gain: GainNode;
  filter: BiquadFilterNode;
  source: AudioBufferSourceNode;
  x: number;
  y: number;
  z: number;
}

/**
 * Realistic 3D HRTF Spatial Web Audio Engine for tactical FPS combat.
 * Features:
 * - Real-time AudioListener sync to Three.js camera position, forward, and up vectors
 * - Synthesized stereo urban canyon Impulse Response ConvolverNode reverb (building slapbacks + air tail)
 * - HRTF 3D PannerNodes with inverse-distance rolloff and air-absorption low-pass filtering
 * - Distinct real-life recorded acoustic gunshot signatures (M4A1-X 5.56 NATO, M870 12-gauge + twin pump rack, Glock 18 9x19mm Auto)
 * - Real-life weapon reload, mag-out/in, slide-rack, shotgun shell/pump, dry-fire, frag, and supersonic bullet flyby samples
 * - Supersonic bullet flyby Doppler whiz, physical shell bounces, surface-aware footsteps (water/concrete/asphalt)
 * - Jump/land/crouch/ADS/reload foley tailored per weapon, 3D burning fire beds, explosions with ear-ringing, low-HP heartbeat
 */
const REAL_AUDIO_PATHS: Record<string, string> = {
  m4a1_fire: '/assets/audio/m4a1_fire.mp3',
  m4a1_fire_dist: '/assets/audio/m4a1_fire_dist.mp3',
  m4a1_mag_out: '/assets/audio/m4a1_mag_out.mp3',
  m4a1_mag_in: '/assets/audio/m4a1_mag_in.mp3',
  m4a1_bolt: '/assets/audio/m4a1_bolt.mp3',
  m4a1_switch: '/assets/audio/m4a1_switch.mp3',
  m870_fire: '/assets/audio/m870_fire.mp3',
  m870_pump: '/assets/audio/m870_pump.mp3',
  m870_reload: '/assets/audio/m870_reload.mp3',
  m870_switch: '/assets/audio/m870_switch.mp3',
  g18_fire: '/assets/audio/g18_fire.mp3',
  g18_fire2: '/assets/audio/g18_fire2.mp3',
  g18_mag_out: '/assets/audio/g18_mag_out.mp3',
  g18_mag_in: '/assets/audio/g18_mag_in.mp3',
  g18_slide_back: '/assets/audio/g18_slide_back.mp3',
  g18_slide_fwd: '/assets/audio/g18_slide_fwd.mp3',
  dry_fire: '/assets/audio/dry_fire.mp3',
  frag_boom: '/assets/audio/frag_boom.mp3',
  whiz_1: '/assets/audio/whiz_1.mp3',
  whiz_2: '/assets/audio/whiz_2.mp3',
};

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private echoSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crackleBuffer: AudioBuffer | null = null;
  private samples = new Map<string, AudioBuffer>();
  private samplesLoading = false;
  private g18ShotToggle = false;
  private ambientGain: GainNode | null = null;
  private fireEmitters: SpatialEmitter[] = [];
  private pendingFireSpots: ReadonlyArray<{ x: number; y: number; z: number; scale: number }> = [];
  private muted = false;
  private initialized = false;
  private lastStepTime = 0;
  private lastHeartbeatTime = 0;
  private lastWhizTime = 0;
  private lastBreathTime = 0;
  private listenerPos = { x: 0, y: 1.66, z: 21.8 };
  private stepToggle = false;
  private sprintFatigue = 0;

  public unlock(): void {
    const activation =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation
        : undefined;
    if (activation && activation.hasBeenActive === false) {
      return;
    }
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          if (this.pendingFireSpots.length > 0 && this.fireEmitters.length === 0) {
            this.attachFireSources(this.pendingFireSpots);
          }
        }).catch(() => {});
      } else if (this.pendingFireSpots.length > 0 && this.fireEmitters.length === 0) {
        this.attachFireSources(this.pendingFireSpots);
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master brickwall-gentle dynamics compressor so explosions & gunfire stay punchy without clipping
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -9;
      comp.knee.value = 16;
      comp.ratio.value = 7.5;
      comp.attack.value = 0.0025;
      comp.release.value = 0.14;
      comp.connect(ctx.destination);

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.78;
      master.connect(comp);
      this.masterGain = master;

      // Synthesize realistic stereo urban canyon convolution impulse response
      const convolver = ctx.createConvolver();
      convolver.buffer = this.createUrbanCanyonIR(ctx);
      const reverbReturn = ctx.createGain();
      reverbReturn.gain.value = 0.42;
      const reverbHp = ctx.createBiquadFilter();
      reverbHp.type = 'highpass';
      reverbHp.frequency.value = 180;
      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 1.0;
      reverbSend.connect(convolver);
      convolver.connect(reverbHp);
      reverbHp.connect(reverbReturn);
      reverbReturn.connect(master);
      this.reverbSend = reverbSend;

      // Distinct building-wall slapback echo bus for distant canyon reflections
      const echoSend = ctx.createGain();
      echoSend.gain.value = 0.28;
      const delayL = ctx.createDelay(0.8);
      delayL.delayTime.value = 0.165;
      const delayR = ctx.createDelay(0.8);
      delayR.delayTime.value = 0.275;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      const fb = ctx.createGain();
      fb.gain.value = 0.34;
      const panL = ctx.createStereoPanner();
      panL.pan.value = -0.58;
      const panR = ctx.createStereoPanner();
      panR.pan.value = 0.58;

      echoSend.connect(delayL);
      delayL.connect(lp);
      lp.connect(panL);
      panL.connect(master);
      lp.connect(delayR);
      delayR.connect(fb);
      fb.connect(lp);
      delayR.connect(panR);
      panR.connect(master);
      this.echoSend = echoSend;

      // Pre-generate 2.5s white noise buffer (zero GC during firefights)
      const sr = ctx.sampleRate;
      const buf = ctx.createBuffer(1, Math.floor(sr * 2.5), sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Pre-generate 3.0s organic fire crackle buffer with sparse hot pop transients
      const cBuf = ctx.createBuffer(1, Math.floor(sr * 3.0), sr);
      const cData = cBuf.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < cData.length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.04 * white) / 1.04;
        const pop = Math.random() < 0.0022 ? (Math.random() * 2 - 1) * 1.45 : 0;
        cData[i] = brown * 1.6 + pop * 0.65;
      }
      this.crackleBuffer = cBuf;

      this.startAmbience();
      this.initialized = true;
      void this.preloadRealSamples();
      if (this.pendingFireSpots.length > 0) {
        this.attachFireSources(this.pendingFireSpots);
      }
    } catch {
      // Audio unavailable in restricted sandbox
    }
  }

  private async preloadRealSamples(): Promise<void> {
    if (this.samplesLoading || !this.ctx) return;
    this.samplesLoading = true;
    const ctx = this.ctx;
    const entries = Object.entries(REAL_AUDIO_PATHS);
    let idx = 0;

    const worker = async () => {
      while (idx < entries.length) {
        const cur = entries[idx++];
        if (!cur) break;
        const [key, url] = cur;
        for (let attempt = 0; attempt <= 2; attempt++) {
          try {
            const res = await fetch(url);
            if (res.status === 429 && attempt < 2) {
              await new Promise((r) => setTimeout(r, 450 * (attempt + 1) + Math.random() * 200));
              continue;
            }
            if (!res.ok) break;
            const arr = await res.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arr);
            this.samples.set(key, decoded);
            break;
          } catch {
            // Keep synth fallback silently if offline or audio blocked
            break;
          }
        }
      }
    };

    await Promise.all([worker(), worker()]);
  }

  private playBufferSample(
    key: string,
    opts: {
      dest?: AudioNode;
      when?: number;
      volume?: number;
      rate?: number;
      pan?: number;
      reverbWeight?: number;
      echoWeight?: number;
    } = {}
  ): boolean {
    if (!this.ctx || !this.masterGain) return false;
    const buf = this.samples.get(key);
    if (!buf) return false;

    const ctx = this.ctx;
    const when = opts.when ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;

    const gain = ctx.createGain();
    gain.gain.value = opts.volume ?? 1;
    src.connect(gain);

    const dest = opts.dest ?? this.masterGain;
    if (!opts.dest && opts.pan && opts.pan !== 0 && ctx.createStereoPanner) {
      const sp = ctx.createStereoPanner();
      sp.pan.value = opts.pan;
      gain.connect(sp);
      sp.connect(dest);
    } else {
      gain.connect(dest);
    }

    if (opts.reverbWeight && this.reverbSend) {
      const rs = ctx.createGain();
      rs.gain.value = opts.reverbWeight;
      gain.connect(rs);
      rs.connect(this.reverbSend);
    }
    if (opts.echoWeight && this.echoSend) {
      const es = ctx.createGain();
      es.gain.value = opts.echoWeight;
      gain.connect(es);
      es.connect(this.echoSend);
    }

    src.start(when);
    return true;
  }

  /**
   * Build stereo Impulse Response mimicking a ruined city avenue flanked by concrete facades.
   */
  private createUrbanCanyonIR(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 1.65;
    const length = Math.floor(sr * duration);
    const ir = ctx.createBuffer(2, length, sr);

    const earlyTaps = [
      { t: 0.028, gL: 0.55, gR: 0.18 },
      { t: 0.052, gL: 0.22, gR: 0.48 },
      { t: 0.089, gL: 0.36, gR: 0.15 },
      { t: 0.132, gL: 0.14, gR: 0.32 },
      { t: 0.194, gL: 0.24, gR: 0.19 },
      { t: 0.258, gL: 0.11, gR: 0.21 },
    ];

    const left = ir.getChannelData(0);
    const right = ir.getChannelData(1);

    for (const tap of earlyTaps) {
      const idx = Math.floor(tap.t * sr);
      if (idx < length) {
        left[idx] += tap.gL;
        right[idx] += tap.gR;
      }
    }

    // Diffuse stereo exponential tail with subtle high-frequency air damping
    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.75) * 0.28;
      const nL = (Math.random() * 2 - 1) * env;
      const nR = (Math.random() * 2 - 1) * env;
      const damp = 0.22 + (1 - t) * 0.48;
      lpL = lpL + damp * (nL - lpL);
      lpR = lpR + damp * (nR - lpR);
      left[i] += lpL;
      right[i] += lpR;
    }

    return ir;
  }

  private startAmbience(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;

    // Gentle sunlit canyon wind bed
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 185;
    filter.Q.value = 0.55;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 65;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const gain = ctx.createGain();
    gain.gain.value = 0.052;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.ambientGain = gain;
  }

  /**
   * Anchor persistent 3D spatial crackle beds to the closest burning fires in the street.
   */
  public setFireSources(spots: ReadonlyArray<{ x: number; y: number; z: number; scale: number }>): void {
    this.pendingFireSpots = spots;
    if (!this.ctx || !this.masterGain || !this.crackleBuffer || this.ctx.state !== 'running') return;
    if (this.fireEmitters.length > 0) return;
    this.attachFireSources(spots);
  }

  private attachFireSources(spots: ReadonlyArray<{ x: number; y: number; z: number; scale: number }>): void {
    if (!this.ctx || !this.masterGain || !this.crackleBuffer) return;
    if (this.fireEmitters.length > 0) return;

    const chosen = spots.slice(0, 4);
    for (const s of chosen) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.crackleBuffer;
      src.loop = true;
      src.playbackRate.value = 0.92 + Math.random() * 0.18;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620 + Math.random() * 280;
      filter.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = 0.13 * Math.min(1.4, s.scale);

      const panner = this.createPanner3D(s.x, s.y + 0.5, s.z, 2.2, 24, 1.35);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.masterGain);
      src.start(Math.random() * 2.0);
      this.fireEmitters.push({ panner, gain, filter, source: src, x: s.x, y: s.y, z: s.z });
    }
  }

  /**
   * Keep the Web Audio 3D HRTF listener synchronized with the Three.js camera every frame.
   */
  public updateListener(
    px: number,
    py: number,
    pz: number,
    fx: number,
    fy: number,
    fz: number,
    ux: number,
    uy: number,
    uz: number
  ): void {
    this.listenerPos.x = px;
    this.listenerPos.y = py;
    this.listenerPos.z = pz;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if ('positionX' in l && l.positionX) {
      l.positionX.setTargetAtTime(px, t, 0.015);
      l.positionY.setTargetAtTime(py, t, 0.015);
      l.positionZ.setTargetAtTime(pz, t, 0.015);
      l.forwardX.setTargetAtTime(fx, t, 0.015);
      l.forwardY.setTargetAtTime(fy, t, 0.015);
      l.forwardZ.setTargetAtTime(fz, t, 0.015);
      l.upX.setTargetAtTime(ux, t, 0.015);
      l.upY.setTargetAtTime(uy, t, 0.015);
      l.upZ.setTargetAtTime(uz, t, 0.015);
    } else {
      const legacy = l as unknown as {
        setPosition?: (x: number, y: number, z: number) => void;
        setOrientation?: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
      };
      legacy.setPosition?.(px, py, pz);
      legacy.setOrientation?.(fx, fy, fz, ux, uy, uz);
    }
  }

  private createPanner3D(
    x: number,
    y: number,
    z: number,
    refDist = 3.5,
    maxDist = 90,
    rolloff = 1.15
  ): PannerNode {
    const panner = this.ctx!.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDist;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = rolloff;
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
    return panner;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.78, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setPaused(paused: boolean): void {
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(paused ? 0.008 : 0.052, this.ctx.currentTime, 0.08);
    }
    for (const fe of this.fireEmitters) {
      if (this.ctx) {
        fe.gain.gain.setTargetAtTime(paused ? 0.01 : 0.13, this.ctx.currentTime, 0.08);
      }
    }
  }

  /**
   * Update continuous breathing & low-HP heartbeat ambience from simulation state.
   */
  public updateVitalAudio(dt: number, hpRatio: number, sprinting: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Sprint exertion fatigue & breath cadence
    if (sprinting) {
      this.sprintFatigue = Math.min(1, this.sprintFatigue + dt * 0.25);
    } else {
      this.sprintFatigue = Math.max(0, this.sprintFatigue - dt * 0.18);
    }
    if (this.sprintFatigue > 0.45 && now - this.lastBreathTime > 1.25 - this.sprintFatigue * 0.35) {
      this.lastBreathTime = now;
      this.playBreath(this.sprintFatigue);
    }

    // Subtle dramatic low-HP heartbeat pulse below 35% health
    if (hpRatio > 0 && hpRatio < 0.35) {
      const interval = 0.56 + hpRatio * 1.1;
      if (now - this.lastHeartbeatTime >= interval) {
        this.lastHeartbeatTime = now;
        this.playHeartbeat(1 - hpRatio / 0.35);
      }
    }
  }

  private playBreath(intensity: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(520, t);
    f.frequency.exponentialRampToValueAtTime(340, t + 0.32);
    f.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.045 * intensity, t + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.6, 0.38);
  }

  private playHeartbeat(severity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const beat = (offset: number, vol: number, pitch: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch, t + offset);
      osc.frequency.exponentialRampToValueAtTime(30, t + offset + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t + offset);
      g.gain.linearRampToValueAtTime(vol * (0.14 + severity * 0.22), t + offset + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.16);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t + offset);
      osc.stop(t + offset + 0.18);
    };
    beat(0, 1.0, 66);
    beat(0.18, 0.65, 58);
  }

  /**
   * Play realistic multi-layered 3D spatialized gunshot.
   * For player fire, anchors directly in front-right near camera with stereo canyon reverb.
   * For AI fire, anchors in world 3D space at (wx, wy, wz) with HRTF panning & air absorption.
   */
  public playGunshot(
    weaponId: WeaponId,
    distance = 0,
    isPlayer = true,
    worldPos?: { x: number; y: number; z: number },
    opts?: { suppressed?: boolean; soundScale?: number }
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const suppressed = Boolean(opts?.suppressed);
    const soundScale = opts?.soundScale ?? 1.0;
    const dist = worldPos
      ? Math.hypot(
          worldPos.x - this.listenerPos.x,
          worldPos.y - this.listenerPos.y,
          worldPos.z - this.listenerPos.z
        )
      : distance;
    const att =
      (isPlayer ? 1.0 : Math.max(0.1, Math.min(0.68, computeSpatialGain(dist, 4.0, suppressed ? 38 : 82)))) *
      Math.max(0.28, Math.min(1.2, soundScale));
    const pitchJitter = 0.93 + Math.random() * 0.14;

    // Route output through HRTF 3D panner for remote shots, or stereo direct for player shots
    let dest: AudioNode = this.masterGain;
    let reverbNode: GainNode | null = null;
    if (suppressed) {
      const supFilter = ctx.createBiquadFilter();
      supFilter.type = 'lowpass';
      supFilter.frequency.value = weaponId === 'm870' ? 1150 : weaponId === 'g18' ? 1650 : 1420;
      supFilter.Q.value = 1.4;
      supFilter.connect(this.masterGain);
      dest = supFilter;
    }
    if (!isPlayer && worldPos) {
      const panner = this.createPanner3D(worldPos.x, worldPos.y, worldPos.z, 3.8, suppressed ? 38 : 86, 1.1);
      const airLp = ctx.createBiquadFilter();
      airLp.type = 'lowpass';
      airLp.frequency.value = Math.min(computeAirAbsorptionCutoff(dist), suppressed ? 1400 : 18000);
      panner.connect(airLp);
      airLp.connect(this.masterGain);
      dest = panner;
      if (this.reverbSend && !suppressed) {
        reverbNode = ctx.createGain();
        reverbNode.gain.value = Math.min(0.55, 0.18 + dist * 0.012);
        airLp.connect(reverbNode);
        reverbNode.connect(this.reverbSend);
      }
    }

    // Play authentic recorded outdoor / studio firearm audio buffers first!
    const sampleRate =
      (weaponId === 'g18' ? 1.02 : 0.98) +
      (suppressed ? 0.09 : 0) +
      (Math.random() - 0.5) * 0.07;
    let playedReal = false;
    if (weaponId === 'm4a1x') {
      const key = !isPlayer && dist > 16 ? 'm4a1_fire_dist' : 'm4a1_fire';
      playedReal = this.playBufferSample(key, {
        dest,
        volume: 0.92 * att,
        rate: sampleRate,
        reverbWeight: isPlayer && !suppressed ? 0.34 : 0.04,
        echoWeight: isPlayer && !suppressed ? 0.24 : dist < 34 && !suppressed ? att * 0.35 : 0,
      });
    } else if (weaponId === 'm870') {
      playedReal = this.playBufferSample('m870_fire', {
        dest,
        volume: 1.05 * att,
        rate: sampleRate,
        reverbWeight: isPlayer && !suppressed ? 0.48 : 0.06,
        echoWeight: isPlayer && !suppressed ? 0.3 : dist < 38 && !suppressed ? att * 0.4 : 0,
      });
      if (isPlayer) {
        this.playBufferSample('m870_pump', {
          when: now + 0.31,
          volume: 0.65,
          rate: 0.98 + Math.random() * 0.05,
          pan: 0.12,
        });
      }
    } else {
      // Glock 18 (9x19mm Auto): layer punchy close Glock shot with subtle outdoor 9mm crack
      this.g18ShotToggle = !this.g18ShotToggle;
      const p1 = this.playBufferSample('g18_fire', {
        dest,
        volume: 0.88 * att,
        rate: sampleRate + (this.g18ShotToggle ? 0.015 : -0.015),
        reverbWeight: isPlayer && !suppressed ? 0.24 : 0.04,
        echoWeight: isPlayer && !suppressed ? 0.16 : dist < 28 && !suppressed ? att * 0.25 : 0,
      });
      const p2 = this.playBufferSample('g18_fire2', {
        dest,
        volume: 0.42 * att,
        rate: sampleRate * 1.04,
      });
      playedReal = p1 || p2;
    }

    // Crisp suppressed gas-puff & metallic bolt cycle transient
    if (suppressed && isPlayer) {
      const puff = ctx.createBufferSource();
      puff.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(920, now + 0.065);
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      puff.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      puff.start(now);
      puff.stop(now + 0.095);
    }

    if (playedReal) {
      // Subtle low-end chest thump layer for visceral punch
      const subPunch = ctx.createOscillator();
      subPunch.type = 'sine';
      subPunch.frequency.setValueAtTime(weaponId === 'm870' ? 115 : weaponId === 'm4a1x' ? 132 : 155, now);
      subPunch.frequency.exponentialRampToValueAtTime(34, now + (weaponId === 'm870' ? 0.14 : 0.075));
      const subG = ctx.createGain();
      subG.gain.setValueAtTime((weaponId === 'm870' ? 0.44 : 0.24) * att, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + (weaponId === 'm870' ? 0.15 : 0.08));
      subPunch.connect(subG);
      subG.connect(dest);
      subPunch.start(now);
      subPunch.stop(now + 0.16);
      return;
    }

    // Fallback synthesized shot if sample hasn't finished decoding yet
    // 1. Supersonic muzzle crack (high-energy transient)
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = weaponId === 'm870' ? 'lowpass' : 'bandpass';
    crackFilter.frequency.setValueAtTime(
      weaponId === 'm4a1x'
        ? 2150 * pitchJitter
        : weaponId === 'm870'
          ? 1120 * pitchJitter
          : 2550 * pitchJitter,
      now
    );
    crackFilter.frequency.exponentialRampToValueAtTime(
      weaponId === 'm870' ? 190 : 380,
      now + (weaponId === 'm870' ? 0.24 : 0.14)
    );
    crackFilter.Q.value = weaponId === 'm870' ? 0.72 : 0.85;

    const crackGain = ctx.createGain();
    const peak = (weaponId === 'm870' ? 1.12 : weaponId === 'm4a1x' ? 0.86 : 0.68) * att;
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.linearRampToValueAtTime(peak, now + 0.0025);
    crackGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (weaponId === 'm870' ? 0.32 : weaponId === 'm4a1x' ? 0.16 : 0.115)
    );

    crack.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(dest);
    if (isPlayer) {
      if (this.reverbSend) {
        const send = ctx.createGain();
        send.gain.value = weaponId === 'm870' ? 0.56 : weaponId === 'm4a1x' ? 0.38 : 0.26;
        crackGain.connect(send);
        send.connect(this.reverbSend);
      }
      if (this.echoSend) crackGain.connect(this.echoSend);
    } else if (this.echoSend && dist < 34) {
      const eSend = ctx.createGain();
      eSend.gain.value = att * 0.42;
      crackGain.connect(eSend);
      eSend.connect(this.echoSend);
    }
    crack.start(now, Math.random() * 0.8, 0.38);

    // 2. Sharp bright muzzle snap layer
    if (isPlayer || dist < 24) {
      const snap = ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const snapHp = ctx.createBiquadFilter();
      snapHp.type = 'highpass';
      snapHp.frequency.value = weaponId === 'm870' ? 1600 : 2800;
      const snapG = ctx.createGain();
      snapG.gain.setValueAtTime((weaponId === 'm870' ? 0.48 : 0.34) * att, now);
      snapG.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      snap.connect(snapHp);
      snapHp.connect(snapG);
      snapG.connect(dest);
      snap.start(now, Math.random() * 0.5, 0.04);
    }

    // 3. Sub-bass chest punch oscillator
    const punch = ctx.createOscillator();
    punch.type = 'triangle';
    const startFreq = weaponId === 'm870' ? 152 : weaponId === 'm4a1x' ? 185 : 225;
    punch.frequency.setValueAtTime(startFreq * pitchJitter, now);
    punch.frequency.exponentialRampToValueAtTime(30, now + (weaponId === 'm870' ? 0.22 : 0.1));

    const punchGain = ctx.createGain();
    punchGain.gain.setValueAtTime((weaponId === 'm870' ? 0.96 : 0.62) * att, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + (weaponId === 'm870' ? 0.25 : 0.12));
    punch.connect(punchGain);
    punchGain.connect(dest);
    punch.start(now);
    punch.stop(now + 0.28);

    // 4. Mechanical bolt / BCG cycle & pump rack (player perspective)
    if (isPlayer) {
      const bolt = ctx.createOscillator();
      bolt.type = 'square';
      bolt.frequency.setValueAtTime(weaponId === 'm870' ? 490 : 1240 * pitchJitter, now + 0.03);
      bolt.frequency.exponentialRampToValueAtTime(260, now + 0.068);
      const boltFilter = ctx.createBiquadFilter();
      boltFilter.type = 'bandpass';
      boltFilter.frequency.value = weaponId === 'g18' ? 2400 : 1850;
      const boltGain = ctx.createGain();
      boltGain.gain.setValueAtTime(weaponId === 'g18' ? 0.11 : 0.095, now + 0.03);
      boltGain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
      bolt.connect(boltFilter);
      boltFilter.connect(boltGain);
      boltGain.connect(this.masterGain);
      bolt.start(now + 0.03);
      bolt.stop(now + 0.08);

      if (weaponId === 'm870') {
        this.scheduleMetallicClick(now + 0.31, 560, 0.2, 0.085, 0.15);
        this.scheduleMetallicClick(now + 0.48, 920, 0.18, 0.065, 0.15);
      }
    }
  }

  /**
   * Supersonic bullet crack & stereo Doppler flyby when an enemy shot passes near player's head.
   */
  public playBulletWhiz(x: number, y: number, z: number, closestDist: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWhizTime < 0.085) return;
    this.lastWhizTime = now;

    const ctx = this.ctx;
    const prox = Math.max(0.25, Math.min(1.0, 1 - closestDist / 3.4));
    const panner = this.createPanner3D(x, y, z, 1.0, 14, 1.4);
    panner.connect(this.masterGain);

    const whizKey = Math.random() > 0.5 ? 'whiz_1' : 'whiz_2';
    if (this.playBufferSample(whizKey, { dest: panner, volume: 0.45 * prox, rate: 0.94 + Math.random() * 0.12 })) {
      return;
    }

    // Doppler zip sweep fallback
    const zip = ctx.createBufferSource();
    zip.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, now);
    bp.frequency.exponentialRampToValueAtTime(680, now + 0.13);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32 * prox, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    zip.connect(bp);
    bp.connect(g);
    g.connect(panner);
    zip.start(now, Math.random() * 0.5, 0.16);

    // Sharp supersonic ballistic snap
    const snap = ctx.createOscillator();
    snap.type = 'sawtooth';
    snap.frequency.setValueAtTime(2200, now);
    snap.frequency.exponentialRampToValueAtTime(440, now + 0.04);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.11 * prox, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    snap.connect(sg);
    sg.connect(panner);
    snap.start(now);
    snap.stop(now + 0.05);
  }

  /**
   * Real 3D spatialized brass casing or shotgun shell bounce clink synchronized with physics!
   */
  public playShellBounce(x: number, y: number, z: number, isShotgunShell: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const panner = this.createPanner3D(x, y, z, 1.0, 12, 1.5);
    panner.connect(this.masterGain);

    if (isShotgunShell) {
      // Hollow plastic/brass 12ga shell clack
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const cf = 780 + Math.random() * 240;
      osc.frequency.setValueAtTime(cf, now);
      osc.frequency.exponentialRampToValueAtTime(cf * 0.65, now + 0.045);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
      osc.connect(g);
      g.connect(panner);
      osc.start(now);
      osc.stop(now + 0.06);
    } else {
      // Bright harmonic brass ping on asphalt
      const cf = 3850 + Math.random() * 1400;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(cf, now);
      osc.frequency.exponentialRampToValueAtTime(cf * 0.9, now + 0.042);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.045, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.048);
      osc.connect(g);
      g.connect(panner);
      osc.start(now);
      osc.stop(now + 0.055);
    }
  }

  /**
   * 3D spatial bullet impact foley differentiated by surface (concrete / metal / wood / flesh).
   */
  public playImpact(surface: 'concrete' | 'metal' | 'wood' | 'flesh', x: number, y: number, z: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const panner = this.createPanner3D(x, y, z, 2.5, 55, 1.2);
    panner.connect(this.masterGain);

    if (surface === 'metal') {
      // Ricochet ping + clang
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      const f0 = 2600 + Math.random() * 900;
      ping.frequency.setValueAtTime(f0, now);
      ping.frequency.exponentialRampToValueAtTime(f0 * 0.42, now + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      ping.connect(g);
      g.connect(panner);
      ping.start(now);
      ping.stop(now + 0.2);
    } else if (surface === 'concrete') {
      // Stone chip crack
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450 + Math.random() * 550;
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(bp);
      bp.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 0.6, 0.1);
    } else if (surface === 'flesh') {
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(190, now);
      thud.frequency.exponentialRampToValueAtTime(60, now + 0.055);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      thud.connect(g);
      g.connect(panner);
      thud.start(now);
      thud.stop(now + 0.07);
    } else {
      // Wood/sandbag muted thud
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 540 + Math.random() * 180;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      src.connect(lp);
      lp.connect(g);
      g.connect(panner);
      src.start(now, Math.random() * 0.6, 0.09);
    }
  }

  private scheduleMetallicClick(
    time: number,
    freq: number,
    vol: number,
    dur: number,
    pan = 0
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(f);
    f.connect(g);
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const sp = this.ctx.createStereoPanner();
      sp.pan.value = pan;
      g.connect(sp);
      sp.connect(this.masterGain);
    } else {
      g.connect(this.masterGain);
    }
    src.start(time, Math.random() * 0.5, dur + 0.02);
  }

  public playDryFire(): void {
    if (!this.ctx || this.muted) return;
    if (this.playBufferSample('dry_fire', { volume: 0.72, pan: 0.14 })) return;
    this.scheduleMetallicClick(this.ctx.currentTime, 2350, 0.22, 0.036, 0.14);
  }

  public playReloadStart(weaponId: WeaponId = 'm4a1x'): void {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (weaponId === 'm870') {
      if (this.playBufferSample('m870_switch', { volume: 0.65, pan: 0.1 })) return;
      this.scheduleMetallicClick(t + 0.02, 720, 0.16, 0.055, 0.12);
    } else if (weaponId === 'g18') {
      if (this.playBufferSample('g18_mag_out', { volume: 0.85, pan: 0.14 })) return;
      this.scheduleMetallicClick(t + 0.02, 1850, 0.16, 0.04, 0.14);
      this.scheduleMetallicClick(t + 0.11, 980, 0.12, 0.065, 0.14);
    } else {
      if (this.playBufferSample('m4a1_mag_out', { volume: 0.88, pan: 0.12 })) return;
      this.scheduleMetallicClick(t + 0.02, 1480, 0.18, 0.045, 0.12);
      this.scheduleMetallicClick(t + 0.16, 680, 0.15, 0.095, 0.12);
    }
  }

  public playReloadMagIn(weaponId: WeaponId = 'm4a1x'): void {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (weaponId === 'm870') {
      if (this.playBufferSample('m870_reload', { volume: 0.9, pan: 0.1 })) return;
      this.scheduleMetallicClick(t, 640, 0.22, 0.05, 0.1);
      this.scheduleMetallicClick(t + 0.12, 1180, 0.2, 0.045, 0.1);
    } else if (weaponId === 'g18') {
      if (this.playBufferSample('g18_mag_in', { volume: 0.92, pan: 0.14 })) return;
      this.scheduleMetallicClick(t, 1280, 0.22, 0.045, 0.14);
      this.scheduleMetallicClick(t + 0.06, 1750, 0.25, 0.042, 0.14);
    } else {
      if (this.playBufferSample('m4a1_mag_in', { volume: 0.92, pan: 0.12 })) return;
      this.scheduleMetallicClick(t, 820, 0.24, 0.06, 0.12);
      this.scheduleMetallicClick(t + 0.075, 1340, 0.28, 0.058, 0.12);
    }
  }

  public playReloadBolt(weaponId: WeaponId = 'm4a1x'): void {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (weaponId === 'm870') {
      if (this.playBufferSample('m870_pump', { volume: 0.88, pan: 0.12 })) return;
      this.scheduleMetallicClick(t, 520, 0.24, 0.085, 0.12);
      this.scheduleMetallicClick(t + 0.12, 880, 0.22, 0.07, 0.12);
    } else if (weaponId === 'g18') {
      const a = this.playBufferSample('g18_slide_back', { volume: 0.82, pan: 0.14 });
      const b = this.playBufferSample('g18_slide_fwd', { when: t + 0.09, volume: 0.88, pan: 0.14 });
      if (a || b) return;
      this.scheduleMetallicClick(t, 1980, 0.24, 0.042, 0.16);
      this.scheduleMetallicClick(t + 0.065, 2550, 0.28, 0.048, 0.16);
    } else {
      if (this.playBufferSample('m4a1_bolt', { volume: 0.9, pan: 0.14 })) return;
      this.scheduleMetallicClick(t, 1650, 0.24, 0.052, 0.14);
      this.scheduleMetallicClick(t + 0.09, 2380, 0.3, 0.062, 0.14);
    }
  }

  public playWeaponSwitch(weaponId: WeaponId = 'm4a1x'): void {
    if (!this.ctx || this.muted) return;
    const key = weaponId === 'm870' ? 'm870_switch' : weaponId === 'g18' ? 'g18_slide_fwd' : 'm4a1_switch';
    if (this.playBufferSample(key, { volume: weaponId === 'g18' ? 0.52 : 0.7, pan: 0.12 })) return;
    const t = this.ctx.currentTime;
    this.scheduleMetallicClick(t, 920, 0.13, 0.055, 0.12);
    this.scheduleMetallicClick(t + 0.08, 1520, 0.16, 0.048, 0.12);
  }

  public playAds(entering: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = entering ? 680 : 480;
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.4, 0.09);
    if (entering) {
      this.scheduleMetallicClick(t + 0.045, 2200, 0.05, 0.025, 0.08);
    }
  }

  public playCrouch(entering: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctxFilter(this.ctx, 'lowpass', entering ? 520 : 720, 0.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.5, 0.13);
  }

  public playJump(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    // Gear/cloth upward push + heel off
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctxFilter(this.ctx, 'bandpass', 420, 1.1);
    bp.frequency.exponentialRampToValueAtTime(920, t + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.4, 0.18);
  }

  public playLand(impactSpeed: number, surface: SurfaceType): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const power = Math.max(0.25, Math.min(1.0, impactSpeed / 9.5));

    // Heavy boot heel thud
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(118, t);
    thud.frequency.exponentialRampToValueAtTime(34, t + 0.12);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.36 * power, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    thud.connect(tg);
    tg.connect(this.masterGain);
    thud.start(t);
    thud.stop(t + 0.15);

    // Surface splash / gravel crunch
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctxFilter(
      ctx,
      'bandpass',
      surface === 'water' ? 1650 : surface === 'concrete' ? 560 : 390,
      surface === 'water' ? 0.75 : 1.3
    );
    const sg = ctx.createGain();
    sg.gain.setValueAtTime((surface === 'water' ? 0.34 : 0.24) * power, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + (surface === 'water' ? 0.24 : 0.14));
    src.connect(f);
    f.connect(sg);
    sg.connect(this.masterGain);
    src.start(t, Math.random() * 0.4, 0.26);

    // Tactical sling rattle on hard landing
    if (power > 0.5) {
      this.scheduleMetallicClick(t + 0.04, 1750, 0.08 * power, 0.04, 0.08);
    }
  }

  public playHitMarker(type: 'hit' | 'kill' | 'headshot'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type === 'headshot' ? 'triangle' : 'sine';
    if (type === 'headshot') {
      osc.frequency.setValueAtTime(2040, t);
      osc.frequency.exponentialRampToValueAtTime(2880, t + 0.068);
      // Helmet dink harmonic
      this.scheduleMetallicClick(t, 3200, 0.16, 0.06, 0);
    } else if (type === 'kill') {
      osc.frequency.setValueAtTime(1240, t);
      osc.frequency.exponentialRampToValueAtTime(720, t + 0.1);
    } else {
      osc.frequency.setValueAtTime(1340, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 0.046);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(type === 'headshot' ? 0.28 : 0.17, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (type === 'hit' ? 0.058 : 0.12));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public playGrenadeThrow(): void {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.scheduleMetallicClick(t, 2850, 0.18, 0.042, 0.18); // pin pull
    this.scheduleMetallicClick(t + 0.14, 420, 0.17, 0.095, 0.22); // arm whoosh
  }

  public playGrenadeBounce(worldPos?: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (worldPos) {
      const panner = this.createPanner3D(worldPos.x, worldPos.y, worldPos.z, 2.0, 32, 1.25);
      panner.connect(this.masterGain);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctxFilter(ctx, 'bandpass', 1280 + Math.random() * 280, 3.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      src.connect(f);
      f.connect(g);
      g.connect(panner);
      src.start(t, Math.random() * 0.5, 0.065);
    } else {
      this.scheduleMetallicClick(t, 1250 + Math.random() * 250, 0.16, 0.045);
    }
  }

  public playExplosion(
    distance = 0,
    worldPos?: { x: number; y: number; z: number }
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const att = Math.max(0.24, Math.min(1.0, computeSpatialGain(distance, 6.0, 95)));

    let dest: AudioNode = this.masterGain;
    if (worldPos) {
      const panner = this.createPanner3D(worldPos.x, worldPos.y + 0.5, worldPos.z, 6.0, 110, 0.9);
      panner.connect(this.masterGain);
      dest = panner;
    }

    // Real-life frag explosion blast + shockwave sub-bass + canyon reverb!
    const playedBoom = this.playBufferSample('frag_boom', {
      dest,
      volume: 1.08 * att,
      rate: 0.96 + Math.random() * 0.08,
      reverbWeight: 0.55,
      echoWeight: 0.42,
    });

    // Deep shockwave pressure boom
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(104, now);
    sub.frequency.exponentialRampToValueAtTime(20, now + 0.72);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime((playedBoom ? 0.65 : 1.22) * att, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
    sub.connect(subG);
    subG.connect(dest);
    sub.start(now);
    sub.stop(now + 0.92);

    if (!playedBoom) {
      // Debris roar fallback filtered by distance
      const roar = ctx.createBufferSource();
      roar.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.max(700, computeAirAbsorptionCutoff(distance * 0.45)), now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 1.35);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(1.15 * att, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 1.48);
      roar.connect(lp);
      lp.connect(rg);
      rg.connect(dest);
      if (this.reverbSend) rg.connect(this.reverbSend);
      if (this.echoSend) rg.connect(this.echoSend);
      roar.start(now, 0, 1.55);
    }

    // Scattered falling rubble debris clatter
    for (let i = 0; i < 4; i++) {
      const dt = 0.25 + i * 0.14 + Math.random() * 0.12;
      this.scheduleMetallicClick(now + dt, 620 + Math.random() * 900, 0.09 * att, 0.06, (Math.random() - 0.5) * 0.8);
    }

    // Brief cinematic tinnitus ring if standing dangerously close to the blast
    if (distance < 7.5) {
      const ring = ctx.createOscillator();
      ring.type = 'sine';
      ring.frequency.value = 3150;
      const ringG = ctx.createGain();
      const sev = 1 - distance / 7.5;
      ringG.gain.setValueAtTime(0.001, now + 0.04);
      ringG.gain.linearRampToValueAtTime(0.048 * sev, now + 0.18);
      ringG.gain.exponentialRampToValueAtTime(0.0004, now + 1.85);
      ring.connect(ringG);
      ringG.connect(this.masterGain);
      ring.start(now + 0.04);
      ring.stop(now + 1.9);
    }
  }

  /**
   * Surface-aware & stance-aware alternating left/right 3D footsteps!
   */
  public playFootstep(sprinting: boolean, crouching = false, surface: SurfaceType = 'asphalt'): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const minInterval = sprinting ? 0.27 : crouching ? 0.52 : 0.4;
    if (now - this.lastStepTime < minInterval) return;
    this.lastStepTime = now;

    const ctx = this.ctx;
    this.stepToggle = !this.stepToggle;
    const pan = this.stepToggle ? -0.14 : 0.14;
    const volScale = crouching ? 0.45 : sprinting ? 1.25 : 0.82;

    const sp = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (sp) {
      sp.pan.value = pan;
      sp.connect(this.masterGain);
    }
    const out: AudioNode = sp ?? this.masterGain;

    // 1. Surface grit / splash transient
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    if (surface === 'water') {
      f.frequency.value = 1480 + Math.random() * 520;
      f.Q.value = 0.72;
    } else if (surface === 'concrete') {
      f.frequency.value = 540 + Math.random() * 190;
      f.Q.value = 1.65;
    } else {
      f.frequency.value = 360 + Math.random() * 160;
      f.Q.value = 1.35;
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime((surface === 'water' ? 0.17 : 0.115) * volScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'water' ? 0.18 : 0.095));
    src.connect(f);
    f.connect(g);
    g.connect(out);
    if (surface === 'concrete' && this.reverbSend) {
      const send = ctx.createGain();
      send.gain.value = 0.12;
      g.connect(send);
      send.connect(this.reverbSend);
    }
    src.start(now, Math.random() * 0.6, 0.2);

    // 2. Low sole heel impact
    const heel = ctx.createOscillator();
    heel.type = 'sine';
    heel.frequency.setValueAtTime(surface === 'concrete' ? 98 : 82, now);
    heel.frequency.exponentialRampToValueAtTime(36, now + 0.065);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.11 * volScale, now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    heel.connect(hg);
    hg.connect(out);
    heel.start(now);
    heel.stop(now + 0.08);

    // 3. Tactical gear/vest rustle on sprint
    if (sprinting) {
      this.scheduleMetallicClick(now + 0.03, 1850, 0.042, 0.038, pan);
    }
  }

  public playPlayerHurt(armorBroken: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(armorBroken ? 210 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + (armorBroken ? 0.28 : 0.19));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = armorBroken ? 920 : 480;
    const g = ctx.createGain();
    g.gain.setValueAtTime(armorBroken ? 0.38 : 0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (armorBroken ? 0.3 : 0.22));
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);

    // Ceramic armor plate shatter crunch
    if (armorBroken) {
      this.scheduleMetallicClick(now + 0.01, 2100, 0.26, 0.09, -0.15);
      this.scheduleMetallicClick(now + 0.055, 1380, 0.22, 0.11, 0.15);
    }
  }

  public playMeleeSlash(hasBayonet: boolean, hitTarget = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Fast blade/buttstock air whoosh
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(hasBayonet ? 2400 : 750, now);
    bp.frequency.exponentialRampToValueAtTime(hasBayonet ? 520 : 210, now + 0.16);
    bp.Q.value = hasBayonet ? 2.2 : 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.19);
    if (hasBayonet) {
      this.scheduleMetallicClick(now + 0.01, 3100, 0.14, 0.06, 0.08);
    }
    if (hitTarget) {
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(140, now + 0.05);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.19);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.36, now + 0.05);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      thud.connect(tg);
      tg.connect(this.masterGain);
      thud.start(now + 0.05);
      thud.stop(now + 0.21);
    }
  }
}

function ctxFilter(
  ctx: AudioContext,
  type: BiquadFilterType,
  freq: number,
  q: number
): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}
