import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTierFromFps,
  computeWeaponLocalLight,
  formatPerfBadgeText,
  parseSavedPerfProfile,
  PERF_BENCHMARK_SKIP_FRAMES,
  PERF_TIER_CONFIGS,
  PerfGovernor,
  type WeaponLocalLightOut,
} from './perfGovernor';

test('classifyTierFromFps maps exact 45/55 FPS thresholds', () => {
  assert.equal(classifyTierFromFps(60), 'high');
  assert.equal(classifyTierFromFps(55), 'high');
  assert.equal(classifyTierFromFps(54.9), 'medium');
  assert.equal(classifyTierFromFps(45), 'medium');
  assert.equal(classifyTierFromFps(44.9), 'low');
  assert.equal(classifyTierFromFps(20), 'low');
  assert.equal(classifyTierFromFps(Number.NaN), 'low');
});

test('startup benchmark skips first 2 shader-compile spike frames and finishes after 1000ms', () => {
  const gov = new PerfGovernor();
  gov.startBenchmark();
  assert.equal(gov.benchmarking, true);

  // Feed 2 massive shader compile spike frames (120ms each — still under 250ms outlier cutoff)
  for (let i = 0; i < PERF_BENCHMARK_SKIP_FRAMES; i++) {
    const r = gov.recordFrame(120, true, 1000);
    assert.equal(r.finishedBenchmark, false);
  }

  // Feed smooth 16.6ms frames (~60 FPS) for ~1000ms
  let finished = false;
  for (let i = 0; i < 65; i++) {
    const r = gov.recordFrame(16.6, true, 2000);
    if (r.finishedBenchmark) {
      finished = true;
      assert.equal(r.newTier, 'high');
      assert.ok(r.avgFps >= 59);
      break;
    }
  }
  assert.equal(finished, true);
  assert.equal(gov.benchmarking, false);
  assert.equal(gov.tier, 'high');
});

test('benchmark selects MEDIUM for 45-54 FPS and LOW for <45 FPS', () => {
  const medGov = new PerfGovernor();
  medGov.startBenchmark();
  medGov.recordFrame(100, true);
  medGov.recordFrame(100, true);
  for (let i = 0; i < 55; i++) {
    medGov.recordFrame(20, true); // 50 FPS
  }
  assert.equal(medGov.benchmarking, false);
  assert.equal(medGov.tier, 'medium');

  const lowGov = new PerfGovernor();
  lowGov.startBenchmark();
  lowGov.recordFrame(100, true);
  lowGov.recordFrame(100, true);
  for (let i = 0; i < 40; i++) {
    lowGov.recordFrame(28, true); // ~35.7 FPS
  }
  assert.equal(lowGov.benchmarking, false);
  assert.equal(lowGov.tier, 'low');
});

test('runtime 45 FPS fallback drops tier after 2 consecutive 2s windows below 45 FPS', () => {
  const gov = new PerfGovernor({ mode: 'auto', tier: 'high', lastAvgFps: 60, lastAvgFrameMs: 16.7, benchmarkedAt: 1 });

  // Window 1: ~33 FPS (30ms * 67 = 2010ms) -> streak 1, NO change yet
  let changed = false;
  for (let i = 0; i < 67; i++) {
    changed = gov.recordFrame(30, true).changedTier || changed;
  }
  assert.equal(changed, false);
  assert.equal(gov.tier, 'high');

  // Window 2: ~33 FPS again -> streak 2 => HIGH -> MEDIUM
  let r2Changed = false;
  for (let i = 0; i < 67; i++) {
    const r = gov.recordFrame(30, true);
    if (r.changedTier) {
      r2Changed = true;
      assert.equal(r.newTier, 'medium');
    }
  }
  assert.equal(r2Changed, true);
  assert.equal(gov.tier, 'medium');

  // Two more low windows => MEDIUM -> LOW
  for (let i = 0; i < 134; i++) {
    gov.recordFrame(30, true);
  }
  assert.equal(gov.tier, 'low');

  // Single good frame dip reset verification (cannot drop below LOW)
  for (let i = 0; i < 134; i++) {
    const r = gov.recordFrame(35, true);
    assert.equal(r.changedTier, false);
  }
  assert.equal(gov.tier, 'low');
});

test('single momentary dip below 45 FPS does not downgrade when next window recovers', () => {
  const gov = new PerfGovernor({ mode: 'auto', tier: 'high', lastAvgFps: 60, lastAvgFrameMs: 16.7, benchmarkedAt: 1 });

  for (let i = 0; i < 67; i++) gov.recordFrame(30, true); // <45 FPS (streak 1)
  assert.equal(gov.tier, 'high');

  for (let i = 0; i < 100; i++) gov.recordFrame(20, true); // 50 FPS (resets streak!)
  assert.equal(gov.tier, 'high');

  for (let i = 0; i < 67; i++) gov.recordFrame(30, true); // <45 FPS (streak 1 again)
  assert.equal(gov.tier, 'high');
});

test('anti-flicker recovery requires sustained 58+ FPS and manual mode never auto-changes', () => {
  const gov = new PerfGovernor({ mode: 'auto', tier: 'low', lastAvgFps: 38, lastAvgFrameMs: 26, benchmarkedAt: 1 });

  // 5 windows at 60 FPS (10s) -> still LOW
  for (let i = 0; i < 605; i++) gov.recordFrame(16.6, true);
  assert.equal(gov.tier, 'low');

  // 6th window at 60 FPS (12s total) -> LOW -> MEDIUM
  for (let i = 0; i < 130; i++) gov.recordFrame(16.6, true);
  assert.equal(gov.tier, 'medium');

  // Manual HIGH never drops even under 30 FPS load
  gov.setMode('high');
  for (let i = 0; i < 300; i++) gov.recordFrame(40, true);
  assert.equal(gov.tier, 'high');
});

test('tier configs satisfy quality/performance hierarchy invariants', () => {
  const { high, medium, low } = PERF_TIER_CONFIGS;
  assert.equal(high.shadowsEnabled, true);
  assert.equal(high.shadowMapSize, 1024);
  assert.ok(high.shadowRadius > medium.shadowRadius);
  assert.equal(high.bloomEnabled, true);
  assert.equal(high.envMapEnabled, true);
  assert.equal(high.envReflectionMode, 'dynamic');
  assert.equal(high.puddleReflectionMode, 'realtime');
  assert.equal(high.muzzleFlashMode, 'soft');

  assert.equal(medium.shadowsEnabled, true);
  assert.equal(medium.shadowMapSize, 512);
  assert.ok(medium.shadowFrustumHalf < high.shadowFrustumHalf);
  assert.equal(medium.envReflectionMode, 'static');
  assert.equal(medium.puddleReflectionMode, 'static');
  assert.equal(medium.muzzleFlashMode, 'short');
  assert.ok(medium.muzzleFlashDuration < high.muzzleFlashDuration);
  assert.ok(medium.maxFireLights < high.maxFireLights);
  assert.ok(medium.maxInteriorLights < high.maxInteriorLights);

  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.shadowMapSize, 0);
  assert.equal(low.shadowFrustumHalf, 0);
  assert.equal(low.shadowRadius, 0);
  assert.equal(low.maxFireLights, 0);
  assert.equal(low.maxInteriorLights, 2);
  assert.equal(low.envMapEnabled, false);
  assert.equal(low.envReflectionMode, 'lite');
  assert.ok(low.vmEnvIntensity >= 0.85, 'LOW viewmodel must keep static envMap specular for gunmetal contrast');
  assert.equal(low.vmLocalLightsEnabled, false);
  assert.equal(low.puddleReflectionMode, 'off');
  assert.equal(low.muzzleFlashMode, 'sprite_only');
  assert.equal(low.vmMuzzleLightIntensity, 0);
  assert.equal(low.worldMuzzleLightIntensity, 0);
  assert.equal(low.postProcessEnabled, false);
  assert.ok(low.maxShells < medium.maxShells);
  assert.ok(low.maxDustParticles < medium.maxDustParticles);
  assert.equal(low.embersEnabled, false);
});

test('computeWeaponLocalLight reflects fire, ceiling lamps, indoor sun shading, and LOW isolation', () => {
  const fires = [{ x: -5, y: 0.9, z: 20, scale: 1.3, light: true }];
  const lamps = [{ x: 0, y: 4.2, z: -3.5, colorHex: 0xffe8cc, intensity: 6.2, distance: 42 }];
  const out: WeaponLocalLightOut = {
    sunFactor: 1,
    bounceIntensity: 0,
    bounceR: 1,
    bounceG: 1,
    bounceB: 1,
    bounceDirX: 0,
    bounceDirY: 1,
    bounceDirZ: 0,
  };

  // Outdoors near burning car on HIGH -> full sun + warm fire bounce pointing toward fire
  computeWeaponLocalLight(-2, 0, 20, false, 'high', 1.2, fires, lamps, out);
  assert.equal(out.sunFactor, 1.0);
  assert.ok(out.bounceIntensity > 0.5);
  assert.ok(out.bounceR > out.bounceB);
  assert.ok(out.bounceDirX < -0.5);

  // Inside HQ under ceiling lamp on MEDIUM -> attenuated sun + overhead ceiling bounce
  computeWeaponLocalLight(0, 0, -3.5, true, 'medium', 1.2, fires, lamps, out);
  assert.ok(out.sunFactor < 0.8);
  assert.ok(out.bounceIntensity > 0.5);
  assert.ok(out.bounceDirY > 0.8);

  // On LOW -> preserves full directional sun (1.0) and disables heavy local bounce light
  computeWeaponLocalLight(-2, 0, 20, true, 'low', 1.2, fires, lamps, out);
  assert.equal(out.sunFactor, 1.0);
  assert.equal(out.bounceIntensity, 0);
});

test('parseSavedPerfProfile validates corrupt data and formatPerfBadgeText matches requested format', () => {
  const safe = parseSavedPerfProfile('{bad json');
  assert.equal(safe.mode, 'auto');
  assert.equal(safe.tier, 'high');

  const valid = parseSavedPerfProfile(
    JSON.stringify({ mode: 'manual' as unknown, tier: 'low', lastAvgFps: 39.4, lastAvgFrameMs: 25.38, benchmarkedAt: 42 })
  );
  assert.equal(valid.mode, 'auto');
  assert.equal(valid.tier, 'low');
  assert.equal(valid.lastAvgFps, 39);

  assert.equal(
    formatPerfBadgeText({ mode: 'auto', tier: 'medium', benchmarking: false, fps: 51, frameMs: 19.6 }),
    '45+ Lock | Auto: MEDIUM | 51 FPS (20 ms)'
  );
  assert.equal(
    formatPerfBadgeText({ mode: 'low', tier: 'low', benchmarking: false, fps: 60, frameMs: 16.4 }),
    '45+ Lock | Manual: LOW | 60 FPS (16 ms)'
  );
});
