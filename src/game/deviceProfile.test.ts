import assert from 'node:assert/strict';
import test from 'node:test';
import { clampAnisotropy, resolveDeviceProfile } from './deviceProfile';
import { mulberry32 } from './utils';

test('resolveDeviceProfile favors safe mobile-first defaults on coarse-pointer phones', () => {
  const mobile = resolveDeviceProfile({
    isSoftwareGl: false,
    coarsePointer: true,
    viewportWidth: 390,
    viewportHeight: 844,
    devicePixelRatio: 3,
    deviceMemoryGb: 6,
    hardwareConcurrency: 8,
  });
  assert.equal(mobile.isMobile, true);
  assert.equal(mobile.isLowEndMobile, false);
  assert.equal(mobile.initialPerfTier, 'medium');
  assert.equal(mobile.pixelRatio, 1.25);
  assert.equal(mobile.textureScale, 0.5);
  assert.equal(mobile.anisotropyCap, 4);
  assert.ok(mobile.hudEmitIntervalMs >= 100);
});

test('resolveDeviceProfile drops DPR cap further on low-memory phones', () => {
  const lowPhone = resolveDeviceProfile({
    isSoftwareGl: false,
    coarsePointer: true,
    viewportWidth: 360,
    viewportHeight: 740,
    devicePixelRatio: 2.5,
    deviceMemoryGb: 2,
    hardwareConcurrency: 4,
  });
  assert.equal(lowPhone.isLowEndMobile, true);
  assert.equal(lowPhone.pixelRatio, 1.0);
  assert.ok(lowPhone.smokePerFire <= 3);
  assert.ok(lowPhone.dustPoolSize <= 28);
});

test('resolveDeviceProfile keeps desktop quality high while capping bloom & HUD churn', () => {
  const desktop = resolveDeviceProfile({
    isSoftwareGl: false,
    coarsePointer: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    devicePixelRatio: 2,
    deviceMemoryGb: 16,
    hardwareConcurrency: 12,
  });
  assert.equal(desktop.isMobile, false);
  assert.equal(desktop.initialPerfTier, 'high');
  assert.equal(desktop.pixelRatio, 1.5);
  assert.equal(desktop.textureScale, 1);
  assert.equal(desktop.anisotropyCap, 8);
  assert.equal(desktop.bloomScale, 0.5);
  assert.equal(desktop.hudEmitIntervalMs, 100);
});

test('resolveDeviceProfile selects low tier and DPR 1 on software WebGL', () => {
  const sw = resolveDeviceProfile({
    isSoftwareGl: true,
    coarsePointer: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    devicePixelRatio: 2,
  });
  assert.equal(sw.initialPerfTier, 'low');
  assert.equal(sw.pixelRatio, 1);
  assert.equal(sw.isSoftwareGl, true);
});

test('clampAnisotropy bounds safely between 1 and device cap', () => {
  assert.equal(clampAnisotropy(16, 4), 4);
  assert.equal(clampAnisotropy(2, 8), 2);
  assert.equal(clampAnisotropy(0, 8), 1);
});

test('mulberry32 produces deterministic pseudo-random sequences', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 5; i++) {
    const va = a();
    assert.equal(va, b());
    assert.ok(va >= 0 && va < 1);
  }
});
