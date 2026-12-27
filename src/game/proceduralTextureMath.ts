/**
 * Pure deterministic procedural texture math:
 * - Seamless periodic 2D hash, value noise, and multi-octave FBM
 * - Seamless Voronoi cellular crack / stone-grain distance fields
 * - Pixel-buffer micro-grain, cavity AO + bevel highlight, 3x3 unsharp mask,
 *   and height-derived Bump & Roughness channel synthesis.
 *
 * Zero DOM / Three.js dependencies so all math is fast and unit-testable in Node.
 */

export function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return v | 0;
}

export function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

/**
 * Wrap integer coordinate into [0, period - 1].
 */
export function wrapInt(i: number, period: number): number {
  const m = i % period;
  return m < 0 ? m + period : m;
}

/**
 * Fast deterministic 2D integer hash returning [0, 1).
 */
export function tileHash2D(ix: number, iy: number, period: number, seed: number): number {
  const wx = wrapInt(ix, period);
  const wy = wrapInt(iy, period);
  let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Seamless tileable smoothstep-interpolated 2D value noise in [0, 1].
 * u, v are normalized UV coordinates in [0, 1].
 */
export function tileValueNoise2D(u: number, v: number, period: number, seed: number): number {
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = tileHash2D(x0, y0, period, seed);
  const n10 = tileHash2D(x0 + 1, y0, period, seed);
  const n01 = tileHash2D(x0, y0 + 1, period, seed);
  const n11 = tileHash2D(x0 + 1, y0 + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Seamless periodic Fractal Brownian Motion in [0, 1].
 */
export function tileFbm2D(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
  lacunarity = 2,
  gain = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileValueNoise2D(u, v, Math.max(1, Math.round(freq)), seed + o * 101) * amp;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Seamless tileable Voronoi edge metric (`edgeDist = sqrt(d2) - sqrt(d1)`).
 * Returns small values (~0) right along polygonal fracture / stone boundaries.
 */
export function tileVoronoiEdge(
  u: number,
  v: number,
  cells: number,
  seed: number
): { edge: number; cellVal: number } {
  const fx = u * cells;
  const fy = v * cells;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);

  let d1 = 1e9;
  let d2 = 1e9;
  let bestCell = 0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const jx = tileHash2D(cx, cy, cells, seed) * 0.78 + 0.11;
      const jy = tileHash2D(cx, cy, cells, seed + 53) * 0.78 + 0.11;
      const dx = cx + jx - fx;
      const dy = cy + jy - fy;
      const distSq = dx * dx + dy * dy;
      if (distSq < d1) {
        d2 = d1;
        d1 = distSq;
        bestCell = tileHash2D(cx, cy, cells, seed + 97);
      } else if (distSq < d2) {
        d2 = distSq;
      }
    }
  }

  return {
    edge: Math.sqrt(d2) - Math.sqrt(d1),
    cellVal: bestCell,
  };
}

/**
 * 3x3 wrap-around unsharp mask to sharpen micro-edges and surface detail cleanly
 * without clipping midtones or introducing seams on repeating textures.
 */
export function sharpenRgbaBuffer(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  amount = 0.45,
  wrap = true
): void {
  if (amount <= 0 || w < 3 || h < 3) return;
  const src = new Uint8ClampedArray(rgba);

  for (let y = 0; y < h; y++) {
    const ym = wrap ? (y === 0 ? h - 1 : y - 1) : Math.max(0, y - 1);
    const yp = wrap ? (y === h - 1 ? 0 : y + 1) : Math.min(h - 1, y + 1);

    for (let x = 0; x < w; x++) {
      const xm = wrap ? (x === 0 ? w - 1 : x - 1) : Math.max(0, x - 1);
      const xp = wrap ? (x === w - 1 ? 0 : x + 1) : Math.min(w - 1, x + 1);

      const idx = (y * w + x) * 4;
      const iL = (y * w + xm) * 4;
      const iR = (y * w + xp) * 4;
      const iU = (ym * w + x) * 4;
      const iD = (yp * w + x) * 4;

      for (let c = 0; c < 3; c++) {
        const center = src[idx + c];
        const avg = (src[iL + c] + src[iR + c] + src[iU + c] + src[iD + c]) * 0.25;
        const sharpened = center + (center - avg) * amount;
        rgba[idx + c] = clampByte(Math.round(sharpened));
      }
    }
  }
}

export interface PbrSynthesisOptions {
  seed?: number;
  microGrainStrength?: number; // Subtle high-freq grit intensity in RGB bytes (e.g. 6..18)
  aoStrength?: number; // Cavity darkening from height deltas (e.g. 0.45..1.1)
  edgeHighlightStrength?: number; // Raised lip brightening from height deltas (e.g. 0.15..0.5)
  sharpenAmount?: number; // 3x3 unsharp mask weight (e.g. 0.35..0.65)
  bumpContrast?: number; // Contrast multiplier around 128
  bumpSlopeBoost?: number; // Extra crisp derivative relief on height edges
  roughMin?: number; // Smooth end [0..255]
  roughMax?: number; // Rough crevice end [0..255]
  invertRoughFromHeight?: boolean; // Lower crevices -> rougher
  wrap?: boolean;
}

/**
 * Given an albedo RGBA buffer + normalized heightfield [0..1], in-place:
 * 1) Injects crisp tileable 1px/2px micro-grain & cavity AO + bevel highlights into albedo
 * 2) Applies wrap-safe 3x3 unsharp mask
 * 3) Synthesizes height-matched grayscale `bumpRgba` and `roughRgba` buffers.
 */
export function synthesizePbrFromHeightAndAlbedo(
  albedoRgba: Uint8ClampedArray,
  heightField: Float32Array,
  w: number,
  h: number,
  opts: PbrSynthesisOptions = {}
): { bumpRgba: Uint8ClampedArray; roughRgba: Uint8ClampedArray } {
  const seed = opts.seed ?? 1337;
  const grain = opts.microGrainStrength ?? 10;
  const aoStrength = opts.aoStrength ?? 0.65;
  const edgeHighlight = opts.edgeHighlightStrength ?? 0.24;
  const sharpen = opts.sharpenAmount ?? 0.42;
  const bumpContrast = opts.bumpContrast ?? 1.45;
  const bumpSlopeBoost = opts.bumpSlopeBoost ?? 95;
  const rMin = opts.roughMin ?? 170;
  const rMax = opts.roughMax ?? 248;
  const invRough = opts.invertRoughFromHeight ?? true;
  const wrap = opts.wrap ?? true;

  const total = w * h;
  const bumpRgba = new Uint8ClampedArray(total * 4);
  const roughRgba = new Uint8ClampedArray(total * 4);

  for (let y = 0; y < h; y++) {
    const ym = wrap ? (y === 0 ? h - 1 : y - 1) : Math.max(0, y - 1);
    const yp = wrap ? (y === h - 1 ? 0 : y + 1) : Math.min(h - 1, y + 1);
    const ym2 = wrap ? (y < 2 ? h + y - 2 : y - 2) : Math.max(0, y - 2);
    const yp2 = wrap ? (y >= h - 2 ? y + 2 - h : y + 2) : Math.min(h - 1, y + 2);

    for (let x = 0; x < w; x++) {
      const xm = wrap ? (x === 0 ? w - 1 : x - 1) : Math.max(0, x - 1);
      const xp = wrap ? (x === w - 1 ? 0 : x + 1) : Math.min(w - 1, x + 1);
      const xm2 = wrap ? (x < 2 ? w + x - 2 : x - 2) : Math.max(0, x - 2);
      const xp2 = wrap ? (x >= w - 2 ? x + 2 - w : x + 2) : Math.min(w - 1, x + 2);

      const p = y * w + x;
      const idx = p * 4;
      const hc = heightField[p];

      // Local height neighborhood average (2px ring) for cavity AO & bevel highlight
      const avgLocal =
        (heightField[y * w + xm2] +
          heightField[y * w + xp2] +
          heightField[ym2 * w + x] +
          heightField[yp2 * w + x] +
          heightField[y * w + xm] +
          heightField[y * w + xp] +
          heightField[ym * w + x] +
          heightField[yp * w + x]) *
        0.125;

      const delta = hc - avgLocal;
      // Crevices darken strongly; raised bevels catch subtle directional rim highlight
      const shadeMul =
        delta < 0
          ? Math.max(0.56, 1 + delta * aoStrength * 2.1)
          : Math.min(1.16, 1 + delta * edgeHighlight * 1.8);

      // 1px + 2px tileable crisp micro-grain
      const g1 = tileHash2D(x, y, w, seed) - 0.5;
      const g2 = tileHash2D(x >> 1, y >> 1, Math.max(1, w >> 1), seed + 71) - 0.5;
      const microDelta = (g1 * 0.65 + g2 * 0.35) * grain * 2;

      albedoRgba[idx] = clampByte(Math.round(albedoRgba[idx] * shadeMul + microDelta));
      albedoRgba[idx + 1] = clampByte(Math.round(albedoRgba[idx + 1] * shadeMul + microDelta));
      albedoRgba[idx + 2] = clampByte(Math.round(albedoRgba[idx + 2] * shadeMul + microDelta * 0.92));

      // Bump height + crisp high-frequency slope derivative
      const bumpBase = 128 + (hc - 0.5) * 255 * bumpContrast + delta * bumpSlopeBoost + g1 * 18;
      const bVal = clampByte(Math.round(bumpBase));
      bumpRgba[idx] = bVal;
      bumpRgba[idx + 1] = bVal;
      bumpRgba[idx + 2] = bVal;
      bumpRgba[idx + 3] = 255;

      // Roughness: crevices & fine dust are rougher; exposed worn peaks & ridges are slightly smoother
      const tRough = invRough ? 1 - clamp01(hc * 0.85 + g1 * 0.15) : clamp01(hc * 0.85 + g1 * 0.15);
      const rVal = clampByte(Math.round(rMin + tRough * (rMax - rMin)));
      roughRgba[idx] = rVal;
      roughRgba[idx + 1] = rVal;
      roughRgba[idx + 2] = rVal;
      roughRgba[idx + 3] = 255;
    }
  }

  if (sharpen > 0) {
    sharpenRgbaBuffer(albedoRgba, w, h, sharpen, wrap);
  }

  return { bumpRgba, roughRgba };
}
