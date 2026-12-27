import * as THREE from 'three';
import type { CamoId } from './loadout';
import type { WeaponId } from './types';
import { mulberry32 } from './utils';

interface CamoTextureEntry {
  map: THREE.CanvasTexture;
  roughness: number;
  metalness: number;
  clearcoat: number;
  tint: number;
}

const camoCache = new Map<CamoId, CamoTextureEntry>();
let knurlBumpCache: THREE.CanvasTexture | null = null;

/**
 * Generates a subtle machined diamond-knurling bump texture for suppressors,
 * scope adjustment turrets, and muzzle collars.
 */
export function getKnurlBumpTexture(): THREE.CanvasTexture {
  if (knurlBumpCache) return knurlBumpCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#d8d8d8';
  ctx.lineWidth = 2.6;
  const step = 16;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.needsUpdate = true;
  knurlBumpCache = tex;
  return tex;
}

function drawCamoPattern(ctx: CanvasRenderingContext2D, size: number, camoId: CamoId): void {
  const rng = mulberry32(
    camoId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337)
  );

  const paintBlobs = (colors: string[], count: number, minR: number, maxR: number) => {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      const cx = rng() * size;
      const cy = rng() * size;
      const rx = minR + rng() * (maxR - minR);
      const ry = minR + rng() * (maxR - minR);
      const rot = rng() * Math.PI;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  if (camoId === 'amber_tac') {
    // High-contrast Delta Force homage: crisp off-white receiver panels + brushed gunmetal + vibrant amber accent bands
    ctx.fillStyle = '#dfe4ea';
    ctx.fillRect(0, 0, size, size);

    // Subtle geometric racing stripes & matte dark cutouts
    ctx.fillStyle = '#20262e';
    ctx.fillRect(0, 0, size, size * 0.16);
    ctx.fillRect(0, size * 0.82, size, size * 0.18);

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.16);
    ctx.lineTo(size, size * 0.16);
    ctx.lineTo(size, size * 0.25);
    ctx.lineTo(0, size * 0.25);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(size * 0.1, size * 0.56);
    ctx.lineTo(size * 0.62, size * 0.56);
    ctx.lineTo(size * 0.52, size * 0.69);
    ctx.lineTo(0, size * 0.69);
    ctx.fill();

    ctx.fillStyle = '#ea580c';
    for (let i = 0; i < 6; i++) {
      const y = size * 0.31 + i * 22;
      ctx.fillRect(size * 0.64, y, size * 0.32, 6);
    }

    // Crisp technical micro-hatch markings
    ctx.strokeStyle = 'rgba(20, 24, 30, 0.28)';
    ctx.lineWidth = 3;
    for (let x = 24; x < size; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, size * 0.28);
      ctx.lineTo(x + 28, size * 0.52);
      ctx.stroke();
    }
    return;
  }

  if (camoId === 'desert_tan') {
    ctx.fillStyle = '#bda175';
    ctx.fillRect(0, 0, size, size);
    paintBlobs(['#d4bd94', '#8f724c', '#a3855c', '#5e4b34'], 65, 22, 74);
    paintBlobs(['#453827', '#e0cda9'], 28, 8, 22);
    return;
  }

  if (camoId === 'woodland') {
    ctx.fillStyle = '#4e5f3f';
    ctx.fillRect(0, 0, size, size);
    paintBlobs(['#2d3a24', '#6d5036', '#7b8a57', '#20261c'], 70, 26, 78);
    paintBlobs(['#3d4930', '#58412d'], 24, 14, 36);
    return;
  }

  if (camoId === 'urban_digi') {
    ctx.fillStyle = '#565f6b';
    ctx.fillRect(0, 0, size, size);
    const cols = ['#2b313a', '#3e4652', '#7e8896', '#b0b8c2', '#1d2229'];
    const cell = 24;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        if (rng() > 0.34) {
          ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
          const w = cell * (1 + Math.floor(rng() * 3));
          const h = cell * (1 + Math.floor(rng() * 2));
          ctx.fillRect(x, y, w, h);
        }
      }
    }
    return;
  }

  if (camoId === 'arctic') {
    ctx.fillStyle = '#e5eaf0';
    ctx.fillRect(0, 0, size, size);
    paintBlobs(['#cbd5e1', '#94a3b8', '#f8fafc', '#475569'], 58, 20, 74);
    // Sharp ice shards
    ctx.fillStyle = 'rgba(30, 41, 59, 0.42)';
    for (let i = 0; i < 16; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 30 + rng() * 60, y + 12 + rng() * 28);
      ctx.lineTo(x - 10 + rng() * 30, y + 40 + rng() * 36);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }

  if (camoId === 'crimson_ops') {
    ctx.fillStyle = '#1f2127';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#b91c1c';
    for (let i = -size; i < size * 2; i += 92) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 34, 0);
      ctx.lineTo(i - 120 + 34, size);
      ctx.lineTo(i - 120, size);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ef4444';
    for (let i = -size + 42; i < size * 2; i += 92) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 8, 0);
      ctx.lineTo(i - 120 + 8, size);
      ctx.lineTo(i - 120, size);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }

  // gold_spec
  ctx.fillStyle = '#202226';
  ctx.fillRect(0, 0, size, size);
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#c89b3c');
  grad.addColorStop(0.32, '#f0d07a');
  grad.addColorStop(0.58, '#9f7724');
  grad.addColorStop(0.84, '#e7c162');
  grad.addColorStop(1, '#b1872e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // Subtle brushed metal lines + dark carbon accent stripes
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(20, 22, 26, 0.42)';
  ctx.fillRect(0, size * 0.42, size, size * 0.14);
}

export function getCamoTextureEntry(camoId: CamoId): CamoTextureEntry | null {
  if (camoId === 'standard') return null;
  const cached = camoCache.get(camoId);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  drawCamoPattern(ctx, size, camoId);

  // Subtle grain pass so cerakote/paint never looks like sterile plastic
  const rng = mulberry32(9911 + camoId.length * 73);
  ctx.fillStyle = 'rgba(0,0,0,0.035)';
  for (let i = 0; i < 650; i++) {
    ctx.fillRect(rng() * size, rng() * size, 3, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 2.2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const entry: CamoTextureEntry =
    camoId === 'gold_spec'
      ? { map, roughness: 0.24, metalness: 0.9, clearcoat: 0.52, tint: 0xffffff }
      : camoId === 'amber_tac'
        ? { map, roughness: 0.4, metalness: 0.26, clearcoat: 0.34, tint: 0xffffff }
        : camoId === 'crimson_ops'
          ? { map, roughness: 0.36, metalness: 0.42, clearcoat: 0.38, tint: 0xffffff }
          : { map, roughness: 0.62, metalness: 0.18, clearcoat: 0.14, tint: 0xffffff };

  camoCache.set(camoId, entry);
  return entry;
}

/**
 * Applies a procedural camo texture cleanly across weapon receiver/handguard/stock/mag
 * while preserving glass lenses, brass shells, tritium emissive sights, rubber grips,
 * and machined suppressor steel bores.
 */
/**
 * Marks procedural attachment geometries, materials, and unique textures as owned
 * so disposeWeaponAssembly() can safely free GPU memory without touching cached GLB templates.
 */
export function markOwnedObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry.userData.__fpsOwned = true;
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m) continue;
      m.userData.__fpsOwned = true;
    }
  });
}

/**
 * Safely disposes only cloned camo materials/textures and procedural attachment geometries/materials.
 * Shared cached GLB template geometries, global bump maps, and camoCache base maps remain intact.
 */
export function disposeWeaponAssembly(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry?.userData?.__fpsOwned && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i] as THREE.MeshStandardMaterial | undefined;
      if (!m || !m.userData?.__fpsOwned || disposedMats.has(m)) continue;
      disposedMats.add(m);
      if (m.map?.userData?.__fpsOwned && !disposedTexs.has(m.map)) {
        disposedTexs.add(m.map);
        m.map.dispose();
      }
      m.dispose();
    }
  });
}

export function applyWeaponCamo(
  root: THREE.Object3D,
  camoId: CamoId,
  weaponId: WeaponId
): void {
  const entry = getCamoTextureEntry(camoId);
  if (!entry) return;

  const tex = entry.map.clone();
  tex.userData.__fpsOwned = true;
  tex.repeat.set(weaponId === 'g18' ? 1.4 : 2.1, weaponId === 'g18' ? 1.4 : 2.1);
  tex.needsUpdate = true;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    const mName = (mat.name || '').toLowerCase();
    const oName = (mesh.name || '').toLowerCase();
    const pName = (mesh.parent?.name || '').toLowerCase();

    // Never paint glass, reticle, brass, emissive dots, rubber butt-pads, laser beams, or bayonet blade steel!
    if (
      mName.includes('glass') ||
      mName.includes('brass') ||
      mName.includes('rubber') ||
      mName.includes('shell') ||
      mName.includes('blade') ||
      mName.includes('selector') ||
      mName.includes('norepaint') ||
      oName.includes('reticle') ||
      oName.includes('lens') ||
      oName.includes('laser') ||
      oName.includes('blade') ||
      pName.includes('holo') ||
      pName.includes('peq') ||
      pName.includes('optic_') ||
      pName.includes('muzzle_')
    ) {
      return;
    }

    // On Glock 18 keep glowing tritium sights intact while coating the slide/frame cleanly!
    if (weaponId === 'g18') {
      if (mName === 'g18_phys_slide') {
        const cloned = mat.clone() as THREE.MeshPhysicalMaterial;
        cloned.userData.__fpsOwned = true;
        cloned.map = tex;
        cloned.color.setHex(entry.tint);
        cloned.metalness = Math.max(0.35, entry.metalness);
        cloned.roughness = Math.max(0.28, entry.roughness * 0.85);
        cloned.clearcoat = entry.clearcoat;
        // Preserve emissive green tritium night-sight dots!
        mesh.material = cloned;
      } else if (mName === 'g18_phys_frame' && camoId !== 'crimson_ops') {
        // Subtle matte accent on lower frame for full tactical finish
        const cloned = mat.clone() as THREE.MeshPhysicalMaterial;
        cloned.userData.__fpsOwned = true;
        const accentMap: Record<CamoId, number> = {
          standard: 0xffffff,
          amber_tac: 0xd0d4da,
          desert_tan: 0xb69c73,
          woodland: 0x627054,
          urban_digi: 0x7c8594,
          arctic: 0xcbd5e1,
          crimson_ops: 0x26282e,
          gold_spec: 0x3b3528,
        };
        cloned.color.setHex(accentMap[camoId]);
        mesh.material = cloned;
      }
      return;
    }

    // For M4A1 / M870: paint polymer, wood, and painted aluminum/steel receivers — keep pure black barrel accents realistic!
    if (
      mName.includes('polymer') ||
      mName.includes('wood') ||
      mName.includes('steel') ||
      mName.includes('alu')
    ) {
      // Leave M4A1 raw outer barrel tip dark steel for contrast
      const isBarrel = pName.includes('barrel') || oName.includes('barrel');
      if (isBarrel && camoId !== 'gold_spec' && camoId !== 'arctic' && camoId !== 'desert_tan') {
        return;
      }
      const cloned = mat.clone() as THREE.MeshPhysicalMaterial;
      cloned.userData.__fpsOwned = true;
      cloned.map = tex;
      cloned.color.setHex(entry.tint);
      cloned.metalness = mName.includes('steel') ? Math.max(0.32, entry.metalness) : entry.metalness;
      cloned.roughness = entry.roughness;
      cloned.clearcoat = entry.clearcoat;
      mesh.material = cloned;
    }
  });
}

function makeGunmetalMat(
  color: number,
  roughness = 0.28,
  metalness = 0.86,
  bump = false,
  tag = 'norepaint_steel'
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    name: tag,
    color,
    roughness,
    metalness,
    clearcoat: 0.26,
    clearcoatRoughness: 0.22,
    ior: 1.54,
    reflectivity: 0.92,
    envMapIntensity: 1.38,
    ...(bump ? { bumpMap: getKnurlBumpTexture(), bumpScale: 0.0022 } : {}),
  });
}

function makeCoatedLensMat(tint: number, opacity = 0.34): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    name: 'optic_glass',
    color: tint,
    metalness: 0.14,
    roughness: 0.04,
    transparent: true,
    opacity,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.52,
    reflectivity: 0.96,
    envMapIntensity: 1.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

/**
 * Multi-part machined suppressor with mounting collar, knurled tube, cooling rings,
 * chamfered baffle endcap, and recessed dark bore. Faces -Z.
 */
export function buildSuppressorMesh(kind: 'rifle' | 'shotgun' | 'pistol'): THREE.Group {
  const g = new THREE.Group();
  g.name = 'muzzle_suppressor';

  const len = kind === 'shotgun' ? 0.21 : kind === 'pistol' ? 0.155 : 0.185;
  const rad = kind === 'shotgun' ? 0.023 : kind === 'pistol' ? 0.0145 : 0.019;

  // Lathe silhouette facing +Y, then rotated so bore faces -Z
  const pts = [
    new THREE.Vector2(rad * 0.42, 0),
    new THREE.Vector2(rad * 0.72, 0),
    new THREE.Vector2(rad * 0.85, 0.012),
    new THREE.Vector2(rad * 0.85, 0.028),
    new THREE.Vector2(rad * 1.0, 0.036),
    new THREE.Vector2(rad * 1.0, len - 0.022),
    new THREE.Vector2(rad * 0.94, len - 0.016),
    new THREE.Vector2(rad * 0.94, len - 0.008),
    new THREE.Vector2(rad * 0.76, len),
    new THREE.Vector2(rad * 0.32, len),
    new THREE.Vector2(rad * 0.32, len - 0.016),
  ];
  const latheGeo = new THREE.LatheGeometry(pts, 28);
  const bodyMat = makeGunmetalMat(kind === 'rifle' ? 0x26292f : 0x1d2026, 0.36, 0.8, true);
  const body = new THREE.Mesh(latheGeo, bodyMat);
  body.rotation.x = -Math.PI * 0.5;
  g.add(body);

  // Machined locking collar & subtle heat-tint rings
  const collarMat = makeGunmetalMat(0x16181c, 0.24, 0.92, false);
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(rad * 0.96, rad * 0.96, 0.018, 24),
    collarMat
  );
  collar.rotation.x = Math.PI * 0.5;
  collar.position.z = -0.022;
  g.add(collar);

  const ringCount = kind === 'shotgun' ? 3 : 2;
  for (let i = 0; i < ringCount; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(rad * 1.01, 0.0014, 10, 28),
      collarMat
    );
    ring.position.z = -(0.065 + i * 0.038);
    g.add(ring);
  }

  // Dark inner bore
  const bore = new THREE.Mesh(
    new THREE.CircleGeometry(rad * 0.33, 18),
    new THREE.MeshBasicMaterial({ color: 0x050506 })
  );
  bore.position.z = -len - 0.001;
  bore.rotation.y = Math.PI;
  g.add(bore);

  g.userData.muzzleTipOffset = len;
  markOwnedObject(g);
  return g;
}

/**
 * Dual-chamber slotted rifle muzzle brake with chamfered expansion ports.
 */
export function buildMuzzleBrakeMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'muzzle_brake';
  const mat = makeGunmetalMat(0x282d34, 0.26, 0.9);
  const coreMat = makeGunmetalMat(0x14161a, 0.42, 0.85);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.022, 18), mat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.z = -0.011;
  g.add(collar);

  const chamber1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.02, 8), mat);
  chamber1.rotation.x = Math.PI * 0.5;
  chamber1.position.z = -0.032;
  g.add(chamber1);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 16), coreMat);
  waist.rotation.x = Math.PI * 0.5;
  waist.position.z = -0.048;
  g.add(waist);

  const chamber2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.018, 8), mat);
  chamber2.rotation.x = Math.PI * 0.5;
  chamber2.position.z = -0.062;
  g.add(chamber2);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.01, 16), mat);
  cap.rotation.x = Math.PI * 0.5;
  cap.position.z = -0.075;
  g.add(cap);

  g.userData.muzzleTipOffset = 0.08;
  markOwnedObject(g);
  return g;
}

/**
 * Four-prong slotted birdcage flash hider.
 */
export function buildFlashHiderMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'muzzle_flashhider';
  const mat = makeGunmetalMat(0x20242a, 0.3, 0.88);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.0115, 0.02, 18), mat);
  base.rotation.x = Math.PI * 0.5;
  base.position.z = -0.01;
  g.add(base);

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.046, 12), makeGunmetalMat(0x0b0d10, 0.6, 0.8));
  inner.rotation.x = Math.PI * 0.5;
  inner.position.z = -0.042;
  g.add(inner);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.0048, 0.048), mat);
    prong.position.set(Math.cos(a) * 0.0102, Math.sin(a) * 0.0102, -0.044);
    prong.rotation.z = a;
    g.add(prong);
  }
  g.userData.muzzleTipOffset = 0.068;
  markOwnedObject(g);
  return g;
}

/**
 * Fluted tactical 12-gauge shotgun choke tube.
 */
export function buildShotgunChokeMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'muzzle_choke';
  const mat = makeGunmetalMat(0x2b3038, 0.25, 0.9, true);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0145, 0.056, 22), mat);
  body.rotation.x = Math.PI * 0.5;
  body.position.z = -0.028;
  g.add(body);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0168, 0.0018, 10, 22), makeGunmetalMat(0xd4a448, 0.22, 0.92));
  ring.position.z = -0.016;
  g.add(ring);

  g.userData.muzzleTipOffset = 0.056;
  markOwnedObject(g);
  return g;
}

/**
 * Sculpted Glock 18 rail/barrel compensator with top gas port.
 */
export function buildPistolCompMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'muzzle_comp';
  const mat = makeGunmetalMat(0x22262c, 0.24, 0.88);
  const shape = new THREE.Shape();
  shape.moveTo(-0.0115, -0.016);
  shape.lineTo(0.0115, -0.016);
  shape.lineTo(0.0115, 0.012);
  shape.lineTo(0.0075, 0.016);
  shape.lineTo(-0.0075, 0.016);
  shape.lineTo(-0.0115, 0.012);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.0015,
    bevelSegments: 2,
  });
  const body = new THREE.Mesh(geo, mat);
  body.position.set(0, -0.003, -0.038);
  g.add(body);

  // Port cutout accent on top
  const port = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.005, 0.014), makeGunmetalMat(0x090a0d, 0.7, 0.6));
  port.position.set(0, 0.012, -0.018);
  g.add(port);

  g.userData.muzzleTipOffset = 0.04;
  markOwnedObject(g);
  return g;
}

/**
 * Authentic M9 tactical bayonet (süngü) with barrel ring, steel crossguard,
 * ribbed ergonomic grip, fuller-grooved clipped-point steel blade, and saw spine.
 */
export function buildBayonetMesh(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.name = 'muzzle_bayonet';

  const steelMat = makeGunmetalMat(0xaeb6c2, 0.18, 0.94, false, 'blade_steel');
  const guardMat = makeGunmetalMat(0x20242a, 0.34, 0.82);
  const gripMat = new THREE.MeshPhysicalMaterial({
    name: 'norepaint_grip',
    color: 0x3b4437,
    roughness: 0.82,
    metalness: 0.05,
    bumpMap: getKnurlBumpTexture(),
    bumpScale: 0.0016,
  });

  // Barrel attachment ring sitting around muzzle barrel
  const lugRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.003, 12, 20), guardMat);
  lugRing.position.set(0, 0, -0.01);
  g.add(lugRing);

  // Steel crossguard
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.052, 0.007), guardMat);
  guard.position.set(0, -0.018, -0.01);
  g.add(guard);

  // Ribbed tactical grip handle running slightly behind lug
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0115, 0.092, 16), gripMat);
  handle.rotation.x = Math.PI * 0.5;
  handle.position.set(0, -0.032, 0.04);
  g.add(handle);

  const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.011, 0.012, 16), guardMat);
  pommel.rotation.x = Math.PI * 0.5;
  pommel.position.set(0, -0.032, 0.09);
  g.add(pommel);

  // Clipped-point M9 Bowie blade built with ExtrudeGeometry (runs toward -Z!)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.lineTo(0.155, 0.004);
  bladeShape.lineTo(0.195, -0.004); // razor tip
  bladeShape.lineTo(0.145, -0.024);
  bladeShape.lineTo(0.0, -0.026);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.0042,
    bevelEnabled: true,
    bevelThickness: 0.0014,
    bevelSize: 0.0012,
    bevelSegments: 2,
  });
  const blade = new THREE.Mesh(bladeGeo, steelMat);
  blade.rotation.y = Math.PI * 0.5; // local +X -> -Z!
  blade.position.set(-0.0021, -0.02, -0.014);
  blade.name = 'bayonet_blade';
  g.add(blade);

  // Dark machined blood fuller groove
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.0056, 0.0045, 0.098), guardMat);
  fuller.position.set(0, -0.028, -0.088);
  g.add(fuller);

  g.scale.setScalar(scale);
  g.userData.muzzleTipOffset = 0.03;
  markOwnedObject(g);
  return g;
}

/**
 * Compact 2-MOA Red-Dot optic (Aimpoint / micro reflex style) with anti-reflective glass
 * and illuminated crisp red dot reticle.
 */
export function buildRedDotOpticMesh(compact = false): {
  group: THREE.Group;
  reticle: THREE.Mesh;
  reticleLocalY: number;
} {
  const g = new THREE.Group();
  g.name = 'optic_reddot';
  const bodyMat = makeGunmetalMat(0x1f2329, 0.3, 0.82);
  const dialMat = makeGunmetalMat(0x2f3540, 0.25, 0.88, true);

  const s = compact ? 0.68 : 1.0;

  // Low-profile Picatinny clamp rail mount
  const mount = new THREE.Mesh(new THREE.BoxGeometry(0.024 * s, 0.013 * s, 0.038 * s), bodyMat);
  mount.position.set(0, 0.0065 * s, 0);
  g.add(mount);

  // Sculpted tubular housing with open optical path
  const tubeGeo = new THREE.CylinderGeometry(0.0145 * s, 0.0145 * s, 0.044 * s, 24, 1, true);
  const tube = new THREE.Mesh(tubeGeo, bodyMat);
  tube.rotation.x = Math.PI * 0.5;
  tube.material.side = THREE.DoubleSide;
  tube.position.set(0, 0.026 * s, 0);
  g.add(tube);

  // Front/rear rim bevel rings
  for (const zOff of [-0.022 * s, 0.022 * s]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0145 * s, 0.002 * s, 10, 24), bodyMat);
    rim.position.set(0, 0.026 * s, zOff);
    g.add(rim);
  }

  // Elevation & windage turret caps
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.005 * s, 0.005 * s, 0.006 * s, 14), dialMat);
  topCap.position.set(0, 0.043 * s, -0.002 * s);
  g.add(topCap);
  const sideCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0055 * s, 0.0055 * s, 0.008 * s, 14), dialMat);
  sideCap.rotation.z = Math.PI * 0.5;
  sideCap.position.set(0.017 * s, 0.028 * s, -0.002 * s);
  g.add(sideCap);

  // Anti-reflective objective glass lens
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0132 * s, 22), makeCoatedLensMat(0x52b69a, 0.3));
  lens.position.set(0, 0.026 * s, -0.02 * s);
  g.add(lens);

  // Crisp glowing 2-MOA red dot reticle
  const reticle = new THREE.Mesh(
    new THREE.CircleGeometry(0.0018 * s, 14),
    new THREE.MeshBasicMaterial({
      color: 0xff2a2a,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  reticle.name = 'optic_reticle';
  reticle.position.set(0, 0.026 * s, -0.008 * s);
  g.add(reticle);

  markOwnedObject(g);
  return { group: g, reticle, reticleLocalY: 0.026 * s };
}

/**
 * Trijicon ACOG 4x magnified combat scope with fiber-optic light tube, beveled housing,
 * dual turret caps, blue-coated objective lens, and glowing amber chevron reticle.
 */
export function buildAcogOpticMesh(): {
  group: THREE.Group;
  reticle: THREE.Mesh;
  reticleLocalY: number;
} {
  const g = new THREE.Group();
  g.name = 'optic_acog';
  const bodyMat = makeGunmetalMat(0x23272d, 0.34, 0.78);
  const knobMat = makeGunmetalMat(0x16191e, 0.28, 0.88, true);

  // Dual-lug Picatinny mount base
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.016, 0.09), bodyMat);
  base.position.set(0, 0.008, 0);
  g.add(base);

  // Tapered scope body facing -Z using LatheGeometry
  const pts = [
    new THREE.Vector2(0.014, 0),
    new THREE.Vector2(0.019, 0.008),
    new THREE.Vector2(0.019, 0.046),
    new THREE.Vector2(0.0155, 0.072),
    new THREE.Vector2(0.0155, 0.112),
    new THREE.Vector2(0.0215, 0.132),
    new THREE.Vector2(0.0235, 0.158),
    new THREE.Vector2(0.021, 0.158),
    new THREE.Vector2(0.0185, 0.142),
  ];
  const scopeBody = new THREE.Mesh(new THREE.LatheGeometry(pts, 26), bodyMat);
  scopeBody.rotation.x = -Math.PI * 0.5;
  scopeBody.position.set(0, 0.036, 0.076);
  g.add(scopeBody);

  // Iconic red fiber-optic collector spine on top of ACOG
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.072), bodyMat);
  spine.position.set(0, 0.056, -0.012);
  g.add(spine);
  const fiber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0022, 0.0022, 0.068, 12),
    new THREE.MeshBasicMaterial({ color: 0xff5a1f })
  );
  fiber.rotation.x = Math.PI * 0.5;
  fiber.position.set(0, 0.06, -0.012);
  g.add(fiber);

  // Turret caps
  const windage = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 16), knobMat);
  windage.rotation.z = Math.PI * 0.5;
  windage.position.set(0.022, 0.036, -0.004);
  g.add(windage);
  const elev = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.01, 16), knobMat);
  elev.position.set(0, 0.058, 0.028);
  g.add(elev);

  // Coated objective lens + eyepiece rim
  const frontLens = new THREE.Mesh(new THREE.CircleGeometry(0.0205, 24), makeCoatedLensMat(0x60a5fa, 0.36));
  frontLens.position.set(0, 0.036, -0.078);
  g.add(frontLens);
  const rearRim = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0024, 12, 24), knobMat);
  rearRim.position.set(0, 0.036, 0.074);
  g.add(rearRim);

  // Crisp glowing reticle chevron/ring texture inside ocular
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 128;
  rCanvas.height = 128;
  const rctx = rCanvas.getContext('2d')!;
  rctx.strokeStyle = '#ff6b22';
  rctx.lineWidth = 4;
  rctx.beginPath();
  rctx.moveTo(46, 76);
  rctx.lineTo(64, 54);
  rctx.lineTo(82, 76);
  rctx.stroke();
  rctx.lineWidth = 2.5;
  rctx.beginPath();
  rctx.moveTo(64, 68);
  rctx.lineTo(64, 108);
  rctx.moveTo(52, 84);
  rctx.lineTo(76, 84);
  rctx.moveTo(55, 96);
  rctx.lineTo(73, 96);
  rctx.stroke();
  const rTex = new THREE.CanvasTexture(rCanvas);
  rTex.userData.__fpsOwned = true;
  const reticle = new THREE.Mesh(
    new THREE.PlaneGeometry(0.02, 0.02),
    new THREE.MeshBasicMaterial({
      map: rTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  reticle.name = 'optic_reticle';
  reticle.position.set(0, 0.036, 0.048);
  g.add(reticle);

  markOwnedObject(g);
  return { group: g, reticle, reticleLocalY: 0.036 };
}

/**
 * Low-profile ergonomic angled foregrip (Magpul AFG style) extruded side profile.
 */
export function buildAngledGripMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'underbarrel_angled';
  const mat = new THREE.MeshPhysicalMaterial({
    name: 'norepaint_polymer',
    color: 0x22262c,
    roughness: 0.72,
    metalness: 0.08,
    bumpMap: getKnurlBumpTexture(),
    bumpScale: 0.0012,
  });

  const shape = new THREE.Shape();
  shape.moveTo(-0.055, 0);
  shape.lineTo(0.058, 0);
  shape.lineTo(0.048, -0.02);
  shape.lineTo(0.026, -0.042);
  shape.lineTo(-0.012, -0.03);
  shape.lineTo(-0.044, -0.016);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = Math.PI * 0.5;
  mesh.position.set(-0.012, 0.002, 0);
  g.add(mesh);

  markOwnedObject(g);
  return g;
}

/**
 * Subtle red laser sight emitter beam when PEQ-15 or compact pistol laser is mounted.
 */
export function buildLaserBeam(length = 0.55): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.0008, 0.0012, length, 8);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(geo, mat);
  beam.name = 'laser_beam';
  beam.rotation.x = Math.PI * 0.5;
  beam.position.z = -length * 0.5;
  markOwnedObject(beam);
  return beam;
}
