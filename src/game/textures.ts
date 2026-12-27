import * as THREE from 'three';
import {
  clamp01,
  clampByte,
  sharpenRgbaBuffer,
  synthesizePbrFromHeightAndAlbedo,
  tileFbm2D,
  tileHash2D,
  tileVoronoiEdge,
  type PbrSynthesisOptions,
} from './proceduralTextureMath';
import { mulberry32 } from './utils';

export interface GameTextureSet {
  terrainMap: THREE.Texture;
  terrainBump: THREE.Texture;
  terrainRough: THREE.Texture;
  asphaltMap: THREE.Texture;
  asphaltBump: THREE.Texture;
  asphaltRough: THREE.Texture;
  concreteMap: THREE.Texture;
  concreteBump: THREE.Texture;
  concreteRough: THREE.Texture;
  concreteDarkMap: THREE.Texture;
  rockMap: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  rockRough: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  barkRough: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  foliageBump: THREE.CanvasTexture;
  foliageRough: THREE.CanvasTexture;
  sandbagMap: THREE.CanvasTexture;
  sandbagBump: THREE.CanvasTexture;
  sandbagRough: THREE.CanvasTexture;
  rustCarMap: THREE.CanvasTexture;
  rustCarBump: THREE.CanvasTexture;
  rustCarRough: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodRough: THREE.CanvasTexture;
  gunMetalMap: THREE.CanvasTexture;
  gunMetalBump: THREE.CanvasTexture;
  camoMap: THREE.CanvasTexture;
  smokeMap: THREE.CanvasTexture;
  flameMap: THREE.CanvasTexture;
  emberMap: THREE.CanvasTexture;
  muzzleMap: THREE.CanvasTexture;
  holoReticleMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  puddleMap: THREE.CanvasTexture;
  dispose: () => void;
}


function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function drawNoiseBlotches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  minR: number,
  maxR: number,
  colorFn: (r: number) => string,
  rand: () => number
) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = minR + rand() * (maxR - minR);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, colorFn(rand()));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

type PixelShaderFn = (
  x: number,
  y: number,
  u: number,
  v: number,
  outRgb: [number, number, number]
) => number; // returns normalized height [0..1]

function buildProceduralPbrTriplet(
  baseW: number,
  baseH: number,
  aniso: number,
  repeatX: number,
  repeatY: number,
  shader: PixelShaderFn,
  pbrOpts: PbrSynthesisOptions,
  reg: <T extends THREE.Texture>(t: T) => T,
  resolutionScale = 1
): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
  albedoCanvas: HTMLCanvasElement;
  albedoData: Uint8ClampedArray;
} {
  const w = Math.max(128, Math.round(baseW * resolutionScale));
  const h = Math.max(128, Math.round(baseH * resolutionScale));
  const [aC, aCtx] = makeCanvas(w, h);
  const [bC, bCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  const aImg = aCtx.createImageData(w, h);
  const aData = aImg.data;
  const heightField = new Float32Array(w * h);
  const rgb: [number, number, number] = [0, 0, 0];
  const invW = 1 / w;
  const invH = 1 / h;

  for (let y = 0; y < h; y++) {
    const v = y * invH;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const u = x * invW;
      const p = rowOff + x;
      const height = shader(x, y, u, v, rgb);
      heightField[p] = clamp01(height);
      const idx = p * 4;
      aData[idx] = clampByte(rgb[0]);
      aData[idx + 1] = clampByte(rgb[1]);
      aData[idx + 2] = clampByte(rgb[2]);
      aData[idx + 3] = 255;
    }
  }

  const { bumpRgba, roughRgba } = synthesizePbrFromHeightAndAlbedo(aData, heightField, w, h, pbrOpts);

  aCtx.putImageData(aImg, 0, 0);
  const bImg = bCtx.createImageData(w, h);
  bImg.data.set(bumpRgba);
  bCtx.putImageData(bImg, 0, 0);

  const rImg = rCtx.createImageData(w, h);
  rImg.data.set(roughRgba);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: reg(finishTexture(aC, true, aniso, repeatX, repeatY, true)),
    bump: reg(finishTexture(bC, false, aniso, repeatX, repeatY, true)),
    rough: reg(finishTexture(rC, false, aniso, repeatX, repeatY, true)),
    albedoCanvas: aC,
    albedoData: aData,
  };
}

export function createGameTextures(maxAnisotropy: number, resolutionScale: 0.5 | 1 = 1): GameTextureSet {
  const aniso = Math.max(1, Math.min(16, maxAnisotropy));
  const all: THREE.Texture[] = [];
  const reg = <T extends THREE.Texture>(t: T): T => {
    all.push(t);
    return t;
  };
  const buildTriplet: typeof buildProceduralPbrTriplet = (
    w,
    h,
    a,
    rx,
    ry,
    shader,
    opts,
    r
  ) => buildProceduralPbrTriplet(w, h, a, rx, ry, shader, opts, r, resolutionScale);

  // 0. High-definition Arid Rocky Earth / Gravel / Cracked Clay / Dry Grass Turf (512x512 desktop / 256x256 mobile)
  const terrainPbr = buildTriplet(
    512,
    512,
    aniso,
    76,
    76,
    (_x, _y, u, v, rgb) => {
      const macro = tileFbm2D(u, v, 4, 3, 41);
      const detail = tileFbm2D(u, v, 16, 3, 47);
      const fine = tileFbm2D(u, v, 48, 2, 53);

      // Polygonal mud cracks & embedded stone gravel pebbles
      const mud = tileVoronoiEdge(u, v, 9, 61);
      const pebbles = tileVoronoiEdge(u + detail * 0.015, v + detail * 0.015, 22, 67);
      const crackFactor = mud.edge < 0.055 ? (0.055 - mud.edge) / 0.055 : 0;
      const isPebble = pebbles.cellVal > 0.72 && pebbles.edge > 0.09;

      // Dry olive-ochre grass tufts clustered gently by macro FBM
      const grassMask = clamp01((macro - 0.56) * 3.1) * clamp01((detail - 0.42) * 2.2);

      // Base warm arid soil + sand ripples
      let r = 104 + macro * 34 + (detail - 0.5) * 26 + (fine - 0.5) * 18;
      let g = 88 + macro * 28 + (detail - 0.5) * 22 + (fine - 0.5) * 16;
      let b = 64 + macro * 20 + (detail - 0.5) * 16 + (fine - 0.5) * 12;

      // Blend crisp dry scrub grass blades
      if (grassMask > 0.01) {
        const blade = fine > 0.52 ? 1.08 : 0.88;
        r = r * (1 - grassMask) + (78 * blade) * grassMask;
        g = g * (1 - grassMask) + (86 * blade) * grassMask;
        b = b * (1 - grassMask) + (48 * blade) * grassMask;
      }

      // Embedded sharp gravel pebbles
      let h = 0.48 + (macro - 0.5) * 0.16 + (detail - 0.5) * 0.18 + (fine - 0.5) * 0.12;
      if (isPebble) {
        const pShade = 0.82 + pebbles.cellVal * 0.42;
        r = 128 * pShade + (fine - 0.5) * 16;
        g = 114 * pShade + (fine - 0.5) * 14;
        b = 94 * pShade + (fine - 0.5) * 12;
        h += 0.24 * clamp01(pebbles.edge * 4.5);
      }

      // Mud crack grooves
      if (crackFactor > 0) {
        const dark = 1 - crackFactor * 0.46;
        r *= dark;
        g *= dark;
        b *= dark;
        h -= crackFactor * 0.28;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return h + grassMask * 0.09;
    },
    {
      seed: 410,
      microGrainStrength: 13,
      aoStrength: 0.78,
      edgeHighlightStrength: 0.28,
      sharpenAmount: 0.52,
      bumpContrast: 1.65,
      bumpSlopeBoost: 115,
      roughMin: 186,
      roughMax: 252,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 1. High-definition Battlefield Asphalt with Crisp Granite Aggregate & Realistic Broken Cracks (512x512 seamless)
  const asphaltPbr = buildTriplet(
    512,
    512,
    aniso,
    6,
    14,
    (_x, _y, u, v, rgb) => {
      const macro = tileFbm2D(u, v, 4, 3, 101);
      const mid = tileFbm2D(u, v, 18, 2, 107);
      const grit = tileHash2D(Math.floor(u * 512), Math.floor(v * 512), 512, 113);
      const coarseGrit = tileHash2D(Math.floor(u * 256), Math.floor(v * 256), 256, 127);

      // Intermittent natural stress fractures (broken by macro mask so they don't form closed polygon nets)
      const warpU = u + (macro - 0.5) * 0.09 + (mid - 0.5) * 0.025;
      const warpV = v + (mid - 0.5) * 0.09 + (macro - 0.5) * 0.025;
      const crk1 = tileVoronoiEdge(warpU, warpV, 3, 131);
      const crk2 = tileVoronoiEdge(warpU * 1.2, warpV * 0.85, 8, 139);

      const crackMask = clamp01((macro - 0.42) * 3.8);
      const crackMain = crk1.edge < 0.014 ? ((0.014 - crk1.edge) / 0.014) * crackMask : 0;
      const crackHair = crk2.edge < 0.012 ? ((0.012 - crk2.edge) / 0.012) * clamp01((mid - 0.48) * 3.2) : 0;
      const crackTotal = Math.max(crackMain, crackHair * 0.65);

      // Subtle oil sheen, tire-track polish & windblown shoulder dust
      const tireLane = 0.5 + 0.5 * Math.cos(u * Math.PI * 4);
      const oilPatch = clamp01((0.35 - macro) * 2.8);
      const dustDrift = clamp01((macro - 0.65) * 2.6) * clamp01(mid * 1.4);

      // Crisp salt-and-pepper crushed granite/basalt aggregate chips
      let chipDelta = (coarseGrit - 0.5) * 24 + (grit - 0.5) * 32;
      if (grit > 0.86) chipDelta += 28;
      else if (grit < 0.12) chipDelta -= 16;

      let r = 52 + (mid - 0.5) * 14 + chipDelta - tireLane * 5;
      let g = 50 + (mid - 0.5) * 13 + chipDelta - tireLane * 5;
      let b = 47 + (mid - 0.5) * 12 + chipDelta - tireLane * 4;

      if (oilPatch > 0) {
        const k = 1 - oilPatch * 0.28;
        r *= k;
        g *= k;
        b *= k;
      }
      if (dustDrift > 0) {
        r = r * (1 - dustDrift * 0.36) + 122 * (dustDrift * 0.36);
        g = g * (1 - dustDrift * 0.36) + 106 * (dustDrift * 0.36);
        b = b * (1 - dustDrift * 0.36) + 82 * (dustDrift * 0.36);
      }

      let h = 0.56 + (coarseGrit - 0.5) * 0.2 + (grit - 0.5) * 0.2 + (mid - 0.5) * 0.08;
      if (crackTotal > 0) {
        const dark = 1 - crackTotal * 0.62;
        r *= dark;
        g *= dark;
        b *= dark;
        h -= crackTotal * 0.34;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return h - oilPatch * 0.04;
    },
    {
      seed: 1010,
      microGrainStrength: 16,
      aoStrength: 0.68,
      edgeHighlightStrength: 0.22,
      sharpenAmount: 0.6,
      bumpContrast: 1.75,
      bumpSlopeBoost: 115,
      roughMin: 136,
      roughMax: 244,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 2. Architectural Reinforced Concrete + Formwork Seams + Exposed Brick Chips + Tie-Bolt AO (512x512 seamless)
  // Normalized mid-light base (#a8a094) so darker building wallColor tints stay crisp and readable in shadow!
  const concretePbr = buildTriplet(
    512,
    512,
    aniso,
    1,
    1,
    (x, y, u, v, rgb) => {
      const macro = tileFbm2D(u, v, 5, 3, 202);
      const mid = tileFbm2D(u, v, 18, 2, 211);
      const spall = tileFbm2D(u, v, 7, 3, 223);
      const pore = tileHash2D(x, y, 512, 229);

      // Poured architectural panel grid (128x64px slabs)
      const modY = y & 63;
      const modX = x & 127;
      const horizSeam = modY <= 1 || modY === 63;
      const vertSeam = modX <= 1;
      const seamBevel = modY === 2 || modX === 2;

      // Formwork tie-bolt dimples inside each panel
      const bx = (x % 128) - 64;
      const by = (y % 64) - 32;
      const boltDistSq = bx * bx + by * by;
      const inBolt = boltDistSq < 11;

      // Vertical water-grime streaks hanging from seams & bolts
      const grimeStreak = tileFbm2D(u * 4.5, v * 0.45, 8, 2, 241);
      const streakMask = clamp01((grimeStreak - 0.54) * 2.5) * (0.45 + 0.55 * (1 - (y & 63) / 64));

      // Warped hairline concrete cracks
      const crk = tileVoronoiEdge(u + (mid - 0.5) * 0.03, v + (macro - 0.5) * 0.03, 6, 251);
      const crack = crk.edge < 0.02 ? (0.02 - crk.edge) / 0.02 : 0;

      // Normalized bright architectural concrete base so wallColor multipliers preserve panel & brick detail
      let r = 166 + (macro - 0.5) * 28 + (mid - 0.5) * 22;
      let g = 158 + (macro - 0.5) * 26 + (mid - 0.5) * 20;
      let b = 144 + (macro - 0.5) * 24 + (mid - 0.5) * 18;
      let h = 0.62 + (macro - 0.5) * 0.12 + (mid - 0.5) * 0.1;

      // Exposed blast-spalled brick underlayment in weathered zones
      if (spall > 0.72) {
        const expose = clamp01((spall - 0.72) * 7.0);
        const row = Math.floor(y / 14);
        const brickOff = (row & 1) * 18;
        const bModY = y % 14;
        const bModX = (x + brickOff) % 36;
        const isMortar = bModY <= 1 || bModX <= 1;
        const brickHash = tileHash2D(Math.floor((x + brickOff) / 36), row, 32, 263);

        const br = isMortar ? 92 : 168 + brickHash * 42;
        const bg = isMortar ? 84 : 108 + brickHash * 28;
        const bb = isMortar ? 76 : 84 + brickHash * 20;

        r = r * (1 - expose) + br * expose;
        g = g * (1 - expose) + bg * expose;
        b = b * (1 - expose) + bb * expose;
        h = h - expose * (isMortar ? 0.34 : 0.16);
      }

      // Micro air-pocket pores
      if (pore < 0.045) {
        r *= 0.74;
        g *= 0.74;
        b *= 0.74;
        h -= 0.18;
      }

      // Weathering grime streaks
      if (streakMask > 0.01) {
        const d = 1 - streakMask * 0.24;
        r *= d;
        g *= d;
        b *= d;
      }

      // Panel joints & beveled top edges
      if (horizSeam || vertSeam) {
        r *= 0.6;
        g *= 0.6;
        b *= 0.6;
        h -= 0.26;
      } else if (seamBevel) {
        r *= 1.1;
        g *= 1.1;
        b *= 1.1;
        h += 0.08;
      }

      if (inBolt) {
        const rim = boltDistSq > 5;
        r *= rim ? 0.62 : 0.45;
        g *= rim ? 0.56 : 0.42;
        b *= rim ? 0.5 : 0.38;
        h -= rim ? 0.2 : 0.35;
      }

      if (crack > 0) {
        const cd = 1 - crack * 0.54;
        r *= cd;
        g *= cd;
        b *= cd;
        h -= crack * 0.34;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return h;
    },
    {
      seed: 2020,
      microGrainStrength: 13,
      aoStrength: 0.85,
      edgeHighlightStrength: 0.34,
      sharpenAmount: 0.54,
      bumpContrast: 1.65,
      bumpSlopeBoost: 112,
      roughMin: 174,
      roughMax: 248,
      invertRoughFromHeight: true,
    },
    reg
  );

  // Dark concrete variant derived directly in <2ms (keeps panel seams, brick spalls, and blast scorch)
  const conW = concretePbr.albedoCanvas.width;
  const conH = concretePbr.albedoCanvas.height;
  const [conDC, conDCtx] = makeCanvas(conW, conH);
  const conDImg = conDCtx.createImageData(conW, conH);
  const srcC = concretePbr.albedoData;
  const dstC = conDImg.data;
  for (let y = 0; y < conH; y++) {
    const v = y / conH;
    for (let x = 0; x < conW; x++) {
      const i = (y * conW + x) * 4;
      const scorch = tileFbm2D(x / conW, v, 4, 2, 277);
      const mul = 0.58 - clamp01((scorch - 0.55) * 0.42) * 0.14;
      dstC[i] = clampByte(Math.round(srcC[i] * mul));
      dstC[i + 1] = clampByte(Math.round(srcC[i + 1] * (mul * 0.98)));
      dstC[i + 2] = clampByte(Math.round(srcC[i + 2] * (mul * 0.95)));
      dstC[i + 3] = 255;
    }
  }
  sharpenRgbaBuffer(dstC, conW, conH, 0.25, true);
  conDCtx.putImageData(conDImg, 0, 0);
  const concreteDarkMap = reg(finishTexture(conDC, true, aniso, 1, 1));

  // 3. Fractured Arid Mountain Rock / Boulder Texture (512x512 seamless, NEW!)
  const rockPbr = buildTriplet(
    512,
    512,
    aniso,
    2,
    2,
    (_x, _y, u, v, rgb) => {
      const macro = tileFbm2D(u, v, 4, 3, 311);
      const mid = tileFbm2D(u, v, 14, 3, 317);
      const strataCoord = (u * 2 + v * 3 + macro * 0.85) * 5.0;
      const strata = 0.5 + 0.5 * Math.sin(strataCoord * Math.PI * 2);

      // Sharp jagged cleavage blocks
      const frac1 = tileVoronoiEdge(u + (macro - 0.5) * 0.08, v + (mid - 0.5) * 0.08, 6, 331);
      const frac2 = tileVoronoiEdge(u + (mid - 0.5) * 0.04, v + (macro - 0.5) * 0.04, 15, 337);
      const ridge = clamp01(frac1.edge * 2.8) * 0.65 + clamp01(frac2.edge * 3.4) * 0.35;
      const crack = frac1.edge < 0.05 ? (0.05 - frac1.edge) / 0.05 : 0;

      // Sandstone/granite base modulated by cell shading & sedimentary strata
      const cellTint = 0.84 + frac1.cellVal * 0.28;
      let r = (138 + strata * 26 + (mid - 0.5) * 28) * cellTint;
      let g = (122 + strata * 22 + (mid - 0.5) * 24) * cellTint;
      let b = (100 + strata * 16 + (mid - 0.5) * 20) * cellTint;

      // Occasional warm desert lichen flecks on upward ridges
      const lichen = clamp01((macro - 0.66) * 4.5) * clamp01((ridge - 0.55) * 2.5);
      if (lichen > 0.01) {
        r = r * (1 - lichen * 0.5) + 124 * (lichen * 0.5);
        g = g * (1 - lichen * 0.5) + 126 * (lichen * 0.5);
        b = b * (1 - lichen * 0.5) + 76 * (lichen * 0.5);
      }

      if (crack > 0) {
        const d = 1 - crack * 0.56;
        r *= d;
        g *= d;
        b *= d;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return clamp01(0.28 + ridge * 0.48 + strata * 0.14 - crack * 0.35);
    },
    {
      seed: 3110,
      microGrainStrength: 15,
      aoStrength: 0.92,
      edgeHighlightStrength: 0.38,
      sharpenAmount: 0.56,
      bumpContrast: 1.85,
      bumpSlopeBoost: 135,
      roughMin: 168,
      roughMax: 248,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 4. Deep-Fissured Mediterranean Pine / Cypress Bark (256x512 seamless, NEW!)
  const barkPbr = buildTriplet(
    256,
    512,
    aniso,
    2,
    2,
    (_x, _y, u, v, rgb) => {
      const warp = tileFbm2D(u, v, 4, 2, 401);
      const ridgeNoise = tileFbm2D(u + (warp - 0.5) * 0.09, v * 0.35, 14, 3, 409);
      const fineFiber = tileFbm2D(u * 2, v, 24, 2, 419);

      // Vertical bark plates separated by deep longitudinal furrows
      const platePattern = Math.abs(Math.sin((u * 9 + (warp - 0.5) * 1.4) * Math.PI));
      const plateHeight = Math.pow(platePattern, 0.55) * 0.65 + ridgeNoise * 0.35;
      const inFissure = platePattern < 0.22;

      let r = 74 + plateHeight * 56 + (fineFiber - 0.5) * 20;
      let g = 56 + plateHeight * 44 + (fineFiber - 0.5) * 16;
      let b = 42 + plateHeight * 32 + (fineFiber - 0.5) * 12;

      // Subtle weathered silvery-grey outer bark highlight on topmost ridges
      if (plateHeight > 0.78) {
        const hi = (plateHeight - 0.78) * 3.2;
        r += hi * 24;
        g += hi * 22;
        b += hi * 18;
      }
      if (inFissure) {
        r *= 0.54;
        g *= 0.52;
        b *= 0.5;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return clamp01(plateHeight * 0.85 + fineFiber * 0.15 - (inFissure ? 0.2 : 0));
    },
    {
      seed: 4010,
      microGrainStrength: 13,
      aoStrength: 0.95,
      edgeHighlightStrength: 0.35,
      sharpenAmount: 0.55,
      bumpContrast: 1.9,
      bumpSlopeBoost: 130,
      roughMin: 192,
      roughMax: 252,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 5. Crisp Evergreen Pine Needle / Foliage Bough Texture (512x512 seamless, NEW!)
  // Uses neutral-bright olive-sage albedo so instanced `leafColor` & `bushCol` multipliers stay vivid & crisp!
  const [folC, folCtx] = makeCanvas(512, 512);
  const rFol = mulberry32(509);
  folCtx.fillStyle = '#8b997a';
  folCtx.fillRect(0, 0, 512, 512);

  // Draw dense wrap-around pine needle rosettes + twig shadows
  for (let i = 0; i < 620; i++) {
    const cx = rFol() * 512;
    const cy = rFol() * 512;
    const rad = 12 + rFol() * 20;
    const shade = 125 + Math.floor(rFol() * 105);
    const needleCount = 12 + Math.floor(rFol() * 8);
    // Tile wrap offsets near borders so canopy UV edges never seam
    for (const ox of [-512, 0, 512]) {
      if (cx + ox < -rad || cx + ox > 512 + rad) continue;
      for (const oy of [-512, 0, 512]) {
        if (cy + oy < -rad || cy + oy > 512 + rad) continue;
        const px = cx + ox;
        const py = cy + oy;
        // Dark interior pocket shadow
        folCtx.fillStyle = 'rgba(42, 52, 34, 0.35)';
        folCtx.beginPath();
        folCtx.arc(px, py, rad * 0.45, 0, Math.PI * 2);
        folCtx.fill();

        folCtx.strokeStyle = `rgb(${Math.round(shade * 0.88)},${shade},${Math.round(shade * 0.74)})`;
        folCtx.lineWidth = 1.6 + rFol() * 1.1;
        for (let n = 0; n < needleCount; n++) {
          const ang = (n / needleCount) * Math.PI * 2 + rFol() * 0.25;
          const len = rad * (0.65 + rFol() * 0.45);
          folCtx.beginPath();
          folCtx.moveTo(px, py);
          folCtx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
          folCtx.stroke();
        }
      }
    }
  }
  const folImg = folCtx.getImageData(0, 0, 512, 512);
  const folHeight = new Float32Array(512 * 512);
  for (let i = 0; i < 512 * 512; i++) {
    const idx = i * 4;
    const py = i >> 9;
    // Tiered conifer branch shelf shadow every ~128px vertically for layered pine silhouette
    const boughTier = 0.84 + 0.16 * Math.sin((py / 512) * Math.PI * 8);
    folImg.data[idx] = clampByte(Math.round(folImg.data[idx] * boughTier));
    folImg.data[idx + 1] = clampByte(Math.round(folImg.data[idx + 1] * boughTier));
    folImg.data[idx + 2] = clampByte(Math.round(folImg.data[idx + 2] * boughTier));
    folHeight[i] = clamp01((folImg.data[idx + 1] - 55) / 185);
  }
  const folSynthesized = synthesizePbrFromHeightAndAlbedo(folImg.data, folHeight, 512, 512, {
    seed: 5090,
    microGrainStrength: 13,
    aoStrength: 0.82,
    edgeHighlightStrength: 0.36,
    sharpenAmount: 0.58,
    bumpContrast: 1.75,
    bumpSlopeBoost: 115,
    roughMin: 185,
    roughMax: 248,
    invertRoughFromHeight: true,
    wrap: true,
  });
  folCtx.putImageData(folImg, 0, 0);
  const [folBC, folBCtx] = makeCanvas(512, 512);
  const folBImg = folBCtx.createImageData(512, 512);
  folBImg.data.set(folSynthesized.bumpRgba);
  folBCtx.putImageData(folBImg, 0, 0);
  const [folRC, folRCtx] = makeCanvas(512, 512);
  const folRImg = folRCtx.createImageData(512, 512);
  folRImg.data.set(folSynthesized.roughRgba);
  folRCtx.putImageData(folRImg, 0, 0);
  const foliageMap = reg(finishTexture(folC, true, aniso, 4, 3));
  const foliageBump = reg(finishTexture(folBC, false, aniso, 4, 3));
  const foliageRough = reg(finishTexture(folRC, false, aniso, 4, 3));

  // 6. High-Definition Woven Burlap Sandbag Texture (512x512 seamless)
  const sandbagPbr = buildTriplet(
    512,
    512,
    aniso,
    2.5,
    2.5,
    (x, y, u, v, rgb) => {
      const grime = tileFbm2D(u, v, 5, 2, 303);
      const warpPhase = (x % 8) / 8;
      const weftPhase = (y % 8) / 8;
      const checker = ((x >> 3) + (y >> 3)) & 1;

      const warpWave = Math.sin(warpPhase * Math.PI);
      const weftWave = Math.sin(weftPhase * Math.PI);
      const fiberNoise = tileHash2D(x, y, 512, 319) * 0.14;
      const weaveHeight = checker === 0 ? warpWave * 0.72 + weftWave * 0.25 : weftWave * 0.72 + warpWave * 0.25;

      // Central bag stitching seam across v ~ 0.5
      const nearStitch = Math.abs(v - 0.5) < 0.02;
      const stitchHole = nearStitch && (x & 15) < 4;

      const baseShade = 0.76 + weaveHeight * 0.34 - grime * 0.22 + fiberNoise;
      let r = 132 * baseShade;
      let g = 114 * baseShade;
      let b = 84 * baseShade;
      let h = 0.25 + weaveHeight * 0.65 - grime * 0.08;

      if (stitchHole) {
        r *= 0.45;
        g *= 0.44;
        b *= 0.42;
        h -= 0.28;
      } else if (nearStitch && (x & 15) >= 4 && (x & 15) <= 12) {
        // Raised twine stitch thread
        r *= 1.15;
        g *= 1.13;
        b *= 1.08;
        h += 0.18;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return h;
    },
    {
      seed: 3030,
      microGrainStrength: 10,
      aoStrength: 0.88,
      edgeHighlightStrength: 0.32,
      sharpenAmount: 0.48,
      bumpContrast: 1.7,
      bumpSlopeBoost: 110,
      roughMin: 205,
      roughMax: 252,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 7. Streaked Scorched & Oxidized Sheet-Metal for Wrecked Cars & Containers (512x512 seamless)
  const rustCarPbr = buildTriplet(
    512,
    512,
    aniso,
    1.5,
    1.5,
    (x, y, u, v, rgb) => {
      const rustRun = tileFbm2D(u * 0.8, v * 2.2, 8, 3, 404);
      const flakeFbm = tileFbm2D(u, v, 24, 3, 412);
      const soot = tileFbm2D(u, v * 1.6, 5, 2, 421);
      const scratch = tileHash2D(x >> 2, y, 512, 433);

      // Subtle sheet-metal panel seam + rivets
      const panelSeam = (x & 255) <= 1 || (y & 255) <= 1;
      const rustMix = rustRun * 0.56 + flakeFbm * 0.44;
      const isRust = rustMix > 0.55;
      const paintEdge = Math.abs(rustMix - 0.55) < 0.022;

      // Weathered charcoal-slate vehicle paint vs realistic muted iron-oxide rust streaks
      let r = 88 + (flakeFbm - 0.5) * 22;
      let g = 86 + (flakeFbm - 0.5) * 20;
      let b = 81 + (flakeFbm - 0.5) * 18;
      let h = 0.72 + (scratch - 0.5) * 0.09;

      if (isRust) {
        const deep = clamp01((rustMix - 0.55) * 3.4);
        r = 104 - deep * 30 + (flakeFbm - 0.5) * 34;
        g = 62 - deep * 20 + (flakeFbm - 0.5) * 22;
        b = 40 - deep * 14 + (flakeFbm - 0.5) * 14;
        h = 0.36 + flakeFbm * 0.28;
      } else if (paintEdge) {
        r += 20;
        g += 19;
        b += 17;
        h = 0.86;
      }

      if (soot > 0.56) {
        const s = clamp01((soot - 0.56) * 2.2);
        r *= 1 - s * 0.46;
        g *= 1 - s * 0.48;
        b *= 1 - s * 0.49;
      }
      if (panelSeam) {
        r *= 0.52;
        g *= 0.52;
        b *= 0.52;
        h = 0.16;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return h;
    },
    {
      seed: 4040,
      microGrainStrength: 13,
      aoStrength: 0.86,
      edgeHighlightStrength: 0.34,
      sharpenAmount: 0.54,
      bumpContrast: 1.75,
      bumpSlopeBoost: 120,
      roughMin: 112,
      roughMax: 246,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 8. Heavy Military Crate Planks with Bevel Seams, Wood Grain Rings & Nail Dimples (512x512 seamless)
  const woodPbr = buildTriplet(
    512,
    512,
    aniso,
    1,
    1,
    (x, y, u, v, rgb) => {
      const plankIdx = Math.floor(v * 8);
      const plankV = (v * 8) - plankIdx;
      const plankSeed = tileHash2D(plankIdx, 0, 8, 505);
      const seam = plankV < 0.045 || plankV > 0.955;
      const bevel = !seam && (plankV < 0.085 || plankV > 0.915);

      // Stretched horizontal wood grain + knot swirl per plank
      const grainWarp = tileFbm2D(u, v * 4 + plankSeed, 6, 2, 517);
      const ring = 0.5 + 0.5 * Math.sin(((plankV + grainWarp * 0.38) * 14 + plankSeed * 6) * Math.PI);
      const fineStreaks = tileFbm2D(u * 0.45, v * 12, 16, 2, 523);

      // Nail heads near board ends (x near 28 or 484)
      const nailDist = Math.min(
        Math.hypot(x - 26, plankV * 64 - 16),
        Math.hypot(x - 26, plankV * 64 - 48),
        Math.hypot(x - 486, plankV * 64 - 16),
        Math.hypot(x - 486, plankV * 64 - 48)
      );
      const isNail = nailDist < 4.2;

      const tone = 0.84 + plankSeed * 0.24;
      let r = (122 + ring * 26 + (fineStreaks - 0.5) * 22) * tone;
      let g = (90 + ring * 20 + (fineStreaks - 0.5) * 16) * tone;
      let b = (56 + ring * 13 + (fineStreaks - 0.5) * 10) * tone;
      let h = 0.62 + ring * 0.16 + (fineStreaks - 0.5) * 0.12;

      if (seam) {
        r *= 0.36;
        g *= 0.35;
        b *= 0.33;
        h = 0.12;
      } else if (bevel) {
        r *= 1.09;
        g *= 1.08;
        b *= 1.05;
        h = 0.78;
      }
      if (isNail) {
        const outer = nailDist > 2.8;
        r = outer ? r * 0.5 : 68;
        g = outer ? g * 0.5 : 70;
        b = outer ? b * 0.5 : 72;
        h = outer ? 0.35 : 0.86;
      }

      rgb[0] = r;
      rgb[1] = g;
      rgb[2] = b;
      return h;
    },
    {
      seed: 5050,
      microGrainStrength: 10,
      aoStrength: 0.88,
      edgeHighlightStrength: 0.3,
      sharpenAmount: 0.5,
      bumpContrast: 1.7,
      bumpSlopeBoost: 115,
      roughMin: 175,
      roughMax: 245,
      invertRoughFromHeight: true,
    },
    reg
  );

  // 9. Anodized brushed gunmetal (hero M4A1-X receiver — preserved dark contrast!)
  const [gmC, gmCtx] = makeCanvas(256, 256);
  const [gmBC, gmBCtx] = makeCanvas(256, 256);
  const rGm = mulberry32(606);
  gmCtx.fillStyle = '#1b1d21';
  gmCtx.fillRect(0, 0, 256, 256);
  gmBCtx.fillStyle = '#808080';
  gmBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const y = rGm() * 256;
    const bright = 35 + Math.floor(rGm() * 36);
    gmCtx.fillStyle = `rgba(${bright},${bright + 2},${bright + 5},0.22)`;
    gmCtx.fillRect(0, y, 256, 1);
    const bv = 100 + Math.floor(rGm() * 55);
    gmBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.25)`;
    gmBCtx.fillRect(0, y, 256, 1);
  }
  drawNoiseBlotches(gmCtx, 256, 256, 24, 12, 42, () => 'rgba(88,92,98,0.16)', rGm);
  for (let i = 0; i < 40; i++) {
    const x = rGm() * 256;
    const y = rGm() * 256;
    gmCtx.strokeStyle = 'rgba(130,136,142,0.16)';
    gmCtx.lineWidth = 0.8;
    gmCtx.beginPath();
    gmCtx.moveTo(x, y);
    gmCtx.lineTo(x + (rGm() - 0.5) * 18, y + (rGm() - 0.5) * 6);
    gmCtx.stroke();
  }
  const gunMetalMap = reg(finishTexture(gmC, true, aniso, 1, 1));
  const gunMetalBump = reg(finishTexture(gmBC, false, aniso, 1, 1));

  // 10. Crisp Tactical Combat Uniform Fabric Camo + Ripstop Micro-Weave (512x512)
  const [cmC, cmCtx] = makeCanvas(512, 512);
  const rCm = mulberry32(707);
  cmCtx.fillStyle = '#4e5246';
  cmCtx.fillRect(0, 0, 512, 512);
  drawNoiseBlotches(cmCtx, 512, 512, 90, 18, 56, () => 'rgba(60,62,48,0.6)', rCm);
  drawNoiseBlotches(cmCtx, 512, 512, 74, 16, 46, () => 'rgba(92,88,68,0.45)', rCm);
  drawNoiseBlotches(cmCtx, 512, 512, 56, 12, 36, () => 'rgba(34,36,30,0.48)', rCm);
  cmCtx.fillStyle = 'rgba(0,0,0,0.14)';
  for (let i = 0; i < 512; i += 8) {
    cmCtx.fillRect(i, 0, 1, 512);
    cmCtx.fillRect(0, i, 512, 1);
  }
  const cmImg = cmCtx.getImageData(0, 0, 512, 512);
  for (let i = 0; i < cmImg.data.length; i += 4) {
    const px = (i >> 2) & 511;
    const py = (i >> 11) & 511;
    const g = (tileHash2D(px, py, 512, 719) - 0.5) * 14;
    cmImg.data[i] = clampByte(Math.round(cmImg.data[i] + g));
    cmImg.data[i + 1] = clampByte(Math.round(cmImg.data[i + 1] + g));
    cmImg.data[i + 2] = clampByte(Math.round(cmImg.data[i + 2] + g));
  }
  sharpenRgbaBuffer(cmImg.data, 512, 512, 0.35, true);
  cmCtx.putImageData(cmImg, 0, 0);
  const camoMap = reg(finishTexture(cmC, true, aniso, 2, 2));

  // 11. Soft volumetric smoke puff sprite
  const [smC, smCtx] = makeCanvas(128, 128);
  const rSm = mulberry32(808);
  smCtx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 16; i++) {
    const ox = 64 + (rSm() - 0.5) * 34;
    const oy = 64 + (rSm() - 0.5) * 34;
    const rr = 22 + rSm() * 24;
    const g = smCtx.createRadialGradient(ox, oy, 2, ox, oy, rr);
    g.addColorStop(0, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.55, 'rgba(220,220,220,0.14)');
    g.addColorStop(1, 'rgba(180,180,180,0)');
    smCtx.fillStyle = g;
    smCtx.beginPath();
    smCtx.arc(ox, oy, rr, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokeMap = reg(finishTexture(smC, true, aniso, 1, 1, false));

  // 12. Realistic fire / flame sprite
  const [flC, flCtx] = makeCanvas(128, 128);
  const flG = flCtx.createRadialGradient(64, 74, 4, 64, 64, 58);
  flG.addColorStop(0, 'rgba(255,252,220,1.0)');
  flG.addColorStop(0.28, 'rgba(255,190,65,0.92)');
  flG.addColorStop(0.62, 'rgba(235,88,22,0.55)');
  flG.addColorStop(1, 'rgba(120,20,0,0)');
  flCtx.fillStyle = flG;
  flCtx.fillRect(0, 0, 128, 128);
  const flameMap = reg(finishTexture(flC, true, aniso, 1, 1, false));

  // 13. Glowing ember / spark sprite
  const [emC, emCtx] = makeCanvas(64, 64);
  const emG = emCtx.createRadialGradient(32, 32, 1, 32, 32, 28);
  emG.addColorStop(0, 'rgba(255,245,190,1)');
  emG.addColorStop(0.35, 'rgba(255,145,40,0.85)');
  emG.addColorStop(1, 'rgba(255,60,0,0)');
  emCtx.fillStyle = emG;
  emCtx.fillRect(0, 0, 64, 64);
  const emberMap = reg(finishTexture(emC, true, aniso, 1, 1, false));

  // 14. Starburst muzzle flash sprite
  const [mzC, mzCtx] = makeCanvas(128, 128);
  mzCtx.clearRect(0, 0, 128, 128);
  const mzG = mzCtx.createRadialGradient(64, 64, 2, 64, 64, 54);
  mzG.addColorStop(0, 'rgba(255,255,235,1)');
  mzG.addColorStop(0.25, 'rgba(255,215,110,0.95)');
  mzG.addColorStop(0.55, 'rgba(255,120,30,0.48)');
  mzG.addColorStop(1, 'rgba(255,60,0,0)');
  mzCtx.fillStyle = mzG;
  mzCtx.beginPath();
  mzCtx.arc(64, 64, 54, 0, Math.PI * 2);
  mzCtx.fill();
  mzCtx.save();
  mzCtx.translate(64, 64);
  for (let i = 0; i < 6; i++) {
    mzCtx.rotate(Math.PI / 3);
    const sp = mzCtx.createLinearGradient(0, 0, 60, 0);
    sp.addColorStop(0, 'rgba(255,250,210,0.95)');
    sp.addColorStop(0.5, 'rgba(255,160,40,0.55)');
    sp.addColorStop(1, 'rgba(255,80,0,0)');
    mzCtx.fillStyle = sp;
    mzCtx.beginPath();
    mzCtx.moveTo(0, -6);
    mzCtx.lineTo(62, 0);
    mzCtx.lineTo(0, 6);
    mzCtx.closePath();
    mzCtx.fill();
  }
  mzCtx.restore();
  const muzzleMap = reg(finishTexture(mzC, true, aniso, 1, 1, false));

  // 15. EOTech Holographic sight reticle
  const [hlC, hlCtx] = makeCanvas(256, 256);
  hlCtx.clearRect(0, 0, 256, 256);
  const glG = hlCtx.createLinearGradient(0, 0, 256, 256);
  glG.addColorStop(0, 'rgba(140,210,220,0.14)');
  glG.addColorStop(0.5, 'rgba(140,210,220,0.03)');
  glG.addColorStop(1, 'rgba(255,200,150,0.10)');
  hlCtx.fillStyle = glG;
  hlCtx.fillRect(0, 0, 256, 256);
  hlCtx.strokeStyle = 'rgba(255,48,38,0.92)';
  hlCtx.shadowColor = 'rgba(255,30,20,0.9)';
  hlCtx.shadowBlur = 6;
  hlCtx.lineWidth = 4;
  hlCtx.beginPath();
  hlCtx.arc(128, 128, 44, 0, Math.PI * 2);
  hlCtx.stroke();
  hlCtx.lineWidth = 4;
  const ticks: Array<[number, number, number, number]> = [
    [128, 72, 128, 90],
    [128, 166, 128, 184],
    [72, 128, 90, 128],
    [166, 128, 184, 128],
  ];
  for (const [x1, y1, x2, y2] of ticks) {
    hlCtx.beginPath();
    hlCtx.moveTo(x1, y1);
    hlCtx.lineTo(x2, y2);
    hlCtx.stroke();
  }
  hlCtx.fillStyle = 'rgba(255,70,55,1)';
  hlCtx.beginPath();
  hlCtx.arc(128, 128, 4.5, 0, Math.PI * 2);
  hlCtx.fill();
  const holoReticleMap = reg(finishTexture(hlC, true, aniso, 1, 1, false));

  // 16. Soft radial contact shadow disc
  const [csC, csCtx] = makeCanvas(128, 128);
  const csG = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  csG.addColorStop(0, 'rgba(0,0,0,0.68)');
  csG.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  csG.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csG;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = reg(finishTexture(csC, true, aniso, 1, 1, false));

  // 17. Organic feathered wet asphalt puddle alpha mask
  const [pdC, pdCtx] = makeCanvas(256, 256);
  const rPd = mulberry32(909);
  pdCtx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 14; i++) {
    const px = 128 + (rPd() - 0.5) * 90;
    const py = 128 + (rPd() - 0.5) * 90;
    const pr = 36 + rPd() * 44;
    const g = pdCtx.createRadialGradient(px, py, 2, px, py, pr);
    g.addColorStop(0, 'rgba(255,255,255,0.68)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    pdCtx.fillStyle = g;
    pdCtx.beginPath();
    pdCtx.arc(px, py, pr, 0, Math.PI * 2);
    pdCtx.fill();
  }
  const puddleMap = reg(finishTexture(pdC, false, aniso, 1, 1, false));

  return {
    terrainMap: terrainPbr.map,
    terrainBump: terrainPbr.bump,
    terrainRough: terrainPbr.rough,
    asphaltMap: asphaltPbr.map,
    asphaltBump: asphaltPbr.bump,
    asphaltRough: asphaltPbr.rough,
    concreteMap: concretePbr.map,
    concreteBump: concretePbr.bump,
    concreteRough: concretePbr.rough,
    concreteDarkMap,
    rockMap: rockPbr.map,
    rockBump: rockPbr.bump,
    rockRough: rockPbr.rough,
    barkMap: barkPbr.map,
    barkBump: barkPbr.bump,
    barkRough: barkPbr.rough,
    foliageMap,
    foliageBump,
    foliageRough,
    sandbagMap: sandbagPbr.map,
    sandbagBump: sandbagPbr.bump,
    sandbagRough: sandbagPbr.rough,
    rustCarMap: rustCarPbr.map,
    rustCarBump: rustCarPbr.bump,
    rustCarRough: rustCarPbr.rough,
    woodMap: woodPbr.map,
    woodBump: woodPbr.bump,
    woodRough: woodPbr.rough,
    gunMetalMap,
    gunMetalBump,
    camoMap,
    smokeMap,
    flameMap,
    emberMap,
    muzzleMap,
    holoReticleMap,
    contactShadowMap,
    puddleMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
