import type { PerfTier } from './perfGovernor';

export interface DeviceEnvInput {
  isSoftwareGl: boolean;
  coarsePointer: boolean;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
}

export interface DeviceProfile {
  isMobile: boolean;
  isLowEndMobile: boolean;
  isSoftwareGl: boolean;
  initialPerfTier: PerfTier;
  pixelRatio: number;
  anisotropyCap: number;
  textureScale: 0.5 | 1;
  bloomScale: 0.5 | 1;
  hudEmitIntervalMs: number;
  roomCullIntervalMs: number;
  emberCount: number;
  smokePerFire: number;
  flamePerFire: number;
  dustPoolSize: number;
  tracerPoolSize: number;
  shellPoolSize: number;
}

/**
 * Pure mobile-first device profile resolver.
 * Keeps visual fidelity crisp while preventing cold-start texture stalls, excess fillrate,
 * thermal throttling, and high-frequency React HUD churn on phones and tablets.
 */
export function resolveDeviceProfile(env: DeviceEnvInput): DeviceProfile {
  const minDim = Math.min(env.viewportWidth || 1280, env.viewportHeight || 720);
  const maxDim = Math.max(env.viewportWidth || 1280, env.viewportHeight || 720);
  const isMobile = env.coarsePointer || maxDim < 920 || minDim < 600;
  const mem = env.deviceMemoryGb ?? 4;
  const cores = env.hardwareConcurrency ?? 4;
  const isLowEndMobile = isMobile && (mem <= 3 || cores <= 4);

  const dpr = Number.isFinite(env.devicePixelRatio) && env.devicePixelRatio > 0 ? env.devicePixelRatio : 1;

  if (env.isSoftwareGl) {
    return {
      isMobile,
      isLowEndMobile: false,
      isSoftwareGl: true,
      initialPerfTier: 'low',
      pixelRatio: 1,
      anisotropyCap: 2,
      textureScale: 0.5,
      bloomScale: 0.5,
      hudEmitIntervalMs: 120,
      roomCullIntervalMs: 280,
      emberCount: 16,
      smokePerFire: 3,
      flamePerFire: 2,
      dustPoolSize: 20,
      tracerPoolSize: 32,
      shellPoolSize: 8,
    };
  }

  if (isLowEndMobile) {
    return {
      isMobile: true,
      isLowEndMobile: true,
      isSoftwareGl: false,
      initialPerfTier: 'medium',
      pixelRatio: Math.min(dpr, 1.0),
      anisotropyCap: 4,
      textureScale: 0.5,
      bloomScale: 0.5,
      hudEmitIntervalMs: 125,
      roomCullIntervalMs: 300,
      emberCount: 24,
      smokePerFire: 3,
      flamePerFire: 2,
      dustPoolSize: 28,
      tracerPoolSize: 40,
      shellPoolSize: 10,
    };
  }

  if (isMobile) {
    return {
      isMobile: true,
      isLowEndMobile: false,
      isSoftwareGl: false,
      initialPerfTier: 'medium',
      pixelRatio: Math.min(dpr, 1.25),
      anisotropyCap: 4,
      textureScale: 0.5,
      bloomScale: 0.5,
      hudEmitIntervalMs: 110,
      roomCullIntervalMs: 260,
      emberCount: 30,
      smokePerFire: 4,
      flamePerFire: 2,
      dustPoolSize: 36,
      tracerPoolSize: 48,
      shellPoolSize: 12,
    };
  }

  return {
    isMobile: false,
    isLowEndMobile: false,
    isSoftwareGl: false,
    initialPerfTier: 'high',
    pixelRatio: Math.min(dpr, 1.5),
    anisotropyCap: 8,
    textureScale: 1,
    bloomScale: 0.5,
    hudEmitIntervalMs: 100,
    roomCullIntervalMs: 220,
    emberCount: 42,
    smokePerFire: 5,
    flamePerFire: 3,
    dustPoolSize: 48,
    tracerPoolSize: 64,
    shellPoolSize: 18,
  };
}

/**
 * Detect current browser hardware/viewport characteristics and return a mobile-first DeviceProfile.
 */
export function detectDeviceProfile(isSoftwareGl: boolean): DeviceProfile {
  if (typeof window === 'undefined') {
    return resolveDeviceProfile({
      isSoftwareGl,
      coarsePointer: false,
      viewportWidth: 1280,
      viewportHeight: 720,
      devicePixelRatio: 1,
    });
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarsePointer =
    typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)').matches : false;
  return resolveDeviceProfile({
    isSoftwareGl,
    coarsePointer,
    viewportWidth: window.innerWidth || 1280,
    viewportHeight: window.innerHeight || 720,
    devicePixelRatio: window.devicePixelRatio || 1,
    deviceMemoryGb: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
  });
}

/**
 * Shared capped anisotropy query used by asset loaders before creating materials.
 */
export function clampAnisotropy(maxSupported: number, cap: number): number {
  return Math.max(1, Math.min(cap, Math.floor(maxSupported || 1)));
}
