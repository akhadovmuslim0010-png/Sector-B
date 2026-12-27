import assert from 'node:assert/strict';
import test from 'node:test';
import {
  sharpenRgbaBuffer,
  synthesizePbrFromHeightAndAlbedo,
  tileFbm2D,
  tileValueNoise2D,
  tileVoronoiEdge,
} from './proceduralTextureMath.ts';

test('tileValueNoise2D and tileFbm2D are strictly periodic across UV boundaries (0 and 1)', () => {
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    const nU0 = tileValueNoise2D(0, t, 8, 42);
    const nU1 = tileValueNoise2D(1, t, 8, 42);
    assert.ok(Math.abs(nU0 - nU1) < 1e-6, `U seam mismatch at t=${t}: ${nU0} vs ${nU1}`);

    const fV0 = tileFbm2D(t, 0, 6, 4, 99);
    const fV1 = tileFbm2D(t, 1, 6, 4, 99);
    assert.ok(Math.abs(fV0 - fV1) < 1e-6, `V seam mismatch at t=${t}: ${fV0} vs ${fV1}`);
    assert.ok(fV0 >= 0 && fV0 <= 1, `FBM out of range: ${fV0}`);
  }
});

test('tileVoronoiEdge wraps seamlessly and produces valid non-negative edge distances', () => {
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.25) / 8;
    const a = tileVoronoiEdge(0, t, 5, 17);
    const b = tileVoronoiEdge(1, t, 5, 17);
    assert.ok(Math.abs(a.edge - b.edge) < 1e-6);
    assert.equal(a.cellVal, b.cellVal);
    assert.ok(a.edge >= 0);
  }
});

test('sharpenRgbaBuffer increases local edge contrast without corrupting uniform fields', () => {
  // Uniform 4x4 image remains unchanged
  const uniform = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < uniform.length; i += 4) {
    uniform[i] = 120;
    uniform[i + 1] = 110;
    uniform[i + 2] = 100;
    uniform[i + 3] = 255;
  }
  sharpenRgbaBuffer(uniform, 4, 4, 0.5, true);
  assert.equal(uniform[0], 120);
  assert.equal(uniform[1], 110);
  assert.equal(uniform[2], 100);

  // Sharp step increases contrast between bright center pixel and dark neighbors
  const step = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < step.length; i += 4) {
    step[i] = 80;
    step[i + 1] = 80;
    step[i + 2] = 80;
    step[i + 3] = 255;
  }
  const centerIdx = (1 * 4 + 1) * 4;
  step[centerIdx] = 140;
  step[centerIdx + 1] = 140;
  step[centerIdx + 2] = 140;
  sharpenRgbaBuffer(step, 4, 4, 0.5, true);
  assert.ok(step[centerIdx] > 140, `expected sharpened peak > 140, got ${step[centerIdx]}`);
});

test('synthesizePbrFromHeightAndAlbedo darkens cavities, brightens ridges, and generates valid bump/roughness', () => {
  const w = 8;
  const h = 8;
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      albedo[idx] = 120;
      albedo[idx + 1] = 110;
      albedo[idx + 2] = 100;
      albedo[idx + 3] = 255;
      // Flat plateau at 0.65, sharp crack crevice at x === 4, raised ridge at x === 2
      height[p] = x === 4 ? 0.1 : x === 2 ? 0.95 : 0.65;
    }
  }

  const { bumpRgba, roughRgba } = synthesizePbrFromHeightAndAlbedo(albedo, height, w, h, {
    seed: 7,
    microGrainStrength: 0,
    aoStrength: 0.9,
    edgeHighlightStrength: 0.3,
    sharpenAmount: 0.3,
    roughMin: 140,
    roughMax: 245,
    invertRoughFromHeight: true,
    wrap: true,
  });

  const creviceIdx = (3 * w + 4) * 4;
  const ridgeIdx = (3 * w + 2) * 4;
  const flatIdx = (3 * w + 6) * 4;

  // AO should darken crack crevice relative to flat plateau and ridge
  assert.ok(albedo[creviceIdx] < albedo[flatIdx], 'crevice albedo should be darkened by cavity AO');
  assert.ok(albedo[ridgeIdx] > albedo[flatIdx], 'ridge albedo should receive subtle bevel highlight');

  // Bump should be darker in crevice and brighter on ridge
  assert.ok(bumpRgba[creviceIdx] < bumpRgba[flatIdx]);
  assert.ok(bumpRgba[ridgeIdx] > bumpRgba[flatIdx]);

  // Roughness should be higher (rougher) in crevice than on raised worn ridge
  assert.ok(roughRgba[creviceIdx] > roughRgba[ridgeIdx]);
  assert.equal(roughRgba[creviceIdx + 3], 255);
});
