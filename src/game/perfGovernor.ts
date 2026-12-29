export type PerfTier = 'high' | 'medium' | 'low';
export type PerfMode = 'auto' | PerfTier;
export type EnvReflectionMode = 'dynamic' | 'static' | 'lite';
export type PuddleReflectionMode = 'realtime' | 'static' | 'off';
export type MuzzleFlashLightMode = 'soft' | 'short' | 'sprite_only';

export interface PerfTierConfig {
  tier: PerfTier;
  label: 'HIGH' | 'MEDIUM' | 'LOW';
  shadowsEnabled: boolean;
  shadowMapSize: 1024 | 512 | 0;
  shadowFrustumHalf: number;
  shadowRadius: number;
  maxFireLights: number;
  maxInteriorLights: number;
  envReflectionMode: EnvReflectionMode;
  envMapEnabled: boolean;
  envMapIntensity: number;
  vmEnvIntensity: number;
  vmLocalLightsEnabled: boolean;
  puddleReflectionMode: PuddleReflectionMode;
  muzzleFlashMode: MuzzleFlashLightMode;
  muzzleFlashDuration: number;
  vmMuzzleLightIntensity: number;
  worldMuzzleLightIntensity: number;
  worldMuzzleLightDistance: number;
  postProcessEnabled: boolean;
  bloomEnabled: boolean;
  maxShells: number;
  maxDustParticles: number;
  embersEnabled: boolean;
  smokeStep: 1 | 2;
  flameStep: 1 | 2;
  firePoolsEnabled: boolean;
}

export const PERF_TARGET_FPS = 45;
export const PERF_MAX_FRAME_MS = 1000 / PERF_TARGET_FPS; // 22.22ms
export const PERF_HIGH_THRESHOLD_FPS = 55;
export const PERF_RECOVERY_THRESHOLD_FPS = 58;
export const PERF_BENCHMARK_SKIP_FRAMES = 2;
export const PERF_BENCHMARK_DURATION_MS = 1000;
export const PERF_CHECK_INTERVAL_MS = 2000;
export const PERF_FALLBACK_CONSECUTIVE = 2; // 4 seconds below 45 FPS
export const PERF_RECOVERY_CONSECUTIVE = 6; // 12 seconds at 58+ FPS
export const PERF_STORAGE_KEY = 'sektorb_perf_profile_v1';

export const PERF_TIER_CONFIGS: Record<PerfTier, PerfTierConfig> = {
  high: {
    tier: 'high',
    label: 'HIGH',
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowFrustumHalf: 46,
    shadowRadius: 2.5,
    maxFireLights: 99,
    maxInteriorLights: 99,
    envReflectionMode: 'dynamic',
    envMapEnabled: true,
    envMapIntensity: 0.92,
    vmEnvIntensity: 0.94,
    vmLocalLightsEnabled: true,
    puddleReflectionMode: 'realtime',
    muzzleFlashMode: 'soft',
    muzzleFlashDuration: 0.095,
    vmMuzzleLightIntensity: 5.2,
    worldMuzzleLightIntensity: 4.4,
    worldMuzzleLightDistance: 10,
    postProcessEnabled: true,
    bloomEnabled: true,
    maxShells: 18,
    maxDustParticles: 48,
    embersEnabled: true,
    smokeStep: 1,
    flameStep: 1,
    firePoolsEnabled: true,
  },
  medium: {
    tier: 'medium',
    label: 'MEDIUM',
    shadowsEnabled: true,
    shadowMapSize: 512,
    shadowFrustumHalf: 28,
    shadowRadius: 1.0,
    maxFireLights: 2,
    maxInteriorLights: 5,
    envReflectionMode: 'static',
    envMapEnabled: true,
    envMapIntensity: 0.62,
    vmEnvIntensity: 0.9,
    vmLocalLightsEnabled: true,
    puddleReflectionMode: 'static',
    muzzleFlashMode: 'short',
    muzzleFlashDuration: 0.042,
    vmMuzzleLightIntensity: 3.4,
    worldMuzzleLightIntensity: 2.4,
    worldMuzzleLightDistance: 6.5,
    postProcessEnabled: false,
    bloomEnabled: false,
    maxShells: 10,
    maxDustParticles: 24,
    embersEnabled: true,
    smokeStep: 1,
    flameStep: 1,
    firePoolsEnabled: true,
  },
  low: {
    tier: 'low',
    label: 'LOW',
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowFrustumHalf: 0,
    shadowRadius: 0,
    maxFireLights: 0,
    maxInteriorLights: 2,
    envReflectionMode: 'lite',
    envMapEnabled: false,
    envMapIntensity: 0,
    vmEnvIntensity: 0.88,
    vmLocalLightsEnabled: false,
    puddleReflectionMode: 'off',
    muzzleFlashMode: 'sprite_only',
    muzzleFlashDuration: 0,
    vmMuzzleLightIntensity: 0,
    worldMuzzleLightIntensity: 0,
    worldMuzzleLightDistance: 0,
    postProcessEnabled: false,
    bloomEnabled: false,
    maxShells: 4,
    maxDustParticles: 6,
    embersEnabled: false,
    smokeStep: 2,
    flameStep: 2,
    firePoolsEnabled: false,
  },
};

export interface SavedPerfProfile {
  mode: PerfMode;
  tier: PerfTier;
  lastAvgFps: number;
  lastAvgFrameMs: number;
  benchmarkedAt: number;
}

export interface PerfGovernorSnapshot {
  mode: PerfMode;
  tier: PerfTier;
  benchmarking: boolean;
  benchmarkProgress: number; // 0..1
  lastAvgFps: number;
  lastAvgFrameMs: number;
  fps: number;
  frameMs: number;
}

export function classifyTierFromFps(avgFps: number): PerfTier {
  if (!Number.isFinite(avgFps) || avgFps < PERF_TARGET_FPS) return 'low';
  if (avgFps >= PERF_HIGH_THRESHOLD_FPS) return 'high';
  return 'medium';
}

export function stepTierDown(tier: PerfTier): PerfTier {
  if (tier === 'high') return 'medium';
  return 'low';
}

export function stepTierUp(tier: PerfTier): PerfTier {
  if (tier === 'low') return 'medium';
  return 'high';
}

export interface PerfBadgeLabels {
  lockLabel?: string;
  bench: string;
  auto: string;
  manual: string;
  tiers: Record<PerfTier, string>;
  fpsUnit?: string;
  msUnit?: string;
}

export function formatPerfBadgeText(
  snap: Pick<PerfGovernorSnapshot, 'mode' | 'tier' | 'benchmarking' | 'fps' | 'frameMs'>,
  labels?: PerfBadgeLabels
): string {
  const tierLabel = labels ? labels.tiers[snap.tier] : snap.tier.toUpperCase();
  const modeLabel = snap.benchmarking
    ? (labels?.bench ?? 'BENCH')
    : snap.mode === 'auto'
      ? `${labels?.auto ?? 'Auto'}: ${tierLabel}`
      : `${labels?.manual ?? 'Manual'}: ${tierLabel}`;
  const fpsVal = Math.max(0, Math.round(snap.fps));
  const msVal = Math.max(0, Math.round(snap.frameMs));
  const fpsUnit = labels?.fpsUnit ?? 'FPS';
  const msUnit = labels?.msUnit ?? 'ms';
  const lockLabel = labels?.lockLabel ?? '45+ Lock';
  return `${lockLabel} | ${modeLabel} | ${fpsVal} ${fpsUnit} (${msVal} ${msUnit})`;
}

export function parseSavedPerfProfile(raw: string | null | undefined): SavedPerfProfile {
  const fallback: SavedPerfProfile = {
    mode: 'auto',
    tier: 'high',
    lastAvgFps: 0,
    lastAvgFrameMs: 0,
    benchmarkedAt: 0,
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedPerfProfile>;
    const validModes: PerfMode[] = ['auto', 'high', 'medium', 'low'];
    const validTiers: PerfTier[] = ['high', 'medium', 'low'];
    const mode: PerfMode = parsed.mode && validModes.includes(parsed.mode) ? parsed.mode : 'auto';
    const tier: PerfTier =
      mode !== 'auto'
        ? mode
        : parsed.tier && validTiers.includes(parsed.tier)
          ? parsed.tier
          : 'high';
    const lastAvgFps = typeof parsed.lastAvgFps === 'number' && Number.isFinite(parsed.lastAvgFps)
      ? Math.max(0, Math.round(parsed.lastAvgFps))
      : 0;
    const lastAvgFrameMs = typeof parsed.lastAvgFrameMs === 'number' && Number.isFinite(parsed.lastAvgFrameMs)
      ? Math.max(0, Math.round(parsed.lastAvgFrameMs * 10) / 10)
      : 0;
    const benchmarkedAt = typeof parsed.benchmarkedAt === 'number' && Number.isFinite(parsed.benchmarkedAt)
      ? parsed.benchmarkedAt
      : 0;
    return { mode, tier, lastAvgFps, lastAvgFrameMs, benchmarkedAt };
  } catch {
    return fallback;
  }
}

export interface PerfTickResult {
  changedTier: boolean;
  finishedBenchmark: boolean;
  newTier: PerfTier;
  avgFps: number;
  avgFrameMs: number;
}

/**
 * Pure frame-time governor managing:
 * 1) ~1000ms startup benchmark (skipping the first 2 frames to avoid shader-compile spikes)
 * 2) Runtime 45 FPS protection (2 consecutive 2s windows < 45 FPS => step down)
 * 3) Conservative anti-flicker recovery (6 consecutive 2s windows >= 58 FPS => step up)
 */
export class PerfGovernor {
  public mode: PerfMode;
  public tier: PerfTier;
  public lastAvgFps: number;
  public lastAvgFrameMs: number;
  public benchmarkedAt: number;

  public benchmarking = false;
  private benchSkippedFrames = 0;
  private benchElapsedMs = 0;
  private benchFrames = 0;

  private checkElapsedMs = 0;
  private checkFrames = 0;
  private belowTargetStreak = 0;
  private aboveRecoveryStreak = 0;

  constructor(saved?: SavedPerfProfile | null) {
    const init = saved ?? parseSavedPerfProfile(null);
    this.mode = init.mode;
    this.tier = init.mode === 'auto' ? init.tier : init.mode;
    this.lastAvgFps = init.lastAvgFps;
    this.lastAvgFrameMs = init.lastAvgFrameMs;
    this.benchmarkedAt = init.benchmarkedAt;
  }

  public startBenchmark(): void {
    this.mode = 'auto';
    this.benchmarking = true;
    this.benchSkippedFrames = 0;
    this.benchElapsedMs = 0;
    this.benchFrames = 0;
    this.resetRuntimeWindow();
  }

  public setMode(mode: PerfMode): boolean {
    const prevTier = this.tier;
    this.mode = mode;
    this.benchmarking = false;
    this.resetRuntimeWindow();
    if (mode !== 'auto') {
      this.tier = mode;
    }
    return this.tier !== prevTier;
  }

  public resetRuntimeWindow(): void {
    this.checkElapsedMs = 0;
    this.checkFrames = 0;
    this.belowTargetStreak = 0;
    this.aboveRecoveryStreak = 0;
  }

  public getBenchmarkProgress(): number {
    if (!this.benchmarking) return 1;
    return Math.min(1, Math.max(0, this.benchElapsedMs / PERF_BENCHMARK_DURATION_MS));
  }

  public getConfig(): PerfTierConfig {
    return PERF_TIER_CONFIGS[this.tier];
  }

  public toSavedProfile(): SavedPerfProfile {
    return {
      mode: this.mode,
      tier: this.tier,
      lastAvgFps: this.lastAvgFps,
      lastAvgFrameMs: this.lastAvgFrameMs,
      benchmarkedAt: this.benchmarkedAt,
    };
  }

  /**
   * Feed one rendered frame duration in milliseconds.
   * Ignores tab-hidden/background pauses (> 250ms) and non-positive values.
   */
  public recordFrame(frameMs: number, isPlaying: boolean, nowMs = Date.now()): PerfTickResult {
    const result: PerfTickResult = {
      changedTier: false,
      finishedBenchmark: false,
      newTier: this.tier,
      avgFps: 0,
      avgFrameMs: 0,
    };

    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) {
      return result;
    }

    // 1. Startup / manual-rerun ~1000ms benchmark (skips first 2 shader-compile frames)
    if (this.benchmarking) {
      if (this.benchSkippedFrames < PERF_BENCHMARK_SKIP_FRAMES) {
        this.benchSkippedFrames++;
        return result;
      }
      this.benchElapsedMs += frameMs;
      this.benchFrames++;

      if (this.benchElapsedMs >= PERF_BENCHMARK_DURATION_MS && this.benchFrames > 0) {
        const avgFrameMs = this.benchElapsedMs / this.benchFrames;
        const avgFps = 1000 / Math.max(0.5, avgFrameMs);
        const targetTier = classifyTierFromFps(avgFps);
        const prevTier = this.tier;
        this.tier = targetTier;
        this.lastAvgFps = Math.round(avgFps);
        this.lastAvgFrameMs = Math.round(avgFrameMs * 10) / 10;
        this.benchmarkedAt = nowMs;
        this.benchmarking = false;
        this.resetRuntimeWindow();

        result.finishedBenchmark = true;
        result.changedTier = targetTier !== prevTier;
        result.newTier = targetTier;
        result.avgFps = this.lastAvgFps;
        result.avgFrameMs = this.lastAvgFrameMs;
      }
      return result;
    }

    // 2. Runtime 45 FPS protection (only while actively playing and in Auto mode)
    if (!isPlaying || this.mode !== 'auto') {
      return result;
    }

    this.checkElapsedMs += frameMs;
    this.checkFrames++;

    if (this.checkElapsedMs >= PERF_CHECK_INTERVAL_MS && this.checkFrames > 0) {
      const avgFrameMs = this.checkElapsedMs / this.checkFrames;
      const avgFps = 1000 / Math.max(0.5, avgFrameMs);
      this.checkElapsedMs = 0;
      this.checkFrames = 0;
      result.avgFps = Math.round(avgFps);
      result.avgFrameMs = Math.round(avgFrameMs * 10) / 10;

      if (avgFps < PERF_TARGET_FPS) {
        this.belowTargetStreak++;
        this.aboveRecoveryStreak = 0;
        if (this.belowTargetStreak >= PERF_FALLBACK_CONSECUTIVE) {
          this.belowTargetStreak = 0;
          const next = stepTierDown(this.tier);
          if (next !== this.tier) {
            this.tier = next;
            this.lastAvgFps = result.avgFps;
            this.lastAvgFrameMs = result.avgFrameMs;
            result.changedTier = true;
            result.newTier = next;
          }
        }
      } else if (avgFps >= PERF_RECOVERY_THRESHOLD_FPS) {
        this.aboveRecoveryStreak++;
        this.belowTargetStreak = 0;
        if (this.aboveRecoveryStreak >= PERF_RECOVERY_CONSECUTIVE) {
          this.aboveRecoveryStreak = 0;
          const next = stepTierUp(this.tier);
          if (next !== this.tier) {
            this.tier = next;
            this.lastAvgFps = result.avgFps;
            this.lastAvgFrameMs = result.avgFrameMs;
            result.changedTier = true;
            result.newTier = next;
          }
        }
      } else {
        // Stable zone (45–57.9 FPS): hold tier without flickering
        this.belowTargetStreak = 0;
        this.aboveRecoveryStreak = 0;
      }
    }

    return result;
  }
}

export interface LocalFireSourceLike {
  x: number;
  y: number;
  z: number;
  scale: number;
  light: boolean;
}

export interface LocalLampSourceLike {
  x: number;
  y: number;
  z: number;
  colorHex: number;
  intensity: number;
  distance: number;
}

export interface WeaponLocalLightOut {
  sunFactor: number;
  bounceIntensity: number;
  bounceR: number;
  bounceG: number;
  bounceB: number;
  bounceDirX: number;
  bounceDirY: number;
  bounceDirZ: number;
}

/**
 * Pure, zero-allocation local weapon lighting evaluator combining:
 * - Outdoor sun vs. shaded roofed interior attenuation
 * - Nearest HQ ceiling lamp color/direction falling onto the weapon
 * - Nearby firelight warm bounce & flicker on HIGH (static on MEDIUM, off on LOW)
 */
export function computeWeaponLocalLight(
  playerX: number,
  playerY: number,
  playerZ: number,
  insideRoofedBuilding: boolean,
  tier: PerfTier,
  worldTime: number,
  fireSources: ReadonlyArray<LocalFireSourceLike>,
  lampSources: ReadonlyArray<LocalLampSourceLike>,
  out: WeaponLocalLightOut
): WeaponLocalLightOut {
  const cfg = PERF_TIER_CONFIGS[tier];
  if (!cfg.vmLocalLightsEnabled) {
    out.sunFactor = 1.0;
    out.bounceIntensity = 0;
    out.bounceR = 1;
    out.bounceG = 0.72;
    out.bounceB = 0.45;
    out.bounceDirX = 0;
    out.bounceDirY = 1;
    out.bounceDirZ = 0;
    return out;
  }

  out.sunFactor = insideRoofedBuilding ? 0.62 : 1.0;

  let bestScore = 0;
  let bestR = 1.0;
  let bestG = 0.6;
  let bestB = 0.25;
  let bestDx = 0;
  let bestDy = 1;
  let bestDz = 0;

  // 1. Evaluate nearby fire spots (warm amber/orange bounce)
  const fireRangeSq = 18 * 18;
  const flicker = tier === 'high' ? 0.84 + 0.16 * Math.sin(worldTime * 9.5) : 0.92;
  for (let i = 0; i < fireSources.length; i++) {
    const fs = fireSources[i];
    if (!fs.light) continue;
    const dx = fs.x - playerX;
    const dy = fs.y + 0.9 - (playerY + 1.45);
    const dz = fs.z - playerZ;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq >= fireRangeSq) continue;
    const dist = Math.max(1.2, Math.sqrt(dSq));
    const falloff = 1 - dist / 18;
    const score = falloff * falloff * 2.1 * fs.scale * flicker;
    if (score > bestScore) {
      bestScore = score;
      bestR = 1.0;
      bestG = 0.46;
      bestB = 0.14;
      bestDx = dx / dist;
      bestDy = dy / dist;
      bestDz = dz / dist;
    }
  }

  // 2. Evaluate ceiling lamps when inside or right at doorway
  if (insideRoofedBuilding) {
    for (let i = 0; i < lampSources.length; i++) {
      const lp = lampSources[i];
      const maxD = Math.max(8, lp.distance);
      const dx = lp.x - playerX;
      const dy = lp.y - (playerY + 1.45);
      const dz = lp.z - playerZ;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq >= maxD * maxD) continue;
      const dist = Math.max(0.9, Math.sqrt(dSq));
      const falloff = 1 - dist / maxD;
      const score = falloff * (lp.intensity * 0.34);
      if (score > bestScore) {
        bestScore = score;
        bestR = ((lp.colorHex >> 16) & 255) / 255;
        bestG = ((lp.colorHex >> 8) & 255) / 255;
        bestB = (lp.colorHex & 255) / 255;
        bestDx = dx / dist;
        bestDy = dy / dist;
        bestDz = dz / dist;
      }
    }
  }

  const tierScale = tier === 'high' ? 1.0 : 0.72;
  out.bounceIntensity = Math.min(2.4, bestScore * tierScale);
  out.bounceR = bestR;
  out.bounceG = bestG;
  out.bounceB = bestB;
  out.bounceDirX = bestDx;
  out.bounceDirY = bestDy;
  out.bounceDirZ = bestDz;
  return out;
}
