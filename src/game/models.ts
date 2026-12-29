import * as THREE from 'three';
import { batchStaticGroupMeshes } from './meshBatching';
import { clampByte, sharpenRgbaBuffer, tileHash2D } from './proceduralTextureMath';
import { getTerrainHeight } from './rules';
import type { GameTextureSet } from './textures';
import type { RectCollider } from './types';
import { applyBoxWorldUVs } from './utils';

function makeMat(props: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(props);
}

interface SharedModelMaterials {
  darkSteel: THREE.MeshStandardMaterial;
  shutter: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  glassSlit: THREE.MeshStandardMaterial;
  beacon: THREE.MeshBasicMaterial;
  floodHead: THREE.MeshBasicMaterial;
  bunkerConcreteV1: THREE.MeshStandardMaterial;
  bunkerConcreteOther: THREE.MeshStandardMaterial;
  oliveArmorV0: THREE.MeshStandardMaterial;
  oliveArmorOther: THREE.MeshStandardMaterial;
  carBody: THREE.MeshStandardMaterial;
  carChar: THREE.MeshStandardMaterial;
  carTire: THREE.MeshStandardMaterial;
  carRim: THREE.MeshStandardMaterial;
  carShadow: THREE.MeshBasicMaterial;
  sandbag: THREE.MeshStandardMaterial;
  sandbagShadow: THREE.MeshBasicMaterial;
  barrier: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  crateStrap: THREE.MeshStandardMaterial;
  stencils: Map<string, THREE.MeshStandardMaterial>;
}

const _sharedModelMats = new WeakMap<GameTextureSet, SharedModelMaterials>();

function getSharedModelMaterials(textures: GameTextureSet): SharedModelMaterials {
  const existing = _sharedModelMats.get(textures);
  if (existing) return existing;
  const steelTex = getCorrugatedSteelTextures();
  const hazardTex = getHazardStripeTexture();
  const mats: SharedModelMaterials = {
    bunkerConcreteV1: makeMat({
      color: 0x626661,
      map: textures.concreteDarkMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.22,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.05,
      envMapIntensity: 0.28,
    }),
    bunkerConcreteOther: makeMat({
      color: 0x76746b,
      map: textures.concreteDarkMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.22,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.05,
      envMapIntensity: 0.28,
    }),
    oliveArmorV0: makeMat({
      color: 0x5c6650,
      map: steelTex.map,
      bumpMap: steelTex.bump,
      bumpScale: 0.14,
      roughness: 0.66,
      metalness: 0.42,
      envMapIntensity: 0.36,
    }),
    oliveArmorOther: makeMat({
      color: 0x4c5458,
      map: steelTex.map,
      bumpMap: steelTex.bump,
      bumpScale: 0.14,
      roughness: 0.66,
      metalness: 0.42,
      envMapIntensity: 0.36,
    }),
    darkSteel: makeMat({
      color: 0x262a2d,
      roughness: 0.52,
      metalness: 0.72,
      envMapIntensity: 0.44,
    }),
    shutter: makeMat({
      color: 0x353b3e,
      map: steelTex.map,
      bumpMap: steelTex.bump,
      bumpScale: 0.18,
      roughness: 0.58,
      metalness: 0.62,
    }),
    hazard: makeMat({
      color: 0xffffff,
      map: hazardTex,
      roughness: 0.72,
      metalness: 0.18,
    }),
    glassSlit: makeMat({
      color: 0x0e1417,
      roughness: 0.25,
      metalness: 0.85,
    }),
    beacon: new THREE.MeshBasicMaterial({ color: 0xff3b24 }),
    floodHead: new THREE.MeshBasicMaterial({ color: 0xffe4aa }),
    carBody: makeMat({
      color: 0xffffff,
      map: textures.rustCarMap,
      bumpMap: textures.rustCarBump,
      bumpScale: 0.095,
      roughnessMap: textures.rustCarRough,
      roughness: 0.92,
      metalness: 0.54,
    }),
    carChar: makeMat({
      color: 0x1e1b18,
      roughness: 0.94,
      metalness: 0.18,
    }),
    carTire: makeMat({
      color: 0x1a1a1c,
      roughness: 0.92,
      metalness: 0.04,
    }),
    carRim: makeMat({
      color: 0x45403b,
      roughness: 0.58,
      metalness: 0.72,
    }),
    carShadow: new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
    sandbag: makeMat({
      color: 0xffffff,
      map: textures.sandbagMap,
      bumpMap: textures.sandbagBump,
      bumpScale: 0.16,
      roughnessMap: textures.sandbagRough,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.32,
    }),
    sandbagShadow: new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
    barrier: makeMat({
      color: 0xffffff,
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.09,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.05,
    }),
    crateWood: makeMat({
      color: 0xffffff,
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.15,
      roughnessMap: textures.woodRough,
      roughness: 1.0,
      metalness: 0.04,
    }),
    crateStrap: makeMat({
      color: 0x2c3035,
      roughness: 0.5,
      metalness: 0.72,
    }),
    stencils: new Map(),
  };
  _sharedModelMats.set(textures, mats);
  return mats;
}

// Shared cached procedural PBR textures for colossal military structures
let _corrugatedSteelMap: THREE.CanvasTexture | null = null;
let _corrugatedSteelBump: THREE.CanvasTexture | null = null;
let _hazardStripeMap: THREE.CanvasTexture | null = null;
const _stencilCache = new Map<string, THREE.CanvasTexture>();

function getCorrugatedSteelTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (_corrugatedSteelMap && _corrugatedSteelBump) {
    return { map: _corrugatedSteelMap, bump: _corrugatedSteelBump };
  }
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5e635f';
  ctx.fillRect(0, 0, 512, 512);
  // Ribbed steel corrugation + subtle vertical grime streaks
  for (let x = 0; x < 512; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#3e4240');
    g.addColorStop(0.25, '#767b76');
    g.addColorStop(0.65, '#595e5a');
    g.addColorStop(1, '#323634');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, 512);
  }
  // Horizontal armored panel seams & rivet rows
  for (let y = 0; y < 512; y += 128) {
    ctx.fillStyle = 'rgba(20, 22, 20, 0.72)';
    ctx.fillRect(0, y, 512, 5);
    ctx.fillStyle = 'rgba(210, 214, 208, 0.16)';
    ctx.fillRect(0, y + 5, 512, 2);
    for (let rx = 8; rx < 512; rx += 32) {
      ctx.fillStyle = 'rgba(28, 30, 28, 0.65)';
      ctx.beginPath();
      ctx.arc(rx, y + 14, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx, y + 114, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Weathering dust near bottom & oil streaks near top
  const grimeTop = ctx.createLinearGradient(0, 0, 0, 120);
  grimeTop.addColorStop(0, 'rgba(18, 16, 12, 0.45)');
  grimeTop.addColorStop(1, 'rgba(18, 16, 12, 0)');
  ctx.fillStyle = grimeTop;
  ctx.fillRect(0, 0, 512, 120);
  const grimeBot = ctx.createLinearGradient(0, 380, 0, 512);
  grimeBot.addColorStop(0, 'rgba(92, 78, 56, 0)');
  grimeBot.addColorStop(1, 'rgba(92, 78, 56, 0.42)');
  ctx.fillStyle = grimeBot;
  ctx.fillRect(0, 380, 512, 132);

  // Inject subtle brushed micro-grain & sharpen panel/rivet crispness
  const steelImg = ctx.getImageData(0, 0, 512, 512);
  const sd = steelImg.data;
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const g = (tileHash2D(x >> 1, y, 512, 911) - 0.5) * 16;
      sd[i] = clampByte(Math.round(sd[i] + g));
      sd[i + 1] = clampByte(Math.round(sd[i + 1] + g));
      sd[i + 2] = clampByte(Math.round(sd[i + 2] + g));
    }
  }
  sharpenRgbaBuffer(sd, 512, 512, 0.45, true);
  ctx.putImageData(steelImg, 0, 0);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;

  const cb = document.createElement('canvas');
  cb.width = 256;
  cb.height = 256;
  const bctx = cb.getContext('2d')!;
  for (let x = 0; x < 256; x += 8) {
    const bg = bctx.createLinearGradient(x, 0, x + 8, 0);
    bg.addColorStop(0, '#202020');
    bg.addColorStop(0.5, '#e8e8e8');
    bg.addColorStop(1, '#202020');
    bctx.fillStyle = bg;
    bctx.fillRect(x, 0, 8, 256);
  }
  const bump = new THREE.CanvasTexture(cb);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.generateMipmaps = true;
  bump.minFilter = THREE.LinearMipmapLinearFilter;
  bump.magFilter = THREE.LinearFilter;
  bump.anisotropy = 8;

  _corrugatedSteelMap = map;
  _corrugatedSteelBump = bump;
  return { map, bump };
}

function getHazardStripeTexture(): THREE.CanvasTexture {
  if (_hazardStripeMap) return _hazardStripeMap;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d3a228';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1b1d1e';
  for (let x = -64; x < 320; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 22, 64);
    ctx.lineTo(x + 54, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }
  // Scuffed grit pass
  const hImg = ctx.getImageData(0, 0, 256, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const sc = (tileHash2D(x, y, 256, 977) - 0.5) * 20;
      hImg.data[i] = clampByte(Math.round(hImg.data[i] * 0.88 + sc));
      hImg.data[i + 1] = clampByte(Math.round(hImg.data[i + 1] * 0.88 + sc));
      hImg.data[i + 2] = clampByte(Math.round(hImg.data[i + 2] * 0.88 + sc));
    }
  }
  sharpenRgbaBuffer(hImg.data, 256, 64, 0.35, true);
  ctx.putImageData(hImg, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  _hazardStripeMap = tex;
  return tex;
}

export function getMilitaryStencilTexture(title: string, sub: string, accent = '#e0a938'): THREE.CanvasTexture {
  const key = `${title}|${sub}|${accent}`;
  const cached = _stencilCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252a2b';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 8, 44, 144);
  ctx.fillStyle = '#181a1b';
  ctx.fillRect(18, 22, 24, 116);
  ctx.fillStyle = '#d8dcd6';
  ctx.font = 'bold 58px monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 70, 66, 422);
  ctx.fillStyle = accent;
  ctx.font = 'bold 24px monospace';
  ctx.fillText(sub, 72, 120, 420);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _stencilCache.set(key, tex);
  return tex;
}

/**
 * Colossal fortified military structure (replaces old residential apartment houses!).
 * Generates 3 imposing real-world military base archetypes within the exact collider footprint:
 *  - Variant 0: Armored Military Hangar / Vehicle Maintenance Bay (arched steel roof, giant blast doors, hazard chevrons)
 *  - Variant 1: Reinforced Concrete Command Bunker / Ops Complex (sloped blast buttresses, narrow firing slits, radar masts)
 *  - Variant 2: Heavy Munitions & Logistics Depot (steel I-beam exo-frame, vertical fuel/exhaust stacks, floodlight booms)
 */
export function createRuinedBuilding(
  collider: RectCollider,
  textures: GameTextureSet,
  facingSign: 1 | -1, // +1 faces +X (west side buildings), -1 faces -X (east side buildings)
  seed: number,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(collider.x, collider.z);
  g.position.set(collider.x, baseY, collider.z);

  const W = collider.w;
  const D = collider.d;
  const H = collider.h;
  const frontX = facingSign * (W * 0.5);
  const variant = seed % 3;

  const sharedMats = getSharedModelMaterials(textures);
  const bunkerConcreteMat = variant === 1 ? sharedMats.bunkerConcreteV1 : sharedMats.bunkerConcreteOther;
  const oliveArmorMat = variant === 0 ? sharedMats.oliveArmorV0 : sharedMats.oliveArmorOther;
  const darkSteelMat = sharedMats.darkSteel;
  const shutterMat = sharedMats.shutter;
  const hazardMat = sharedMats.hazard;
  const glassSlitMat = sharedMats.glassSlit;
  const beaconMat = sharedMats.beacon;

  // Heavy underground concrete foundation plinth so zero floating on valley slopes
  const foundGeo = new THREE.BoxGeometry(W + 0.45, 5.4, D + 0.45);
  applyBoxWorldUVs(foundGeo, 4.2);
  const found = new THREE.Mesh(foundGeo, bunkerConcreteMat);
  found.position.set(0, -2.65, 0);
  g.add(found);

  // Reinforced concrete armored base skirt (first 3.0m) wrapping entire building perimeter
  const skirtH = Math.min(3.2, H * 0.28);
  const skirtGeo = new THREE.BoxGeometry(W + 0.14, skirtH, D + 0.14);
  applyBoxWorldUVs(skirtGeo, 4.2);
  const skirt = new THREE.Mesh(skirtGeo, bunkerConcreteMat);
  skirt.position.set(0, skirtH * 0.5, 0);
  skirt.castShadow = !isSoftwareGl;
  skirt.receiveShadow = !isSoftwareGl;
  g.add(skirt);

  // Main upper armored monolith hull (zero hollow apartment balcony frames!)
  const upperH = H - skirtH;
  const hullGeo = new THREE.BoxGeometry(W - 0.15, upperH, D - 0.15);
  applyBoxWorldUVs(hullGeo, 4.0);
  const hull = new THREE.Mesh(hullGeo, variant === 1 ? bunkerConcreteMat : oliveArmorMat);
  hull.position.set(0, skirtH + upperH * 0.5, 0);
  hull.castShadow = !isSoftwareGl;
  hull.receiveShadow = !isSoftwareGl;
  g.add(hull);

  // Heavy concrete roof slab parapet rim
  const parapetH = 0.95;
  const roofRimGeo = new THREE.BoxGeometry(W + 0.3, parapetH, D + 0.3);
  applyBoxWorldUVs(roofRimGeo, 4.0);
  const roofRim = new THREE.Mesh(roofRimGeo, darkSteelMat);
  roofRim.position.set(0, H + parapetH * 0.3, 0);
  roofRim.castShadow = !isSoftwareGl;
  roofRim.receiveShadow = !isSoftwareGl;
  g.add(roofRim);

  // External structural steel I-beam columns & thick sloped blast buttresses along street facade
  const colCount = Math.max(3, Math.floor(D / 4.2));
  for (let i = 0; i <= colCount; i++) {
    const pz = -D * 0.46 + (i / colCount) * (D * 0.92);
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.68, H + 0.6, 0.72), darkSteelMat);
    pilaster.position.set(frontX + facingSign * 0.16, H * 0.5 + 0.2, pz);
    pilaster.castShadow = !isSoftwareGl;
    g.add(pilaster);

    // Massive angled concrete blast buttress footing
    if (variant === 1 || i === 0 || i === colCount) {
      const bH = Math.min(H * 0.58, 5.6);
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.15, bH, 0.92), bunkerConcreteMat);
      buttress.position.set(frontX + facingSign * 0.42, bH * 0.45, pz);
      buttress.rotation.z = facingSign * 0.22;
      buttress.castShadow = !isSoftwareGl;
      buttress.receiveShadow = !isSoftwareGl;
      g.add(buttress);
    }
  }

  // Horizontal steel truss armor bands wrapping street face
  for (const frac of [0.32, 0.66, 0.92]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, D + 0.24), darkSteelMat);
    band.position.set(frontX + facingSign * 0.12, H * frac, 0);
    g.add(band);
  }

  // === VARIANT-SPECIFIC ICONIC MILITARY FACADE & ROOF SILHOUETTE ===
  const labels = [
    ['OUTPOST 0' + ((seed % 4) + 1), 'FORWARD PERIMETER'],
    ['OPS-CMD ' + String.fromCharCode(65 + (seed % 6)), 'RESTRICTED HQ SECTOR'],
    ['GARRISON 0' + ((seed % 5) + 2), 'RESERVE STAGING'],
  ];
  const [title, sub] = labels[variant];
  const accent = variant === 0 ? '#e6a82e' : variant === 1 ? '#57b8ff' : '#d65f3e';
  const signKey = `${title}|${sub}|${accent}`;
  let signMat = sharedMats.stencils.get(signKey);
  if (!signMat) {
    const signTex = getMilitaryStencilTexture(title, sub, accent);
    signMat = makeMat({
      map: signTex,
      roughness: 0.58,
      metalness: 0.35,
    });
    sharedMats.stencils.set(signKey, signMat);
  }

  if (variant === 0) {
    // Giant Armored Hangar Roll-Up Blast Door + Steel Canopy + Hazard Stripe Frame
    const doorW = Math.min(D * 0.56, 8.2);
    const doorH = Math.min(H * 0.48, 5.8);
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, doorH, doorW), shutterMat);
    doorMesh.position.set(frontX + facingSign * 0.08, doorH * 0.5, 0);
    g.add(doorMesh);

    // Hazard stripe header & side bollards
    const hazTop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, doorW + 1.0), hazardMat);
    hazTop.position.set(frontX + facingSign * 0.16, doorH + 0.23, 0);
    g.add(hazTop);
    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.54, doorH + 0.4, 0.44), hazardMat);
      jamb.position.set(frontX + facingSign * 0.16, doorH * 0.5, s * (doorW * 0.5 + 0.22));
      g.add(jamb);
    }
    // Deep overhanging steel rain/blast canopy above hangar bay
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.34, doorW + 1.6), darkSteelMat);
    canopy.position.set(frontX + facingSign * 1.15, doorH + 0.72, 0);
    canopy.rotation.z = -facingSign * 0.12;
    canopy.castShadow = !isSoftwareGl;
    g.add(canopy);

    // Vaulted arched military steel hangar roof + structural rib arches
    const archR = W * 0.5;
    const archGeo = new THREE.CylinderGeometry(archR, archR, D + 0.2, 14, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI * 0.5);
    archGeo.rotateY(Math.PI * 0.5);
    const archMesh = new THREE.Mesh(archGeo, oliveArmorMat);
    archMesh.scale.set(1.0, 0.36, 1.0);
    archMesh.position.set(0, H + 0.4, 0);
    archMesh.castShadow = !isSoftwareGl;
    g.add(archMesh);

    // Transverse rib arches along vaulted roof
    for (let i = 0; i < 4; i++) {
      const rz = -D * 0.38 + (i / 3) * (D * 0.76);
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(archR + 0.14, 0.22, 6, 16, Math.PI),
        darkSteelMat
      );
      rib.rotation.y = Math.PI * 0.5;
      rib.scale.set(1.0, 0.38, 1.0);
      rib.position.set(0, H + 0.4, rz);
      g.add(rib);
    }
  } else if (variant === 1) {
    // Narrow armored bunker firing-slit embrasures (high & low rows — unmistakably military!)
    for (const rowFrac of [0.46, 0.78]) {
      for (let i = 0; i < 2; i++) {
        const sz = (i === 0 ? -1 : 1) * (D * 0.24);
        const slitW = D * 0.28;
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, slitW), glassSlitMat);
        slit.position.set(frontX + facingSign * 0.12, H * rowFrac, sz);
        g.add(slit);
        // Heavy cantilevered armor hood above each firing slit
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, slitW + 0.6), darkSteelMat);
        hood.position.set(frontX + facingSign * 0.34, H * rowFrac + 0.56, sz);
        hood.rotation.z = -facingSign * 0.2;
        g.add(hood);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.26, slitW + 0.4), bunkerConcreteMat);
        sill.position.set(frontX + facingSign * 0.28, H * rowFrac - 0.52, sz);
        g.add(sill);
      }
    }
    // Recessed double armored bunker blast door at ground level
    const bDoor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 3.2, 3.6), shutterMat);
    bDoor.position.set(frontX + facingSign * 0.1, 1.6, 0);
    g.add(bDoor);
    const bFrame = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.42, 4.4), hazardMat);
    bFrame.position.set(frontX + facingSign * 0.24, 3.35, 0);
    g.add(bFrame);

    // Tall rooftop lattice radio/radar mast + satellite dish
    const mastH = 7.2 + (seed % 3) * 1.6;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.38, mastH, 6), darkSteelMat);
    mast.position.set(-facingSign * 0.8, H + mastH * 0.5 + 0.6, (seed % 2 === 0 ? -1 : 1) * D * 0.22);
    g.add(mast);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.16), darkSteelMat);
    crossBar.position.set(-facingSign * 0.8, H + mastH - 0.8, mast.position.z);
    g.add(crossBar);
    const dish = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 0.32, 0.55, 12),
      oliveArmorMat
    );
    dish.rotation.z = facingSign * 0.95;
    dish.position.set(facingSign * 1.1, H + 2.3, -mast.position.z * 0.7);
    g.add(dish);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), beaconMat);
    beacon.position.set(mast.position.x, H + mastH + 0.75, mast.position.z);
    g.add(beacon);
  } else {
    // Heavy Munitions & Logistics Depot: vertical industrial fuel pipes, turbine vents, loading dock
    for (let p = 0; p < 3; p++) {
      const pz = -D * 0.34 + p * 1.25;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, H + 1.4, 8), darkSteelMat);
      pipe.position.set(frontX + facingSign * 0.38, (H + 1.4) * 0.5, pz);
      g.add(pipe);
    }
    // Dual reinforced armored loading doors + hazard apron
    for (const s of [-1, 1]) {
      const bayZ = s * (D * 0.22);
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.1, 3.8), shutterMat);
      bay.position.set(frontX + facingSign * 0.08, 2.05, bayZ);
      g.add(bay);
      const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 4.2), hazardMat);
      hdr.position.set(frontX + facingSign * 0.16, 4.28, bayZ);
      g.add(hdr);
    }
    // Large rooftop HVAC units & turbine exhaust stacks
    for (let h = 0; h < 2; h++) {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 3.4), bunkerConcreteMat);
      unit.position.set(0, H + 1.2, (h === 0 ? -1 : 1) * (D * 0.22));
      g.add(unit);
      const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 1.8, 8), darkSteelMat);
      cowl.position.set(facingSign * 0.6, H + 2.4, unit.position.z);
      g.add(cowl);
    }
    // Elevated perimeter floodlight truss boom
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.16), darkSteelMat);
    arm.position.set(frontX + facingSign * 1.1, H - 0.6, 0);
    g.add(arm);
    const floodHead = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 1.35), sharedMats.floodHead);
    floodHead.position.set(frontX + facingSign * 2.05, H - 0.72, 0);
    g.add(floodHead);
  }

  // Prominent military identification stencil plaque mounted cleanly on stand-off brackets in front of pilasters
  const signW = Math.min(D * 0.52, 6.2);
  const signH = signW * 0.31;
  const signY = Math.min(H * 0.78, H - 1.6);
  const signX = frontX + facingSign * 0.62;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.18, signH, signW), signMat);
  sign.position.set(signX, signY, 0);
  g.add(sign);
  // Subtle dark mounting brackets anchoring sign back to structural wall
  for (const s of [-1, 1]) {
    const brk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.24), darkSteelMat);
    brk.position.set(frontX + facingSign * 0.34, signY, s * signW * 0.32);
    g.add(brk);
  }

  // Heavy anti-ramming concrete blast bollards along base apron
  const bollardCount = 4;
  for (let i = 0; i < bollardCount; i++) {
    const bz = -D * 0.34 + (i / (bollardCount - 1)) * (D * 0.68);
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.05, 8), hazardMat);
    bollard.position.set(frontX + facingSign * 0.95, 0.52, bz);
    g.add(bollard);
  }

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Burnt-out wrecked sedan matching the rusted cars in the reference street scene.
 */
export function createWreckedCar(
  collider: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(collider.x, getTerrainHeight(collider.x, collider.z), collider.z);
  g.rotation.y = collider.rotY ?? 0;

  const sharedMats = getSharedModelMaterials(textures);
  const bodyMat = sharedMats.carBody;
  const charMat = sharedMats.carChar;
  const tireMat = sharedMats.carTire;
  const rimMat = sharedMats.carRim;

  // Lower chassis body
  const chassisGeo = new THREE.BoxGeometry(1.88, 0.62, 4.15);
  applyBoxWorldUVs(chassisGeo, 2.2);
  const chassis = new THREE.Mesh(chassisGeo, bodyMat);
  chassis.position.set(0, 0.58, 0);
  chassis.castShadow = !isSoftwareGl;
  chassis.receiveShadow = !isSoftwareGl;
  g.add(chassis);

  // Sloped hood & trunk
  const hoodGeo = new THREE.BoxGeometry(1.78, 0.14, 1.25);
  applyBoxWorldUVs(hoodGeo, 2.0);
  const hood = new THREE.Mesh(hoodGeo, bodyMat);
  hood.position.set(0, 0.92, 1.38);
  hood.rotation.x = 0.09;
  g.add(hood);

  const trunkGeo = new THREE.BoxGeometry(1.76, 0.14, 0.82);
  applyBoxWorldUVs(trunkGeo, 2.0);
  const trunk = new THREE.Mesh(trunkGeo, bodyMat);
  trunk.position.set(0, 0.93, -1.52);
  trunk.rotation.x = -0.06;
  g.add(trunk);

  // Hollow cabin roof + 4 pillars (looks dramatically real vs a solid box!)
  const roofGeo = new THREE.BoxGeometry(1.56, 0.1, 1.85);
  applyBoxWorldUVs(roofGeo, 2.0);
  const roof = new THREE.Mesh(roofGeo, bodyMat);
  roof.position.set(0, 1.42, -0.15);
  roof.castShadow = !isSoftwareGl;
  g.add(roof);

  const pillarPositions: Array<[number, number, number]> = [
    [-0.72, 1.15, 0.72],
    [0.72, 1.15, 0.72],
    [-0.72, 1.15, -1.02],
    [0.72, 1.15, -1.02],
  ];
  for (const [px, py, pz] of pillarPositions) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.58, 0.12), bodyMat);
    p.position.set(px, py, pz);
    p.rotation.x = pz > 0 ? -0.34 : 0.25;
    g.add(p);
  }

  // Charred interior seats & dashboard
  const interior = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 1.5), charMat);
  interior.position.set(0, 0.92, -0.12);
  g.add(interior);

  // Front & rear steel bumpers
  const bumperGeo = new THREE.BoxGeometry(1.94, 0.2, 0.22);
  const fBump = new THREE.Mesh(bumperGeo, charMat);
  fBump.position.set(0, 0.35, 2.08);
  g.add(fBump);
  const rBump = new THREE.Mesh(bumperGeo, charMat);
  rBump.position.set(0, 0.35, -2.08);
  g.add(rBump);

  // 4 rubber tires + recessed steel rims
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 14);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.26, 10);
  rimGeo.rotateZ(Math.PI * 0.5);
  const wheelCoords: Array<[number, number]> = [
    [-0.92, 1.28],
    [0.92, 1.28],
    [-0.92, -1.25],
    [0.92, -1.25],
  ];
  for (const [wx, wz] of wheelCoords) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, 0.35, wz);
    g.add(wheel);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.35, wz);
    g.add(rim);
  }

  // Soft contact shadow directly underneath
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 5.4),
    sharedMats.carShadow
  );
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = 0.025;
  g.add(shadowPlane);

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Stacked burlap sandbag barricade built from individual squished bags.
 */
export function createSandbagWall(
  collider: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(collider.x, getTerrainHeight(collider.x, collider.z), collider.z);

  const sharedMats = getSharedModelMaterials(textures);
  const bagMat = sharedMats.sandbag;

  // Base geometry: squished pillow capsule
  const bagGeo = new THREE.CapsuleGeometry(0.145, 0.44, 4, 8);
  bagGeo.rotateZ(Math.PI * 0.5);
  bagGeo.scale(1.0, 0.72, 1.22);

  const alongX = collider.w >= collider.d;
  const span = alongX ? collider.w : collider.d;
  const rows = 5;
  const bagLen = 0.66;
  const cols = Math.max(2, Math.floor(span / bagLen));

  for (let r = 0; r < rows; r++) {
    const isOdd = r % 2 === 1;
    const count = isOdd ? Math.max(1, cols - 1) : cols;
    const rowSpan = count * bagLen;
    for (let c = 0; c < count; c++) {
      for (let layer = 0; layer < (r < 3 ? 2 : 1); layer++) {
        const bag = new THREE.Mesh(bagGeo, bagMat);
        const alongPos = -rowSpan * 0.5 + (c + 0.5) * bagLen;
        const depthOffset = r < 3 ? (layer === 0 ? -0.17 : 0.17) : 0;
        const jitterX = Math.sin(r * 7 + c * 13 + layer * 5) * 0.03;
        const y = 0.12 + r * 0.205;

        if (alongX) {
          bag.position.set(alongPos + jitterX, y, depthOffset);
          bag.rotation.y = Math.sin(r * 3 + c * 9) * 0.06;
        } else {
          bag.position.set(depthOffset, y, alongPos + jitterX);
          bag.rotation.y = Math.PI * 0.5 + Math.sin(r * 3 + c * 9) * 0.06;
        }
        bag.castShadow = false;
        bag.receiveShadow = !isSoftwareGl;
        g.add(bag);
      }
    }
  }

  // Ground contact shadow
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(collider.w + 1.2, collider.d + 1.2),
    sharedMats.sandbagShadow
  );
  sh.rotation.x = -Math.PI * 0.5;
  sh.position.y = 0.02;
  g.add(sh);

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Concrete Jersey road barrier with sloped base profile.
 */
export function createJerseyBarrier(
  collider: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(collider.x, getTerrainHeight(collider.x, collider.z), collider.z);

  const shape = new THREE.Shape();
  shape.moveTo(-0.42, 0);
  shape.lineTo(0.42, 0);
  shape.lineTo(0.32, 0.34);
  shape.lineTo(0.16, collider.h);
  shape.lineTo(-0.16, collider.h);
  shape.lineTo(-0.32, 0.34);
  shape.closePath();

  const len = Math.max(collider.w, collider.d);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  geo.center();

  const mat = getSharedModelMaterials(textures).barrier;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = collider.h * 0.5;
  if (collider.w >= collider.d) {
    mesh.rotation.y = Math.PI * 0.5;
  }
  mesh.castShadow = !isSoftwareGl;
  mesh.receiveShadow = !isSoftwareGl;
  g.add(mesh);
  return g;
}

/**
 * Military wooden supply crates & pallets stacked naturally.
 */
export function createCrateStack(
  collider: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(collider.x, getTerrainHeight(collider.x, collider.z), collider.z);

  const sharedMats = getSharedModelMaterials(textures);
  const woodMat = sharedMats.crateWood;
  const strapMat = sharedMats.crateStrap;

  const mainCrate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.92, 1.35), woodMat);
  mainCrate.position.set(-0.22, 0.46, 0.15);
  mainCrate.rotation.y = 0.12;
  mainCrate.castShadow = !isSoftwareGl;
  mainCrate.receiveShadow = !isSoftwareGl;
  g.add(mainCrate);

  const topCrate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.88), woodMat);
  topCrate.position.set(-0.18, 1.24, 0.12);
  topCrate.rotation.y = -0.25;
  topCrate.castShadow = !isSoftwareGl;
  g.add(topCrate);

  const sideCrate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.05), woodMat);
  sideCrate.position.set(0.62, 0.36, -0.45);
  sideCrate.rotation.y = 0.32;
  g.add(sideCrate);

  // Metal corner bands
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 1.39), strapMat);
  band.position.set(-0.22, 0.78, 0.15);
  band.rotation.y = 0.12;
  g.add(band);

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Sky dome shader recreating the reference image's low-angle golden sunlight breaking through
 * warm smoky slate clouds over a ruined European/Middle-Eastern urban skyline.
 */
export function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(760, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.22, 0.27, -0.94).normalize() },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uSunDir;
      uniform float uTime;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);

        // Rich cinematic dusk sky gradient (warm dusty amber horizon -> cool steel-slate zenith)
        vec3 horizon = vec3(0.76, 0.56, 0.36);
        vec3 mid = vec3(0.32, 0.38, 0.46);
        vec3 zenith = vec3(0.12, 0.17, 0.25);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.24, 0.85, h));

        // Mie forward scattering halo, crisp solar corona & unmistakable blazing sun disc
        float sunDot = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.56, 0.22) * pow(sunDot, 5.0) * 0.48;
        col += vec3(1.0, 0.78, 0.42) * pow(sunDot, 22.0) * 0.75;
        col += vec3(1.25, 1.0, 0.65) * pow(sunDot, 110.0) * 1.15;
        // Hard radiant white-gold sun disc core right in the skyline gap
        float sunDisc = smoothstep(0.9965, 0.9992, sunDot);
        col += vec3(2.8, 2.35, 1.65) * sunDisc;

        // Backlit drifting smoky cloud deck
        if (dir.y > 0.02) {
          vec2 cuv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.008, -uTime * 0.004);
          float cl = fbm(cuv);
          float clDensity = smoothstep(0.42, 0.78, cl) * smoothstep(0.02, 0.22, h);
          vec3 cloudShadow = vec3(0.18, 0.17, 0.18);
          vec3 cloudLit = vec3(0.95, 0.68, 0.42) * (0.45 + pow(sunDot, 6.0) * 1.2);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.35, 0.9, pow(sunDot, 2.5) + (1.0 - cl) * 0.45));
          col = mix(col, cloudCol, clDensity * 0.68);
        }

        // Low street-level golden dust haze band
        float lowHaze = exp(-abs(dir.y) * 9.5);
        col = mix(col, vec3(0.66, 0.50, 0.34), lowHaze * 0.42);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SkyDome';
  return mesh;
}
