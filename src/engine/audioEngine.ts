import { DEFAULT_AUDIO_SETTINGS } from '../game/worldData';
import { clamp, waterProximityAt } from './terrainMath';
import type { AudioSettings, BiomeId, WeaponId } from './types';

export function computeSpatialAttenuation(
  dist: number,
  fullRange = 8,
  maxRange = 64,
): number {
  if (!Number.isFinite(dist) || dist < 0) return 0;
  if (dist <= fullRange) return 1;
  if (dist >= maxRange) return 0;
  const t = 1 - (dist - fullRange) / Math.max(0.001, maxRange - fullRange);
  return t * t;
}

export function isNightTime(timeOfDay: number): boolean {
  const h = ((timeOfDay % 24) + 24) % 24;
  return h >= 19 || h <= 5.5;
}

/**
 * 100% procedural multi-channel Web Audio API soundscape with spatial distance attenuation:
 * - Environment bus: mountain wind, forest birds, spatial river/lake water, night crickets, calm village ambience
 * - Vehicle bus: engine ignition crank, reactive engine hum, acceleration/braking tire hiss, crash impact, door latch
 * - Character/SFX bus: terrain-specific footsteps, sprint stride, jump/land, doors, NPC talk, discovery, mission success
 * - Weapons bus: tactical pistol & carbine shots, magazine reload latch, spatial target hits
 */
export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private envBus: GainNode | null = null;
  private vehicleBus: GainNode | null = null;
  private charBus: GainNode | null = null;
  private weaponsBus: GainNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private villageGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private brakeGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;

  private audioSettings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private paused = false;
  private initialized = false;
  private nextBirdTime = 1.6;
  private nextCricketTime = 2.1;
  private lastStepDistance = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.envBus = this.ctx.createGain();
      this.vehicleBus = this.ctx.createGain();
      this.charBus = this.ctx.createGain();
      this.weaponsBus = this.ctx.createGain();

      this.envBus.connect(this.masterGain);
      this.vehicleBus.connect(this.masterGain);
      this.charBus.connect(this.masterGain);
      this.weaponsBus.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.syncBuses();
      this.setupAmbience();
      this.initialized = true;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setAudioSettings(partial: Partial<AudioSettings>): void {
    this.audioSettings = {
      ...this.audioSettings,
      ...partial,
      masterVolume: clamp(partial.masterVolume ?? this.audioSettings.masterVolume, 0, 1),
      environmentVolume: clamp(partial.environmentVolume ?? this.audioSettings.environmentVolume, 0, 1),
      vehicleVolume: clamp(partial.vehicleVolume ?? this.audioSettings.vehicleVolume, 0, 1),
      characterVolume: clamp(partial.characterVolume ?? this.audioSettings.characterVolume, 0, 1),
      weaponsVolume: clamp(
        partial.weaponsVolume ?? this.audioSettings.weaponsVolume ?? 0.8,
        0,
        1,
      ),
    };
    this.syncBuses();
  }

  public getAudioSettings(): AudioSettings {
    return { ...this.audioSettings };
  }

  public setMuted(muted: boolean): void {
    this.audioSettings.muted = muted;
    this.syncBuses();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncBuses();
  }

  private syncBuses(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.envBus ||
      !this.vehicleBus ||
      !this.charBus ||
      !this.weaponsBus
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const masterTarget =
      this.audioSettings.muted || this.paused ? 0 : this.audioSettings.masterVolume;
    this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.06);
    this.envBus.gain.setTargetAtTime(this.audioSettings.environmentVolume, now, 0.06);
    this.vehicleBus.gain.setTargetAtTime(this.audioSettings.vehicleVolume, now, 0.06);
    this.charBus.gain.setTargetAtTime(this.audioSettings.characterVolume, now, 0.06);
    this.weaponsBus.gain.setTargetAtTime(this.audioSettings.weaponsVolume ?? 0.8, now, 0.06);
  }

  private isAudible(): boolean {
    return Boolean(this.ctx && !this.audioSettings.muted && !this.paused);
  }

  private setupAmbience(): void {
    if (!this.ctx || !this.envBus || !this.vehicleBus) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.2;
    }
    this.noiseBuffer = buf;

    // Mountain / Valley Wind Loop
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 1.6;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.03;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.envBus);
    windSrc.start();

    // Spatial River / Lake Water Loop
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = buf;
    waterSrc.loop = true;
    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 720;
    this.waterGain = this.ctx.createGain();
    this.waterGain.gain.value = 0.0;
    waterSrc.connect(waterFilter);
    waterFilter.connect(this.waterGain);
    this.waterGain.connect(this.envBus);
    waterSrc.start();

    // Calm Village / Settlement Ambience (gentle warm hearth/rustle)
    const villageSrc = this.ctx.createBufferSource();
    villageSrc.buffer = buf;
    villageSrc.loop = true;
    const villageFilter = this.ctx.createBiquadFilter();
    villageFilter.type = 'bandpass';
    villageFilter.frequency.value = 220;
    villageFilter.Q.value = 0.85;
    this.villageGain = this.ctx.createGain();
    this.villageGain.gain.value = 0.0;
    villageSrc.connect(villageFilter);
    villageFilter.connect(this.villageGain);
    this.villageGain.connect(this.envBus);
    villageSrc.start();

    // Dual-oscillator vehicle engine + filter
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 26;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 220;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.vehicleBus);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // Tire Brake Friction Noise Loop
    const brakeSrc = this.ctx.createBufferSource();
    brakeSrc.buffer = buf;
    brakeSrc.loop = true;
    const brakeFilter = this.ctx.createBiquadFilter();
    brakeFilter.type = 'bandpass';
    brakeFilter.frequency.value = 1350;
    brakeFilter.Q.value = 2.8;
    this.brakeGain = this.ctx.createGain();
    this.brakeGain.gain.value = 0;
    brakeSrc.connect(brakeFilter);
    brakeFilter.connect(this.brakeGain);
    this.brakeGain.connect(this.vehicleBus);
    brakeSrc.start();
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    altitude: number,
    biome: BiomeId,
    isInWater: boolean,
    isGrounded: boolean,
    isSprinting: boolean,
    distanceMoved: number,
    timeOfDay: number,
  ): void {
    if (!this.initialized || !this.isAudible() || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Mountain wind swells smoothly with altitude and open ridges
    if (this.windGain && this.windFilter) {
      const altFactor = clamp((altitude - 4) / 36, 0, 1);
      const ridgeBoost = biome === 'alpine_peak' || biome === 'mountain' ? 0.05 : 0;
      this.windGain.gain.setTargetAtTime(0.025 + altFactor * 0.14 + ridgeBoost, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(230 + altFactor * 480, now, 0.25);
    }

    // 2. Spatial River / Lake water stream attenuation
    if (this.waterGain) {
      const prox = waterProximityAt(playerX, playerZ);
      const waterLevel = isInWater ? 0.17 : Math.max(prox * 0.13, biome === 'shore' ? 0.1 : 0);
      this.waterGain.gain.setTargetAtTime(waterLevel, now, 0.2);
    }

    // 3. Calm Village & Rural Farm ambience attenuated by distance
    if (this.villageGain) {
      const distVillage = Math.hypot(playerX - -44, playerZ - 34);
      const distFarm = Math.hypot(playerX - -54, playerZ - 108);
      const villageGainVal =
        Math.max(
          computeSpatialAttenuation(distVillage, 14, 52),
          computeSpatialAttenuation(distFarm, 12, 46),
        ) * 0.075;
      this.villageGain.gain.setTargetAtTime(villageGainVal, now, 0.3);
    }

    // 4. Daytime forest & meadow birds (spatial / biome-aware)
    const night = isNightTime(timeOfDay);
    if (!night && (biome === 'forest' || biome === 'plains' || biome === 'farmland' || biome === 'village')) {
      this.nextBirdTime -= dt;
      if (this.nextBirdTime <= 0) {
        this.playBirdChirp(biome === 'forest' ? 1.0 : 0.65);
        this.nextBirdTime = biome === 'forest' ? 2.4 + Math.random() * 3.4 : 4.2 + Math.random() * 4.5;
      }
    }

    // 5. Nighttime crickets / insects in grass, village, farm, forest
    if (night && !isInWater && biome !== 'alpine_peak' && biome !== 'desert') {
      this.nextCricketTime -= dt;
      if (this.nextCricketTime <= 0) {
        this.playCricketChirp();
        this.nextCricketTime = 1.9 + Math.random() * 2.8;
      }
    }

    // 6. Stride-synced terrain footsteps (faster & punchier when sprinting)
    const stepStride = isSprinting ? 1.15 : 1.62;
    if (isGrounded && distanceMoved - this.lastStepDistance >= stepStride) {
      this.lastStepDistance = distanceMoved;
      this.playFootstep(biome, isInWater, isSprinting);
    }
  }

  public playFootstep(biome: BiomeId, inWater: boolean, isSprinting = false): void {
    if (!this.ctx || !this.charBus || !this.noiseBuffer || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = inWater ? 'bandpass' : biome === 'road_asphalt' ? 'bandpass' : 'lowpass';
    const jitter = 0.9 + Math.random() * 0.2;
    const baseFreq = inWater
      ? 920
      : biome === 'road_asphalt'
        ? 480
        : biome === 'road_dirt' || biome === 'desert'
          ? 620
          : biome === 'mountain' || biome === 'alpine_peak'
            ? 410
            : 310;
    filter.frequency.value = baseFreq * jitter * (isSprinting ? 1.15 : 1.0);
    if (filter.type === 'bandpass') {
      filter.Q.value = inWater ? 1.4 : 1.8;
    }

    const gain = this.ctx.createGain();
    const amp = (inWater ? 0.13 : biome === 'road_asphalt' ? 0.095 : 0.08) * (isSprinting ? 1.32 : 1.0);
    gain.gain.setValueAtTime(amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (inWater ? 0.15 : 0.085));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.charBus);
    src.start(now, Math.random() * 0.5, 0.17);
  }

  public playJump(): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.12);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.charBus);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playLand(strength: number): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.13);
    gain.gain.setValueAtTime(0.08 + clamp(strength, 0, 1) * 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.charBus);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playEngineStart(): void {
    if (!this.ctx || !this.vehicleBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    // Starter crank pulses followed by warm idle rev
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(88 + i * 10, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.06);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.002, t + 0.065);
      osc.connect(gain);
      gain.connect(this.vehicleBus);
      osc.start(t);
      osc.stop(t + 0.07);
    }
    const rev = this.ctx.createOscillator();
    const revGain = this.ctx.createGain();
    rev.type = 'triangle';
    rev.frequency.setValueAtTime(56, now + 0.2);
    rev.frequency.exponentialRampToValueAtTime(112, now + 0.36);
    rev.frequency.exponentialRampToValueAtTime(62, now + 0.56);
    revGain.gain.setValueAtTime(0.001, now + 0.2);
    revGain.gain.linearRampToValueAtTime(0.11, now + 0.28);
    revGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    rev.connect(revGain);
    revGain.connect(this.vehicleBus);
    rev.start(now + 0.2);
    rev.stop(now + 0.6);
  }

  public playVehicleDoor(entering: boolean): void {
    if (!this.ctx || !this.vehicleBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(entering ? 140 : 115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.vehicleBus);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public updateVehicleEngine(
    inVehicle: boolean,
    speedRatio: number,
    throttle = 0,
    braking = false,
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineOsc ||
      !this.engineSubOsc ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.brakeGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!inVehicle || !this.isAudible()) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.brakeGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const clampedSpd = clamp(speedRatio, 0, 1);
    const loadBoost = Math.abs(throttle) * 14;
    const freq = 48 + clampedSpd * 76 + loadBoost;
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.07);
    this.engineSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(190 + clampedSpd * 340 + loadBoost * 8, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.032 + clampedSpd * 0.045 + Math.abs(throttle) * 0.015, now, 0.08);

    const brakeLevel = braking && clampedSpd > 0.2 ? clamp(clampedSpd, 0, 1) * 0.06 : 0;
    this.brakeGain.gain.setTargetAtTime(brakeLevel, now, 0.05);
  }

  public playVehicleCollision(strength: number): void {
    if (!this.ctx || !this.vehicleBus || !this.noiseBuffer || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const str = clamp(strength, 0.15, 1);

    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(95 + str * 40, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    thudGain.gain.setValueAtTime(0.18 * str, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    thud.connect(thudGain);
    thudGain.connect(this.vehicleBus);
    thud.start(now);
    thud.stop(now + 0.21);

    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 650;
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.14 * str, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    crunch.connect(filter);
    filter.connect(cGain);
    cGain.connect(this.vehicleBus);
    crunch.start(now, 0.1, 0.18);
  }

  public playDoor(): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.linearRampToValueAtTime(260, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.22);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.connect(gain);
    gain.connect(this.charBus);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playNpcTalk(): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const notes = [380, 495];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.charBus) return;
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.charBus);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  public playDiscovery(): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.charBus) return;
      const t = now + idx * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.charBus);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playInteract(): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.14);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.charBus);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playSuccess(): void {
    if (!this.ctx || !this.charBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.charBus) return;
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(this.charBus);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  private playBirdChirp(scale = 1): void {
    if (!this.ctx || !this.envBus) return;
    const now = this.ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const base = 1900 + Math.random() * 900;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.35, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.09);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.035 * scale, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(this.envBus);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  private playCricketChirp(): void {
    if (!this.ctx || !this.envBus) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4150 + (i % 2) * 120, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.024, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain);
      gain.connect(this.envBus);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  public playWeaponShot(weaponId: WeaponId): void {
    if (!this.ctx || !this.weaponsBus || !this.noiseBuffer || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const isCarbine = weaponId === 'carbine';

    // 1. Crisp supersonic crack noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isCarbine ? 1650 : 1250, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    filter.Q.value = 0.85;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(isCarbine ? 0.32 : 0.24, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (isCarbine ? 0.16 : 0.12));

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.weaponsBus);
    src.start(now, Math.random() * 0.4, 0.18);

    // 2. Low punch body thump
    const thump = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(isCarbine ? 185 : 155, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    tGain.gain.setValueAtTime(isCarbine ? 0.22 : 0.18, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thump.connect(tGain);
    tGain.connect(this.weaponsBus);
    thump.start(now);
    thump.stop(now + 0.11);
  }

  public playWeaponReload(): void {
    if (!this.ctx || !this.weaponsBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const clicks = [
      { t: 0, f1: 320, f2: 190 },
      { t: 0.28, f1: 420, f2: 640 },
    ];
    for (const c of clicks) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(c.f1, now + c.t);
      osc.frequency.exponentialRampToValueAtTime(c.f2, now + c.t + 0.06);
      gain.gain.setValueAtTime(0.08, now + c.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + c.t + 0.075);
      osc.connect(gain);
      gain.connect(this.weaponsBus);
      osc.start(now + c.t);
      osc.stop(now + c.t + 0.08);
    }
  }

  public playTargetHit(distance: number): void {
    if (!this.ctx || !this.weaponsBus || !this.isAudible()) return;
    const att = computeSpatialAttenuation(distance, 6, 95);
    if (att <= 0.02) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.14);
    gain.gain.setValueAtTime(0.2 * att, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.weaponsBus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playEmptyClick(): void {
    if (!this.ctx || !this.weaponsBus || !this.isAudible()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.035);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.weaponsBus);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
