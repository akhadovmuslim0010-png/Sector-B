import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { AttachmentSlot, WeaponLoadout } from './loadout';
import { DEFAULT_LOADOUTS, sanitizeWeaponLoadout } from './loadout';
import type { GameTextureSet } from './textures';
import { batchStaticGroupMeshes } from './meshBatching';
import type { EnemyArchetype, Team, WeaponId } from './types';
import {
  applyWeaponCamo,
  buildAcogOpticMesh,
  buildAngledGripMesh,
  buildBayonetMesh,
  buildFlashHiderMesh,
  buildLaserBeam,
  buildMuzzleBrakeMesh,
  buildPistolCompMesh,
  buildRedDotOpticMesh,
  buildShotgunChokeMesh,
  buildSuppressorMesh,
} from './weaponCustomization';

export interface LoadedGameAssets {
  soldier: GLTF;
  m4a1: {
    body: THREE.Group;
    mag: THREE.Group;
    sights: THREE.Group;
    trigger: THREE.Group;
  };
  m870: {
    body: THREE.Group;
    pump: THREE.Group;
    trigger: THREE.Group;
  };
  g18: {
    frame: THREE.Group;
    slide: THREE.Group;
    mag: THREE.Group;
    trigger: THREE.Group;
    textures: {
      albedo: THREE.Texture;
      normal: THREE.Texture;
      mr: THREE.Texture;
      ao: THREE.Texture;
      emissive: THREE.Texture;
    };
  };
  attachments: {
    holo: THREE.Group;
    verticalGrip: THREE.Group;
    peq: THREE.Group;
  };
  frag: THREE.Group;
}

export interface MixamoArmRig {
  arm: THREE.Bone;
  foreArm: THREE.Bone;
  hand: THREE.Bone;
  upperLen: number;
  lowerLen: number;
  fingers: THREE.Bone[];
}

export interface RealSoldierRig {
  root: THREE.Group;
  modelPivot: THREE.Group;
  bodyPivot: THREE.Group; // Alias kept for KO fall / death animation
  mixer: THREE.AnimationMixer;
  actions: {
    idle: THREE.AnimationAction;
    walk: THREE.AnimationAction;
    run: THREE.AnimationAction;
  };
  currentClip: 'idle' | 'walk' | 'run';
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  rightArm: MixamoArmRig | null;
  leftArm: MixamoArmRig | null;
  weaponPivot: THREE.Group; // Placed in modelPivot space, aligned from right shoulder
  weaponRecoilGroup: THREE.Group;
  rightGripAnchor: THREE.Object3D;
  leftGripAnchor: THREE.Object3D;
  muzzlePoint: THREE.Object3D;
  muzzleSprite: THREE.Sprite;
  hitFlashMeshes: THREE.Mesh[];
  originalColors: number[];
  hitboxes: THREE.Mesh[];
  recoilKick: number;
  aimPitch: number;
  updateAnimation: (
    dt: number,
    moveSpeed: number,
    aiming: boolean,
    crouching: boolean,
    aimPitch: number,
    alive: boolean,
    crouchFactor?: number,
    lean?: number,
    reloading?: boolean,
    lodLevel?: 0 | 1 | 2
  ) => void;
  dispose: () => void;
}

export interface RealViewmodelRig {
  root: THREE.Group;
  gunGroup: THREE.Group;
  magGroup: THREE.Group;
  boltMesh: THREE.Object3D;
  hammerMesh?: THREE.Object3D;
  triggerMesh?: THREE.Object3D;
  pumpGroup?: THREE.Group;
  shellMesh?: THREE.Object3D;
  armsRoot: THREE.Group;
  rightArm: MixamoArmRig | null;
  leftArm: MixamoArmRig | null;
  rightGripAnchor: THREE.Object3D;
  leftGripAnchor: THREE.Object3D;
  magGrabAnchor: THREE.Object3D;
  boltGrabAnchor: THREE.Object3D;
  muzzlePoint: THREE.Object3D;
  muzzleSprite: THREE.Sprite;
  holoReticle?: THREE.Mesh;
  adsOffset: THREE.Vector3;
  hipOffset: THREE.Vector3;
  slideRestZ: number;
  pumpRestZ: number;
  updateArmsIK: (
    reloadFrac: number,
    reloading: boolean,
    pumpStroke: number,
    triggerPull: number,
    weaponId: WeaponId
  ) => void;
}

// Reusable scratch math objects (zero GC in render loop!)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();
const _yUp = new THREE.Vector3(0, 1, 0);
const _localX = new THREE.Vector3(1, 0, 0);
const _euler = new THREE.Euler();
const _mBasis = new THREE.Matrix4();
const _bX = new THREE.Vector3();
const _bY = new THREE.Vector3();
const _bZ = new THREE.Vector3();

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

const MAX_ASSET_CONCURRENCY = 3;
let activeAssetRequests = 0;
const assetQueue: Array<() => void> = [];

function runWithConcurrency<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeAssetRequests += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeAssetRequests = Math.max(0, activeAssetRequests - 1);
          const next = assetQueue.shift();
          if (next) next();
        });
    };
    if (activeAssetRequests < MAX_ASSET_CONCURRENCY) {
      start();
    } else {
      assetQueue.push(start);
    }
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function retryAssetLoad<T>(task: () => Promise<T>, label: string, maxRetries = 4): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await runWithConcurrency(task);
    } catch (err) {
      lastErr = err;
      const msg = String(err ?? '');
      const retryable =
        msg.includes('429') ||
        msg.includes('502') ||
        msg.includes('503') ||
        msg.includes('504') ||
        msg.includes('Failed to fetch') ||
        msg.includes('NetworkError');
      if (!retryable || attempt === maxRetries) break;
      const waitMs = 380 * Math.pow(2, attempt) + Math.floor(Math.random() * 260);
      await delay(waitMs);
    }
  }
  throw new Error(`Failed loading ${label}: ${String(lastErr)}`);
}

function loadGlb(url: string): Promise<GLTF> {
  return retryAssetLoad(
    () =>
      new Promise<GLTF>((resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      }),
    url
  );
}

let _assetAnisotropyCap = 8;

export function setAssetAnisotropyCap(cap: number) {
  _assetAnisotropyCap = Math.max(1, Math.min(8, Math.floor(cap)));
}

const _sharedShadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
const _sharedBodyHitGeo = new THREE.CylinderGeometry(0.28, 0.3, 1.38, 8);
const _sharedHeadHitGeo = new THREE.SphereGeometry(0.22, 8, 8);
const _sharedHitMat = new THREE.MeshBasicMaterial({ visible: false });
const _sharedShadowMatCache = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();

function getSharedShadowMat(map: THREE.Texture): THREE.MeshBasicMaterial {
  let mat = _sharedShadowMatCache.get(map);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    _sharedShadowMatCache.set(map, mat);
  }
  return mat;
}

function loadTex(url: string, srgb = false): Promise<THREE.Texture> {
  return retryAssetLoad(
    () =>
      new Promise<THREE.Texture>((resolve, reject) => {
        texLoader.load(
          url,
          (tex) => {
            tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.anisotropy = _assetAnisotropyCap;
            tex.channel = 0;
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          reject
        );
      }),
    url
  );
}

let cachedPromise: Promise<LoadedGameAssets> | null = null;

export function loadAllGameAssets(): Promise<LoadedGameAssets> {
  if (cachedPromise) return cachedPromise;
  cachedPromise = (async () => {
    const [
      soldier,
      m4Body,
      m4Mag,
      m4Sights,
      m4Trigger,
      m870Body,
      m870Pump,
      m870Trigger,
      g18Frame,
      g18Slide,
      g18Mag,
      g18Trigger,
      g18Albedo,
      g18Normal,
      g18Mr,
      g18Ao,
      g18Emissive,
      holo,
      verticalGrip,
      peq,
      frag,
    ] = await Promise.all([
      loadGlb('/assets/models/Soldier.glb'),
      loadGlb('/assets/models/m4a1/body.glb'),
      loadGlb('/assets/models/m4a1/mag.glb'),
      loadGlb('/assets/models/m4a1/sights.glb'),
      loadGlb('/assets/models/m4a1/trigger.glb'),
      loadGlb('/assets/models/m870/body.glb'),
      loadGlb('/assets/models/m870/pump.glb'),
      loadGlb('/assets/models/m870/trigger.glb'),
      loadGlb('/assets/models/g18/frame.glb'),
      loadGlb('/assets/models/g18/slide.glb'),
      loadGlb('/assets/models/g18/mag.glb'),
      loadGlb('/assets/models/g18/trigger.glb'),
      loadTex('/assets/models/g18/albedo.webp', true),
      loadTex('/assets/models/g18/normal.png', false),
      loadTex('/assets/models/g18/mr.png', false),
      loadTex('/assets/models/g18/ao.png', false),
      loadTex('/assets/models/g18/emissive.webp', true),
      loadGlb('/assets/models/attachments/holo.glb'),
      loadGlb('/assets/models/attachments/vertical_grip.glb'),
      loadGlb('/assets/models/attachments/peq.glb'),
      loadGlb('/assets/models/grenade/frag.glb'),
    ]);

    return {
      soldier,
      m4a1: {
        body: m4Body.scene,
        mag: m4Mag.scene,
        sights: m4Sights.scene,
        trigger: m4Trigger.scene,
      },
      m870: {
        body: m870Body.scene,
        pump: m870Pump.scene,
        trigger: m870Trigger.scene,
      },
      g18: {
        frame: g18Frame.scene,
        slide: g18Slide.scene,
        mag: g18Mag.scene,
        trigger: g18Trigger.scene,
        textures: {
          albedo: g18Albedo,
          normal: g18Normal,
          mr: g18Mr,
          ao: g18Ao,
          emissive: g18Emissive,
        },
      },
      attachments: {
        holo: holo.scene,
        verticalGrip: verticalGrip.scene,
        peq: peq.scene,
      },
      frag: frag.scene,
    };
  })().catch((err) => {
    cachedPromise = null;
    throw err;
  });
  return cachedPromise;
}

const _tpWeaponMatCache = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
let _tpGlassAmberMat: THREE.MeshStandardMaterial | null = null;
let _tpGlassBlueMat: THREE.MeshStandardMaterial | null = null;

/**
 * Upgrade imported GLB weapon materials to ray-tracing-grade MeshPhysicalMaterial PBR
 * surfaces with specular clearcoat, crisp Fresnel metallic contrast, and PMREM environment highlights.
 */
function enhanceWeaponMaterials(root: THREE.Object3D, castShadow: boolean, firstPerson = false): void {
  const envBoost = firstPerson ? 1.32 : 0.65;
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = firstPerson ? castShadow : false;
    mesh.receiveShadow = firstPerson;
    const srcMat = mesh.material;
    if (!(srcMat instanceof THREE.MeshStandardMaterial)) return;
    const matName = (srcMat.name || '').toLowerCase();

    // Preserve bespoke G18 MeshPhysicalMaterial already applied
    if (matName.startsWith('g18_phys')) return;

    if (matName.includes('glass')) {
      if (firstPerson) {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: matName.includes('amber') ? 0xd9a05b : 0x99b8cc,
          metalness: 0.1,
          roughness: 0.05,
          transparent: true,
          opacity: matName.includes('amber') ? 0.5 : 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          ior: 1.52,
          reflectivity: 0.95,
          envMapIntensity: 1.45,
          depthWrite: false,
        });
      } else if (matName.includes('amber')) {
        if (!_tpGlassAmberMat) {
          _tpGlassAmberMat = new THREE.MeshStandardMaterial({
            color: 0xd9a05b,
            metalness: 0.15,
            roughness: 0.12,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
          });
        }
        mesh.material = _tpGlassAmberMat;
      } else {
        if (!_tpGlassBlueMat) {
          _tpGlassBlueMat = new THREE.MeshStandardMaterial({
            color: 0x99b8cc,
            metalness: 0.15,
            roughness: 0.12,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
          });
        }
        mesh.material = _tpGlassBlueMat;
      }
      return;
    }

    if (!firstPerson) {
      const cached = _tpWeaponMatCache.get(srcMat);
      if (cached) {
        mesh.material = cached;
        return;
      }
    }

    // Third-person NPC weapons & grenades use cached MeshStandardMaterial instead of heavy clearcoat shaders
    const mat = firstPerson
      ? new THREE.MeshPhysicalMaterial({
          name: srcMat.name,
          map: srcMat.map,
          normalMap: srcMat.normalMap,
          roughnessMap: srcMat.roughnessMap,
          metalnessMap: srcMat.metalnessMap,
          aoMap: srcMat.aoMap,
          ior: 1.54,
          reflectivity: 0.9,
          specularIntensity: 0.92,
        })
      : new THREE.MeshStandardMaterial({
          name: srcMat.name,
          map: srcMat.map,
          normalMap: srcMat.normalMap,
          roughnessMap: srcMat.roughnessMap,
          metalnessMap: srcMat.metalnessMap,
          aoMap: srcMat.aoMap,
        });

    if (matName.includes('steel') || matName.includes('alu') || matName.includes('brass')) {
      mat.metalness = matName.includes('brass') ? 0.88 : matName.includes('black') ? 0.72 : 0.82;
      mat.roughness = matName.includes('dark') ? 0.3 : matName.includes('black') ? 0.36 : 0.26;
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        mat.clearcoat = 0.28;
        mat.clearcoatRoughness = 0.24;
      }
      mat.envMapIntensity = envBoost;
      if (matName.includes('brass')) {
        mat.color.setHex(0xc49c4b);
      } else if (matName.includes('black')) {
        mat.color.setHex(0x21242a);
      } else if (matName.includes('dark')) {
        mat.color.setHex(0x2d323a);
      } else {
        mat.color.setHex(0x3f454e);
      }
    } else if (matName.includes('rubber')) {
      mat.metalness = 0.02;
      mat.roughness = 0.92;
      if (mat instanceof THREE.MeshPhysicalMaterial) mat.clearcoat = 0.04;
      mat.envMapIntensity = envBoost * 0.4;
      mat.color.setHex(0x1a1c20);
    } else if (matName.includes('polymer')) {
      mat.metalness = 0.05;
      mat.roughness = 0.72;
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        mat.clearcoat = 0.12;
        mat.clearcoatRoughness = 0.42;
      }
      mat.envMapIntensity = envBoost * 0.58;
      if (matName.includes('tan')) {
        mat.color.setHex(0x8a7556);
      } else {
        mat.color.setHex(0x24282e);
      }
    } else if (matName.includes('wood')) {
      mat.metalness = 0.02;
      mat.roughness = 0.44;
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        mat.clearcoat = 0.38;
        mat.clearcoatRoughness = 0.26;
      }
      mat.envMapIntensity = envBoost * 0.75;
      mat.color.setHex(0x8c5633);
    } else {
      mat.color.copy(srcMat.color);
      mat.metalness = srcMat.metalness;
      mat.roughness = srcMat.roughness;
      mat.envMapIntensity = envBoost * 0.7;
    }
    if (!firstPerson) {
      _tpWeaponMatCache.set(srcMat, mat);
    }
    mesh.material = mat;
  });
}

/**
 * Remove the M4A1's built-in front A-frame metal iron sight post from the Barrel mesh
 * so ONLY the holographic optical sight remains on top of the weapon.
 */
function stripM4A1FrontIronSight(body: THREE.Group): void {
  body.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(body.matrixWorld).invert();
  const toBody = new THREE.Matrix4();
  const p = new THREE.Vector3();

  body.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    // Target only the Barrel mesh (front A-frame sight sits at y > 0.044, z in [-0.39, -0.315])
    if (!mesh.name.toLowerCase().includes('barrel') && !mesh.parent?.name.toLowerCase().includes('barrel')) {
      return;
    }

    const cloned = geo.clone();
    toBody.multiplyMatrices(invRoot, mesh.matrixWorld);

    const isSightVert = (idx: number): boolean => {
      p.fromBufferAttribute(pos, idx).applyMatrix4(toBody);
      return p.y > 0.044 && p.z < -0.315 && p.z > -0.395;
    };

    const index = cloned.getIndex();
    if (index) {
      const kept: number[] = [];
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t);
        const b = index.getX(t + 1);
        const c = index.getX(t + 2);
        if (!isSightVert(a) && !isSightVert(b) && !isSightVert(c)) {
          kept.push(a, b, c);
        }
      }
      cloned.setIndex(kept);
      mesh.geometry = cloned;
    }
  });
}

export function cloneAndAssembleWeapon(
  assets: LoadedGameAssets,
  weaponId: WeaponId,
  textures: GameTextureSet,
  castShadow: boolean,
  firstPerson = false,
  rawLoadout?: WeaponLoadout
): {
  assembly: THREE.Group;
  magGroup: THREE.Group;
  boltMesh: THREE.Object3D;
  hammerMesh?: THREE.Object3D;
  triggerMesh?: THREE.Object3D;
  pumpGroup?: THREE.Group;
  shellMesh?: THREE.Object3D;
  holoReticle?: THREE.Mesh;
  muzzleLocal: THREE.Vector3;
  rightGripLocal: THREE.Vector3;
  leftGripLocal: THREE.Vector3;
  magGrabLocal: THREE.Vector3;
  boltGrabLocal: THREE.Vector3;
  slideRestZ: number;
  pumpRestZ: number;
  sockets: Partial<Record<AttachmentSlot, THREE.Vector3>>;
  adsOffsetOverride?: THREE.Vector3;
} {
  const loadout = sanitizeWeaponLoadout(weaponId, rawLoadout ?? DEFAULT_LOADOUTS[weaponId]);
  const assembly = new THREE.Group();
  const magGroup = new THREE.Group();
  let boltMesh: THREE.Object3D = new THREE.Object3D();
  let hammerMesh: THREE.Object3D | undefined;
  let triggerMesh: THREE.Object3D | undefined;
  let pumpGroup: THREE.Group | undefined;
  let shellMesh: THREE.Object3D | undefined;
  let holoReticle: THREE.Mesh | undefined;
  let adsOffsetOverride: THREE.Vector3 | undefined;
  const slideRestZ = 0;
  const pumpRestZ = 0;

  if (weaponId === 'm4a1x') {
    const body = assets.m4a1.body.clone(true);
    const mag = assets.m4a1.mag.clone(true);
    const trigger = assets.m4a1.trigger.clone(true);

    // Only strip the built-in front A-frame sight when an optical sight is mounted;
    // removing the optic reveals the authentic flip-up iron sights (sights.glb)!
    if (loadout.optic !== 'none') {
      stripM4A1FrontIronSight(body);
    }

    // Visual barrel length adjustment (10.5" CQB / 14.5" Standard / 18" Long)
    let barrelTipZ = -0.54;
    if (loadout.barrel === 'long') {
      barrelTipZ = -0.66;
      const extBarrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0085, 0.0092, 0.14, 18),
        new THREE.MeshPhysicalMaterial({
          name: 'norepaint_steel',
          color: 0x22262c,
          metalness: 0.88,
          roughness: 0.28,
          clearcoat: 0.25,
          envMapIntensity: 1.25,
        })
      );
      extBarrel.rotation.x = Math.PI * 0.5;
      extBarrel.position.set(0, 0.016, -0.59);
      extBarrel.name = 'muzzle_barrel_ext';
      assembly.add(extBarrel);
    } else if (loadout.barrel === 'short') {
      barrelTipZ = -0.455;
      body.traverse((obj) => {
        if (obj.name.toLowerCase().includes('barrel')) {
          obj.scale.y = obj.scale.y * 0.72;
          obj.position.z += 0.048;
        }
      });
    }

    // Visual stock tweaks (Heavy / CQB)
    if (loadout.stock === 'heavy') {
      body.traverse((obj) => {
        if (obj.name.toLowerCase().includes('stock')) {
          obj.scale.set(obj.scale.x * 1.18, obj.scale.y * 1.06, obj.scale.z * 1.22);
        }
      });
    } else if (loadout.stock === 'cqb') {
      body.traverse((obj) => {
        if (obj.name.toLowerCase().includes('stock')) {
          obj.scale.set(obj.scale.x * 0.88, obj.scale.y * 0.86, obj.scale.z * 0.82);
          obj.position.z -= 0.032;
        }
      });
    }

    assembly.add(body);

    // Magazine visual variants (Standard / Extended 45rd / Fastmag 25rd)
    if (loadout.mag === 'extended') {
      mag.scale.set(1.06, 1.42, 1.1);
      mag.position.y -= 0.025;
      const basePlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.016, 0.068),
        new THREE.MeshPhysicalMaterial({
          name: 'norepaint_polymer',
          color: 0x1a1d22,
          roughness: 0.75,
          metalness: 0.1,
        })
      );
      basePlate.position.set(0, -0.225, -0.055);
      basePlate.rotation.x = 0.24;
      magGroup.add(basePlate);
    } else if (loadout.mag === 'fastmag') {
      mag.scale.set(0.98, 0.9, 1.0);
      const tape = new THREE.Mesh(
        new THREE.BoxGeometry(0.027, 0.026, 0.062),
        new THREE.MeshStandardMaterial({
          name: 'norepaint_rubber',
          color: 0xd97706,
          roughness: 0.88,
          metalness: 0.05,
        })
      );
      tape.position.set(0, -0.115, -0.048);
      tape.rotation.x = 0.16;
      magGroup.add(tape);
    }
    magGroup.add(mag);
    assembly.add(magGroup);

    triggerMesh = trigger;
    assembly.add(trigger);

    // Optic attachment slot (removable -> authentic rear iron sight sights.glb!)
    if (loadout.optic === 'none') {
      const ironRear = assets.m4a1.sights.clone(true);
      assembly.add(ironRear);
      adsOffsetOverride = new THREE.Vector3(0, -0.064, -0.215);
    } else if (loadout.optic === 'holo') {
      const holo = assets.attachments.holo.clone(true);
      holo.name = 'holo_group';
      holo.position.set(0, 0.045, 0.012);
      assembly.add(holo);

      const reticleGeo = new THREE.PlaneGeometry(0.024, 0.024);
      const reticleMat = new THREE.MeshBasicMaterial({
        map: textures.holoReticleMap,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      holoReticle = new THREE.Mesh(reticleGeo, reticleMat);
      holoReticle.name = 'optic_reticle';
      holoReticle.position.set(0, 0.081, -0.012);
      assembly.add(holoReticle);
      adsOffsetOverride = new THREE.Vector3(0, -0.081, -0.195);
    } else if (loadout.optic === 'reddot') {
      const rd = buildRedDotOpticMesh(false);
      rd.group.position.set(0, 0.046, 0.01);
      assembly.add(rd.group);
      holoReticle = rd.reticle;
      adsOffsetOverride = new THREE.Vector3(0, -(0.046 + rd.reticleLocalY), -0.2);
    } else if (loadout.optic === 'acog') {
      const acog = buildAcogOpticMesh();
      acog.group.position.set(0, 0.045, 0.018);
      assembly.add(acog.group);
      holoReticle = acog.reticle;
      adsOffsetOverride = new THREE.Vector3(0, -(0.045 + acog.reticleLocalY), -0.145);
    }

    // Muzzle attachment slot (suppressor, brake, flash hider, bayonet)
    let muzzleTipZ = barrelTipZ;
    if (loadout.muzzle === 'suppressor') {
      const sup = buildSuppressorMesh('rifle');
      sup.position.set(0, 0.016, barrelTipZ + 0.012);
      assembly.add(sup);
      muzzleTipZ = barrelTipZ - 0.172;
    } else if (loadout.muzzle === 'brake') {
      const brake = buildMuzzleBrakeMesh();
      brake.position.set(0, 0.016, barrelTipZ + 0.008);
      assembly.add(brake);
      muzzleTipZ = barrelTipZ - 0.072;
    } else if (loadout.muzzle === 'flashhider') {
      const fh = buildFlashHiderMesh();
      fh.position.set(0, 0.016, barrelTipZ + 0.008);
      assembly.add(fh);
      muzzleTipZ = barrelTipZ - 0.06;
    } else if (loadout.muzzle === 'bayonet') {
      const bayo = buildBayonetMesh(0.96);
      bayo.position.set(0, 0.012, barrelTipZ + 0.024);
      assembly.add(bayo);
      muzzleTipZ = barrelTipZ - 0.02;
    }

    // Underbarrel grip slot
    if (loadout.underbarrel === 'vertical_grip') {
      const vgrip = assets.attachments.verticalGrip.clone(true);
      vgrip.position.set(0, -0.014, -0.215);
      assembly.add(vgrip);
    } else if (loadout.underbarrel === 'angled_grip') {
      const agrip = buildAngledGripMesh();
      agrip.position.set(0, -0.01, -0.22);
      assembly.add(agrip);
    }

    // Side rail / PEQ laser slot
    if (loadout.rail === 'peq') {
      const peq = assets.attachments.peq.clone(true);
      peq.name = 'peq_group';
      peq.rotation.set(0, Math.PI, -Math.PI * 0.5);
      peq.position.set(0.026, 0.016, -0.24);
      assembly.add(peq);
      if (firstPerson) {
        const beam = buildLaserBeam(1.25);
        beam.position.set(0.044, 0.016, -0.29 - 0.625);
        assembly.add(beam);
      }
    }

    enhanceWeaponMaterials(assembly, castShadow, firstPerson);
    applyWeaponCamo(assembly, loadout.camo, weaponId);

    boltMesh = new THREE.Object3D();
    boltMesh.position.set(0.024, 0.02, 0.03);
    assembly.add(boltMesh);

    return {
      assembly,
      magGroup,
      boltMesh,
      triggerMesh,
      holoReticle,
      adsOffsetOverride,
      muzzleLocal: new THREE.Vector3(0, 0.016, muzzleTipZ),
      rightGripLocal: new THREE.Vector3(0.008, -0.105, 0.13),
      leftGripLocal: new THREE.Vector3(-0.022, -0.125, -0.205),
      magGrabLocal: new THREE.Vector3(-0.018, -0.14, -0.045),
      boltGrabLocal: new THREE.Vector3(-0.032, 0.02, 0.105),
      slideRestZ: 0.03,
      pumpRestZ: 0,
      sockets: {
        optic: new THREE.Vector3(0, 0.088, 0.015),
        muzzle: new THREE.Vector3(0, 0.016, barrelTipZ + 0.015),
        barrel: new THREE.Vector3(0, 0.016, -0.35),
        underbarrel: new THREE.Vector3(0, -0.06, -0.215),
        rail: new THREE.Vector3(0.032, 0.024, -0.24),
        mag: new THREE.Vector3(0, -0.15, -0.045),
        stock: new THREE.Vector3(0, -0.02, 0.27),
      },
    };
  }

  if (weaponId === 'm870') {
    const inner = new THREE.Group();
    inner.rotation.y = Math.PI;
    const body = assets.m870.body.clone(true);
    const pump = assets.m870.pump.clone(true);
    const trigger = assets.m870.trigger.clone(true);

    let barrelTipZ = -0.62;
    if (loadout.barrel === 'breacher') {
      barrelTipZ = -0.5;
      body.scale.z = 0.84;
      pump.scale.z = 0.88;
    }

    pumpGroup = new THREE.Group();
    pumpGroup.add(pump);
    inner.add(body);
    inner.add(pumpGroup);
    triggerMesh = trigger;
    inner.add(trigger);
    assembly.add(inner);

    // Optional receiver optic rail + holo/red-dot
    if (loadout.optic === 'holo') {
      const holo = assets.attachments.holo.clone(true);
      holo.name = 'holo_group';
      holo.position.set(0, 0.022, -0.02);
      assembly.add(holo);
      const reticleGeo = new THREE.PlaneGeometry(0.022, 0.022);
      const reticleMat = new THREE.MeshBasicMaterial({
        map: textures.holoReticleMap,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      holoReticle = new THREE.Mesh(reticleGeo, reticleMat);
      holoReticle.name = 'optic_reticle';
      holoReticle.position.set(0, 0.056, -0.036);
      assembly.add(holoReticle);
      adsOffsetOverride = new THREE.Vector3(0, -0.056, -0.24);
    } else if (loadout.optic === 'reddot') {
      const rd = buildRedDotOpticMesh(false);
      rd.group.position.set(0, 0.022, -0.02);
      assembly.add(rd.group);
      holoReticle = rd.reticle;
      adsOffsetOverride = new THREE.Vector3(0, -(0.022 + rd.reticleLocalY), -0.25);
    }

    // M870 Muzzle slot (suppressor, choke, bayonet)
    let muzzleTipZ = barrelTipZ;
    if (loadout.muzzle === 'suppressor') {
      const sup = buildSuppressorMesh('shotgun');
      sup.position.set(0, 0.006, barrelTipZ + 0.016);
      assembly.add(sup);
      muzzleTipZ = barrelTipZ - 0.195;
    } else if (loadout.muzzle === 'choke') {
      const choke = buildShotgunChokeMesh();
      choke.position.set(0, 0.006, barrelTipZ + 0.008);
      assembly.add(choke);
      muzzleTipZ = barrelTipZ - 0.05;
    } else if (loadout.muzzle === 'bayonet') {
      const bayo = buildBayonetMesh(1.06);
      bayo.position.set(0, 0.002, barrelTipZ + 0.025);
      assembly.add(bayo);
      muzzleTipZ = barrelTipZ - 0.02;
    }

    // Extended tube magazine visual
    if (loadout.mag === 'extended') {
      const extTube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0128, 0.0128, 0.24, 18),
        new THREE.MeshPhysicalMaterial({
          name: 'norepaint_steel',
          color: 0x20242a,
          metalness: 0.85,
          roughness: 0.3,
        })
      );
      extTube.rotation.x = Math.PI * 0.5;
      extTube.position.set(0, -0.026, barrelTipZ + 0.14);
      extTube.name = 'muzzle_mag_tube';
      assembly.add(extTube);
    }

    // Optional pump vertical grip
    if (loadout.underbarrel === 'vertical_grip') {
      const vgrip = assets.attachments.verticalGrip.clone(true);
      vgrip.position.set(0, -0.06, -0.26);
      assembly.add(vgrip);
    }

    // Side rail / PEQ laser
    if (loadout.rail === 'peq') {
      const peq = assets.attachments.peq.clone(true);
      peq.name = 'peq_group';
      peq.rotation.set(0, Math.PI, -Math.PI * 0.5);
      peq.position.set(0.025, 0.006, -0.3);
      assembly.add(peq);
      if (firstPerson) {
        const beam = buildLaserBeam(1.2);
        beam.position.set(0.042, 0.006, -0.35 - 0.6);
        assembly.add(beam);
      }
    }

    // Visible 12-gauge red hull + brass head shell for realistic thumb-feed reload!
    const shell = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.046, 12),
      new THREE.MeshPhysicalMaterial({
        name: 'g18_phys_shell_hull',
        color: 0xb91c1c,
        roughness: 0.34,
        metalness: 0.05,
        clearcoat: 0.45,
        envMapIntensity: 1.1,
      })
    );
    hull.rotation.x = Math.PI * 0.5;
    const brass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0092, 0.0092, 0.016, 12),
      new THREE.MeshPhysicalMaterial({
        name: 'g18_phys_shell_brass',
        color: 0xd4a448,
        roughness: 0.22,
        metalness: 0.92,
        clearcoat: 0.35,
        envMapIntensity: 1.4,
      })
    );
    brass.rotation.x = Math.PI * 0.5;
    brass.position.z = 0.025;
    shell.add(hull, brass);
    shell.position.set(-0.014, -0.052, -0.045);
    shell.rotation.set(0.35, 0.15, 0);
    shell.visible = false;
    magGroup.add(shell);
    assembly.add(magGroup);
    shellMesh = shell;

    enhanceWeaponMaterials(assembly, castShadow, firstPerson);
    applyWeaponCamo(assembly, loadout.camo, weaponId);

    boltMesh = new THREE.Object3D();
    boltMesh.position.set(0.022, 0, -0.02);
    assembly.add(boltMesh);

    return {
      assembly,
      magGroup,
      boltMesh,
      triggerMesh,
      pumpGroup,
      shellMesh,
      holoReticle,
      adsOffsetOverride,
      muzzleLocal: new THREE.Vector3(0, 0.006, muzzleTipZ),
      rightGripLocal: new THREE.Vector3(0.008, -0.09, 0.125),
      leftGripLocal: new THREE.Vector3(-0.018, -0.078, -0.255),
      magGrabLocal: new THREE.Vector3(-0.018, -0.078, -0.045),
      boltGrabLocal: new THREE.Vector3(-0.018, -0.068, -0.21),
      slideRestZ: -0.02,
      pumpRestZ,
      sockets: {
        optic: new THREE.Vector3(0, 0.045, -0.02),
        muzzle: new THREE.Vector3(0, 0.006, barrelTipZ - 0.03),
        barrel: new THREE.Vector3(0, 0.006, -0.42),
        underbarrel: new THREE.Vector3(0, -0.075, -0.26),
        rail: new THREE.Vector3(0.03, 0.01, -0.3),
        mag: new THREE.Vector3(0, -0.04, -0.18),
      },
    };
  }

  // Real Glock 18 (G18) — baked in meters facing -Z with 4K-derived PBR & glowing tritium sights!
  const gTex = assets.g18.textures;
  const g18PhysMat = (withEmissive: boolean) =>
    new THREE.MeshPhysicalMaterial({
      name: withEmissive ? 'g18_phys_slide' : 'g18_phys_frame',
      color: 0xffffff,
      map: gTex.albedo,
      normalMap: gTex.normal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: gTex.mr,
      metalnessMap: gTex.mr,
      aoMap: gTex.ao,
      aoMapIntensity: 0.78,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: withEmissive ? 0.34 : 0.18,
      clearcoatRoughness: withEmissive ? 0.24 : 0.38,
      ior: 1.56,
      reflectivity: 0.94,
      envMapIntensity: firstPerson ? (withEmissive ? 1.75 : 1.15) : (withEmissive ? 0.98 : 0.72),
      ...(withEmissive
        ? {
            emissive: new THREE.Color(0x66ff88),
            emissiveMap: gTex.emissive,
            emissiveIntensity: 2.35,
          }
        : {}),
    });

  const frame = assets.g18.frame.clone(true);
  const slide = assets.g18.slide.clone(true);
  const mag = assets.g18.mag.clone(true);
  const trigger = assets.g18.trigger.clone(true);

  const frameMat = g18PhysMat(false);
  const slideMat = g18PhysMat(true);
  const applyMat = (obj: THREE.Object3D, mat: THREE.Material) => {
    obj.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.material = mat;
        m.castShadow = castShadow;
        m.receiveShadow = true;
      }
    });
  };
  applyMat(frame, frameMat);
  applyMat(mag, frameMat);
  applyMat(trigger, frameMat);
  applyMat(slide, slideMat);

  // Sculpted steel Glock 18 fire-selector switch on rear-left of slide!
  const selectorMat = new THREE.MeshPhysicalMaterial({
    name: 'g18_phys_selector',
    color: 0x20242a,
    metalness: 0.9,
    roughness: 0.24,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
    envMapIntensity: firstPerson ? 1.5 : 0.9,
  });
  const selectorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.004, 14), selectorMat);
  selectorHub.rotation.z = Math.PI * 0.5;
  selectorHub.position.set(-0.0114, 0.056, 0.068);
  const selectorLever = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.0042, 0.0135), selectorMat);
  selectorLever.position.set(-0.0124, 0.055, 0.072);
  selectorLever.rotation.x = 0.38; // rotated down into Full-Auto position!
  const selectorDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.0012, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  selectorDot.position.set(-0.0126, 0.0615, 0.066);

  const slideGroup = new THREE.Group();
  slideGroup.add(slide, selectorHub, selectorLever, selectorDot);

  // Mini Red-Dot optic mounted on G18 slide!
  if (loadout.optic === 'reddot') {
    const rd = buildRedDotOpticMesh(true);
    rd.group.position.set(0, 0.066, 0.032);
    slideGroup.add(rd.group);
    holoReticle = rd.reticle;
    adsOffsetOverride = new THREE.Vector3(0, -(0.066 + rd.reticleLocalY), -0.22);
  }

  // Optional threaded barrel extension
  let barrelTipZ = -0.114;
  if (loadout.barrel === 'threaded') {
    barrelTipZ = -0.132;
    const thread = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0068, 0.0068, 0.022, 16),
      new THREE.MeshPhysicalMaterial({
        name: 'norepaint_steel',
        color: 0x3b4048,
        metalness: 0.9,
        roughness: 0.22,
      })
    );
    thread.rotation.x = Math.PI * 0.5;
    thread.position.set(0, 0.05, -0.12);
    thread.name = 'muzzle_thread';
    assembly.add(thread);
  }

  // G18 Muzzle attachment (suppressor or compensator)
  let muzzleTipZ = barrelTipZ;
  if (loadout.muzzle === 'suppressor') {
    const sup = buildSuppressorMesh('pistol');
    sup.position.set(0, 0.05, barrelTipZ + 0.006);
    assembly.add(sup);
    muzzleTipZ = barrelTipZ - 0.148;
  } else if (loadout.muzzle === 'compensator') {
    const comp = buildPistolCompMesh();
    comp.position.set(0, 0.05, barrelTipZ + 0.004);
    assembly.add(comp);
    muzzleTipZ = barrelTipZ - 0.038;
  }

  // G18 Underbarrel compact rail laser
  if (loadout.underbarrel === 'laser') {
    const peq = assets.attachments.peq.clone(true);
    peq.name = 'peq_group';
    peq.scale.setScalar(0.56);
    peq.rotation.set(Math.PI, Math.PI, 0);
    peq.position.set(0, 0.026, -0.052);
    assembly.add(peq);
    if (firstPerson) {
      const beam = buildLaserBeam(1.0);
      beam.position.set(0, 0.012, -0.095 - 0.5);
      assembly.add(beam);
    }
  }

  // Extended 33-round Glock magazine extension!
  if (loadout.mag === 'extended') {
    const ext = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.068, 0.025),
      new THREE.MeshPhysicalMaterial({
        name: 'norepaint_polymer',
        color: 0x1b1e23,
        roughness: 0.68,
        metalness: 0.08,
      })
    );
    ext.rotation.x = -0.34;
    ext.position.set(0, -0.098, 0.082);
    magGroup.add(ext);
  }

  // Trigger hinge pivot so pulling trigger swings realistically backward around top pin
  const triggerPivot = new THREE.Group();
  triggerPivot.position.set(0, 0.025, 0);
  trigger.position.set(0, -0.025, 0);
  triggerPivot.add(trigger);

  assembly.add(frame);
  assembly.add(slideGroup);
  magGroup.add(mag);
  assembly.add(magGroup);
  triggerMesh = triggerPivot;
  assembly.add(triggerPivot);

  applyWeaponCamo(assembly, loadout.camo, weaponId);

  return {
    assembly,
    magGroup,
    boltMesh: slideGroup,
    hammerMesh,
    triggerMesh,
    holoReticle,
    adsOffsetOverride,
    muzzleLocal: new THREE.Vector3(0, 0.05, muzzleTipZ),
    rightGripLocal: new THREE.Vector3(0.006, -0.048, 0.062),
    leftGripLocal: new THREE.Vector3(-0.026, -0.046, 0.052),
    magGrabLocal: new THREE.Vector3(-0.004, -0.088, 0.072),
    boltGrabLocal: new THREE.Vector3(-0.022, 0.056, 0.055),
    slideRestZ,
    pumpRestZ,
    sockets: {
      optic: new THREE.Vector3(0, 0.076, 0.032),
      muzzle: new THREE.Vector3(0, 0.05, barrelTipZ - 0.015),
      barrel: new THREE.Vector3(0, 0.05, -0.075),
      underbarrel: new THREE.Vector3(0, 0.012, -0.068),
      mag: new THREE.Vector3(0, -0.075, 0.07),
    },
  };
}

function findBone(root: THREE.Object3D, suffix: string): THREE.Bone | null {
  const lower = suffix.toLowerCase();
  let found: THREE.Bone | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone) {
      // Three.js GLTFLoader strips colons from Mixamo names ("mixamorig:RightArm" -> "mixamorigRightArm")
      const n = o.name.toLowerCase();
      if (n === lower || n.endsWith(':' + lower) || n.endsWith('mixamorig' + lower)) {
        found = o as THREE.Bone;
      }
    }
  });
  return found;
}

function makeArmRig(root: THREE.Object3D, side: 'Left' | 'Right'): MixamoArmRig | null {
  const arm = findBone(root, `${side}Arm`);
  const foreArm = findBone(root, `${side}ForeArm`);
  const hand = findBone(root, `${side}Hand`);
  if (!arm || !foreArm || !hand) return null;

  const upperLen = Math.max(0.12, foreArm.position.length() * 0.01);
  const lowerLen = Math.max(0.12, hand.position.length() * 0.01);

  const fingers: THREE.Bone[] = [];
  const fNames = [
    `${side}HandThumb1`, `${side}HandThumb2`,
    `${side}HandIndex1`, `${side}HandIndex2`, `${side}HandIndex3`,
    `${side}HandMiddle1`, `${side}HandMiddle2`, `${side}HandMiddle3`,
    `${side}HandRing1`, `${side}HandRing2`, `${side}HandRing3`,
    `${side}HandPinky1`, `${side}HandPinky2`,
  ];
  for (const fn of fNames) {
    const b = findBone(root, fn);
    if (b) fingers.push(b);
  }

  return { arm, foreArm, hand, upperLen, lowerLen, fingers };
}

function makeLegRig(root: THREE.Object3D, side: 'Left' | 'Right'): MixamoArmRig | null {
  const arm = findBone(root, `${side}UpLeg`);
  const foreArm = findBone(root, `${side}Leg`);
  const hand = findBone(root, `${side}Foot`);
  if (!arm || !foreArm || !hand) return null;

  const upperLen = Math.max(0.15, foreArm.position.length() * 0.01);
  const lowerLen = Math.max(0.15, hand.position.length() * 0.01);
  return { arm, foreArm, hand, upperLen, lowerLen, fingers: [] };
}

/**
 * Exact world-space analytical 2-bone IK solver tailored for Mixamo bones
 * (where each bone's rest axis pointing toward its child is local +Y).
 */
function solveMixamoArmIK(
  rig: MixamoArmRig,
  targetWorld: THREE.Vector3,
  poleDirWorld: THREE.Vector3,
  handWorldQuat: THREE.Quaternion | null
): void {
  const { arm, foreArm, hand } = rig;
  if (!arm.parent) return;
  // Update only the exact 3-bone chain and its ancestors (skipping unrelated siblings & 15+ finger bones!)
  arm.updateWorldMatrix(true, false);
  foreArm.updateWorldMatrix(false, false);
  hand.updateWorldMatrix(false, false);

  arm.getWorldPosition(_vA); // S = shoulder
  foreArm.getWorldPosition(_vB);
  hand.getWorldPosition(_vC);

  // Measure real live world segment lengths (handles any model scale!)
  const L1 = Math.max(0.08, _vA.distanceTo(_vB));
  const L2 = Math.max(0.08, _vB.distanceTo(_vC));

  // Vector from shoulder to target
  _vD.subVectors(targetWorld, _vA);
  const distRaw = _vD.length();
  const maxReach = (L1 + L2) * 0.992;
  const minReach = Math.abs(L1 - L2) + 0.03;
  const dist = THREE.MathUtils.clamp(distRaw, minReach, maxReach);
  if (distRaw > 1e-4) _vD.multiplyScalar(1 / distRaw);
  else _vD.set(0, 0, -1);

  // Law of cosines for elbow hinge position along pole plane
  const cosAngle = THREE.MathUtils.clamp(
    (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist),
    -1,
    1
  );
  const along = L1 * cosAngle;
  const perp = Math.sqrt(Math.max(0, L1 * L1 - along * along));

  // Gram-Schmidt orthogonalize poleDirWorld against shoulder->target axis
  _vE.copy(poleDirWorld).addScaledVector(_vD, -poleDirWorld.dot(_vD));
  if (_vE.lengthSq() < 1e-5) _vE.set(0, -1, 0);
  else _vE.normalize();

  // Elbow world position E = S + dir * along + bend * perp
  _vF.copy(_vA).addScaledVector(_vD, along).addScaledVector(_vE, perp);

  // 1) Aim upper arm (+Y bone axis) straight toward Elbow using twist-free orthonormal basis
  _bY.subVectors(_vF, _vA).normalize();
  _bZ.crossVectors(_vD, _bY);
  if (_bZ.lengthSq() < 1e-5) {
    _bZ.crossVectors(_bY, _yUp);
  }
  _bZ.normalize();
  _bX.crossVectors(_bY, _bZ).normalize();
  _mBasis.makeBasis(_bX, _bY, _bZ);
  _qC.setFromRotationMatrix(_mBasis);
  arm.parent.getWorldQuaternion(_qA);
  arm.quaternion.copy(_qA).invert().multiply(_qC);
  arm.updateWorldMatrix(false, false);
  foreArm.updateWorldMatrix(false, false);

  // 2) Aim forearm (+Y bone axis) straight from Elbow toward Target wrist using twist-free orthonormal basis
  foreArm.getWorldPosition(_vF);
  _bY.subVectors(targetWorld, _vF);
  if (_bY.lengthSq() > 1e-5) {
    _bY.normalize();
    _bX.crossVectors(_bY, _bZ);
    if (_bX.lengthSq() < 1e-5) {
      _qC.setFromUnitVectors(_yUp, _bY);
    } else {
      _bX.normalize();
      _bZ.crossVectors(_bX, _bY).normalize();
      _mBasis.makeBasis(_bX, _bY, _bZ);
      _qC.setFromRotationMatrix(_mBasis);
    }
    arm.getWorldQuaternion(_qA);
    foreArm.quaternion.copy(_qA).invert().multiply(_qC);
    foreArm.updateWorldMatrix(false, false);
  }

  // 3) Orient hand to align cleanly with grip when requested
  if (handWorldQuat) {
    foreArm.getWorldQuaternion(_qA);
    hand.quaternion.copy(_qA).invert().multiply(handWorldQuat);
    hand.updateWorldMatrix(false, false);
  }
}

/**
 * Curl Mixamo finger bones into a tight realistic rifle/pistol grip.
 */
function applyFingerGripCurl(rig: MixamoArmRig, curlAmount: number, triggerPull: number): void {
  for (const b of rig.fingers) {
    const n = b.name;
    if (n.includes('Thumb')) {
      b.rotation.z = n.includes('Left') ? -curlAmount * 0.48 : curlAmount * 0.48;
      b.rotation.x = curlAmount * 0.32;
    } else if (n.includes('Index')) {
      const pull = n.includes('Right') ? triggerPull * 0.55 : 0;
      const base = n.includes('Index1') ? 0.55 : 0.72;
      b.rotation.z = 0;
      b.rotation.x = (base + pull) * curlAmount;
    } else {
      const seg = n.endsWith('1') ? 0.75 : n.endsWith('2') ? 1.05 : 0.85;
      b.rotation.z = 0;
      b.rotation.x = seg * curlAmount;
    }
  }
}

/**
 * Build a REAL Mixamo-rigged tactical soldier holding the real M4A1 carbine!
 * - SkeletonUtils.clone keeps each soldier's skeleton & AnimationMixer independent
 * - Cross-fades Idle / Walk / Run clips based on live speed
 * - Analytical 2-bone IK locks right hand onto pistol grip and left hand onto handguard
 */
export function createRealSoldierRig(
  assets: LoadedGameAssets,
  id: string,
  team: Team,
  archetype: EnemyArchetype,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): RealSoldierRig {
  const root = new THREE.Group();
  root.userData.actorId = id;

  // Inner pivot rotated 180° around Y so Mixamo Soldier (facing -Z) aims straight along root +Z
  const modelPivot = new THREE.Group();
  modelPivot.rotation.y = Math.PI;
  root.add(modelPivot);

  const bodyPivot = new THREE.Group();
  modelPivot.add(bodyPivot);

  const cloned = SkeletonUtils.clone(assets.soldier.scene);
  const scaleMul = archetype === 'heavy' ? 1.11 : archetype === 'rusher' ? 0.98 : 1.0;
  cloned.scale.setScalar(scaleMul);
  bodyPivot.add(cloned);

  const hitFlashMeshes: THREE.Mesh[] = [];
  const originalColors: number[] = [];

  // Team-specific realistic matte tactical armor tints preserving Soldier.glb normal & diffuse detail!
  const bodyTint =
    team === 'blu'
      ? 0x526066
      : archetype === 'heavy'
        ? 0x453533
        : archetype === 'rusher'
          ? 0x624f44
          : 0x6d5047;
  const visorColor = team === 'blu' ? 0x38bdf8 : archetype === 'heavy' ? 0xff4238 : 0xef5343;
  const visorEmissive = team === 'blu' ? 0x0c4a6e : 0x7f1d1d;

  cloned.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const isVisor = mesh.name.toLowerCase().includes('visor');
    mesh.castShadow = !isSoftwareGl && !isVisor;
    mesh.receiveShadow = !isSoftwareGl;
    mesh.frustumCulled = false;

    const src = mesh.material as THREE.MeshStandardMaterial;
    const mat = src.clone();
    if (isVisor) {
      mat.color.setHex(visorColor);
      mat.emissive.setHex(visorEmissive);
      mat.emissiveIntensity = 0.72;
      mat.roughness = 0.14;
      mat.metalness = 0.88;
      mat.envMapIntensity = 1.25;
    } else {
      mat.color.setHex(bodyTint);
      mat.roughness = 0.72;
      mat.metalness = 0.14;
      mat.envMapIntensity = 0.45;
      mat.userData.__isSoldierMat = true;
      hitFlashMeshes.push(mesh);
      originalColors.push(bodyTint);
    }
    mesh.material = mat;
  });

  // Soft contact shadow directly under soldier boots (shared geometry & material across all soldiers)
  const shadowPlane = new THREE.Mesh(_sharedShadowGeo, getSharedShadowMat(textures.contactShadowMap));
  shadowPlane.scale.setScalar(scaleMul);
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  // Build real M4A1 weapon mounted into soldier's combat shoulder pocket!
  const weaponPivot = new THREE.Group();
  const weaponRecoilGroup = new THREE.Group();
  weaponPivot.add(weaponRecoilGroup);
  modelPivot.add(weaponPivot);

  const builtGun = cloneAndAssembleWeapon(assets, 'm4a1x', textures, false, false);
  batchStaticGroupMeshes(builtGun.assembly, { excludeRoots: new Set([builtGun.magGroup]) });
  batchStaticGroupMeshes(builtGun.magGroup);
  // Subtle scale up for crisp third-person silhouette readability across the street
  builtGun.assembly.scale.setScalar(1.06 * scaleMul);
  weaponRecoilGroup.add(builtGun.assembly);

  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.position.copy(builtGun.rightGripLocal);
  builtGun.assembly.add(rightGripAnchor);

  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.position.copy(builtGun.leftGripLocal);
  builtGun.assembly.add(leftGripAnchor);

  const npcMagGrabAnchor = new THREE.Object3D();
  npcMagGrabAnchor.position.copy(builtGun.magGrabLocal);
  builtGun.magGroup.add(npcMagGrabAnchor);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.copy(builtGun.muzzleLocal);
  builtGun.assembly.add(muzzlePoint);

  const muzzleSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.muzzleMap,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleSprite.scale.setScalar(0.55);
  muzzlePoint.add(muzzleSprite);

  // Skeletal AnimationMixer with Idle / Walk / Run crossfading
  const mixer = new THREE.AnimationMixer(cloned);
  const clips = assets.soldier.animations;
  const idleClip = THREE.AnimationClip.findByName(clips, 'Idle') || clips[0];
  const walkClip = THREE.AnimationClip.findByName(clips, 'Walk') || idleClip;
  const runClip = THREE.AnimationClip.findByName(clips, 'Run') || walkClip;

  const idleAction = mixer.clipAction(idleClip);
  const walkAction = mixer.clipAction(walkClip);
  const runAction = mixer.clipAction(runClip);
  idleAction.play();
  walkAction.play();
  runAction.play();
  idleAction.setEffectiveWeight(1);
  walkAction.setEffectiveWeight(0);
  runAction.setEffectiveWeight(0);

  // Stagger starting animation phase so squads never march in robotic lockstep
  idleAction.time = Math.random() * idleClip.duration;
  walkAction.time = Math.random() * walkClip.duration;
  runAction.time = Math.random() * runClip.duration;

  const hips = findBone(cloned, 'Hips');
  const spine = findBone(cloned, 'Spine');
  const spine1 = findBone(cloned, 'Spine1');
  const spine2 = findBone(cloned, 'Spine2');
  const neck = findBone(cloned, 'Neck');
  const head = findBone(cloned, 'Head');
  const rightArm = makeArmRig(cloned, 'Right');
  const leftArm = makeArmRig(cloned, 'Left');
  const rightLeg = makeLegRig(cloned, 'Right');
  const leftLeg = makeLegRig(cloned, 'Left');

  // Invisible precision raycast hitboxes matching Mixamo Soldier height (~1.83m * scaleMul)
  // Geometries & material are shared across all soldiers to eliminate GPU/memory duplication.
  const bodyHit = new THREE.Mesh(_sharedBodyHitGeo, _sharedHitMat);
  bodyHit.scale.setScalar(scaleMul);
  bodyHit.position.y = 0.72 * scaleMul;
  bodyHit.userData = { actorId: id, hitPart: 'body' };

  const headHit = new THREE.Mesh(_sharedHeadHitGeo, _sharedHitMat);
  headHit.scale.setScalar(scaleMul);
  headHit.position.y = 1.62 * scaleMul;
  headHit.userData = { actorId: id, hitPart: 'head' };
  root.add(bodyHit, headHit);

  // Pre-allocated blend state
  let wIdle = 1;
  let wWalk = 0;
  let wRun = 0;
  let currentClip: 'idle' | 'walk' | 'run' = 'idle';

  // Local helper scratch objects for joint-based crouch, leg IK & handgrip IK
  const _rightHandGoal = new THREE.Vector3();
  const _leftHandGoal = new THREE.Vector3();
  const _poleR = new THREE.Vector3();
  const _poleL = new THREE.Vector3();
  const _handQ = new THREE.Quaternion();
  const _leftFootGoal = new THREE.Vector3();
  const _rightFootGoal = new THREE.Vector3();
  const _leftFootQuat = new THREE.Quaternion();
  const _rightFootQuat = new THREE.Quaternion();
  const _hipsWorld = new THREE.Vector3();
  const _savedHipsPos = new THREE.Vector3();
  const _fwdWorld = new THREE.Vector3();
  const _rightWorld = new THREE.Vector3();
  const _shoulderWorld = new THREE.Vector3();
  const _headWorld = new THREE.Vector3();
  let hasSavedHips = false;
  let curCrouchFactor = 0;
  let curLean = 0;
  let curReloadDip = 0;

  const updateAnimation = (
    dt: number,
    moveSpeed: number,
    aiming: boolean,
    crouching: boolean,
    aimPitch: number,
    alive: boolean,
    crouchFactor?: number,
    lean = 0,
    reloading = false,
    lodLevel: 0 | 1 | 2 = 0
  ) => {
    // Restore hips before mixer update so procedural world-space hip drop never accumulates drift
    if (hasSavedHips && hips) {
      hips.position.copy(_savedHipsPos);
    }

    // 1. Cross-fade skeletal locomotion clips smoothly
    const targetIdle = !alive ? 0 : moveSpeed < 0.25 ? 1 : 0;
    const targetWalk = !alive ? 0 : moveSpeed >= 0.25 && moveSpeed < 4.2 ? 1 : 0;
    const targetRun = !alive ? 0 : moveSpeed >= 4.2 ? 1 : 0;
    wIdle = THREE.MathUtils.damp(wIdle, targetIdle, 10, dt);
    wWalk = THREE.MathUtils.damp(wWalk, targetWalk, 10, dt);
    wRun = THREE.MathUtils.damp(wRun, targetRun, 10, dt);
    idleAction.setEffectiveWeight(wIdle);
    walkAction.setEffectiveWeight(wWalk);
    runAction.setEffectiveWeight(wRun);
    if (wWalk > 0.05) walkAction.timeScale = THREE.MathUtils.clamp(moveSpeed / 1.9, 0.75, 1.5);
    if (wRun > 0.05) runAction.timeScale = THREE.MathUtils.clamp(moveSpeed / 4.2, 0.85, 1.35);
    currentClip = wRun > 0.5 ? 'run' : wWalk > 0.5 ? 'walk' : 'idle';

    if (alive) {
      mixer.update(dt);
      if (hips) {
        _savedHipsPos.copy(hips.position);
        hasSavedHips = true;
      }
    }

    // Decay weapon recoil kick smoothly
    rig.recoilKick = THREE.MathUtils.damp(rig.recoilKick, 0, 18, dt);

    // True full-size skeletal joint crouch (NO vertical scaling!) & tactical corner lean
    const targetCrouch = alive
      ? crouchFactor !== undefined
        ? THREE.MathUtils.clamp(crouchFactor, 0, 1)
        : crouching
          ? 0.52
          : 0
      : 0;
    const targetLeanVal = alive ? THREE.MathUtils.clamp(lean, -1, 1) : 0;
    const targetReload = alive && reloading ? 1 : 0;
    curCrouchFactor = THREE.MathUtils.damp(curCrouchFactor, targetCrouch, 10, dt);
    curLean = THREE.MathUtils.damp(curLean, targetLeanVal, 10, dt);
    curReloadDip = THREE.MathUtils.damp(curReloadDip, targetReload, 10, dt);

    const leanShiftX = curLean * 0.28 * scaleMul;

    // ALWAYS keep full soldier body proportions (never shrink/squash!)
    bodyPivot.scale.set(1, 1, 1);

    if (alive) {
      bodyPivot.position.y = 0;
      bodyPivot.position.x = leanShiftX;
      bodyPivot.rotation.z = -curLean * 0.24;
    } else {
      bodyPivot.position.x = 0;
      bodyHit.scale.y = 1;
      bodyHit.position.set(0, 0.72 * scaleMul, 0);
      headHit.position.set(0, 1.62 * scaleMul, 0);
      return;
    }

    // 2. Drop Hips in world space and bend legs via 2-bone IK (skip expensive leg IK & extra matrix syncs at far LOD 2)
    if (lodLevel < 2 || curCrouchFactor > 0.008) {
      modelPivot.updateWorldMatrix(true, false);
    }
    if (lodLevel < 2 && curCrouchFactor > 0.008 && hips && leftLeg && rightLeg) {
      leftLeg.hand.updateWorldMatrix(true, false);
      rightLeg.hand.updateWorldMatrix(true, false);
      modelPivot.getWorldQuaternion(_qA);
      leftLeg.hand.getWorldPosition(_leftFootGoal);
      leftLeg.hand.getWorldQuaternion(_leftFootQuat);
      rightLeg.hand.getWorldPosition(_rightFootGoal);
      rightLeg.hand.getWorldQuaternion(_rightFootQuat);

      // Subtle staggered athletic crouch stance (left foot forward, right foot tucked back, slightly wider)
      _fwdWorld.set(0, 0, -1).applyQuaternion(_qA);
      _rightWorld.set(1, 0, 0).applyQuaternion(_qA);
      const footSpread = curCrouchFactor * scaleMul;
      _leftFootGoal.addScaledVector(_fwdWorld, 0.14 * footSpread).addScaledVector(_rightWorld, -0.09 * footSpread);
      _rightFootGoal.addScaledVector(_fwdWorld, -0.15 * footSpread).addScaledVector(_rightWorld, 0.09 * footSpread);

      // Drop pelvis downward purely via joint flexion (up to 0.56m at full cover crouch)
      hips.getWorldPosition(_hipsWorld);
      _hipsWorld.y -= curCrouchFactor * 0.56 * scaleMul;
      if (hips.parent) {
        hips.parent.worldToLocal(_hipsWorld);
        hips.position.copy(_hipsWorld);
      }
      hips.updateWorldMatrix(false, false);

      // Knees bend naturally forward (-Z in modelPivot space) and slightly outward
      _poleL.set(-0.26, 0.22, -1).normalize().applyQuaternion(_qA);
      _poleR.set(0.26, 0.22, -1).normalize().applyQuaternion(_qA);
      solveMixamoArmIK(leftLeg, _leftFootGoal, _poleL, _leftFootQuat);
      solveMixamoArmIK(rightLeg, _rightFootGoal, _poleR, _rightFootQuat);
    }

    // 3. Tactical bladed upper-body combat stance, real spine/neck/head bend & aim lean (skip micro-bends at LOD 2)
    if (lodLevel < 2) {
      if (spine) {
        spine.rotation.x += curCrouchFactor * 0.28;
      }
      if (spine1) {
        spine1.rotation.x += 0.06 + curCrouchFactor * 0.32 + curReloadDip * 0.14 + aimPitch * 0.25;
        spine1.rotation.y += aiming ? -0.18 : -0.1;
      }
      if (spine2) {
        spine2.rotation.x += (aiming ? 0.05 : 0.02) + curCrouchFactor * 0.22 + aimPitch * 0.35;
        spine2.rotation.y += aiming ? -0.12 : -0.06;
      }
      if (neck) {
        neck.rotation.x += curCrouchFactor * 0.16;
      }
      if (head) {
        // Real head tuck when hiding behind low cover; counter-rotate to sightline when aiming
        head.rotation.y += aiming ? 0.26 : 0.14;
        head.rotation.x += -0.05 + (aiming ? 0 : curCrouchFactor * 0.24) + aimPitch * 0.3;
      }
    }

    // 4. Sync rifle shoulder mount and raycast hitboxes to LIVE real skeletal bones (ancestor-only updates!)
    if (lodLevel < 2) {
      if (hips) hips.updateWorldMatrix(true, false);
      if (head) head.updateWorldMatrix(true, false);
      if (rightArm && curCrouchFactor > 0.01) rightArm.arm.updateWorldMatrix(true, false);
    }
    let shoulderY = (1.38 - curReloadDip * 0.16) * scaleMul;
    let shoulderZ = -0.17 * scaleMul;
    let shoulderX = 0.135 * scaleMul + leanShiftX + curLean * 0.2 * scaleMul;
    if (lodLevel < 2 && rightArm && curCrouchFactor > 0.01) {
      rightArm.arm.getWorldPosition(_shoulderWorld);
      modelPivot.worldToLocal(_shoulderWorld);
      const liveY = _shoulderWorld.y - curReloadDip * 0.14 * scaleMul;
      const liveZ = _shoulderWorld.z - 0.18 * scaleMul;
      const liveX = _shoulderWorld.x - 0.03 * scaleMul;
      shoulderX = THREE.MathUtils.lerp(shoulderX, liveX, curCrouchFactor);
      shoulderY = THREE.MathUtils.lerp(shoulderY, liveY, curCrouchFactor);
      shoulderZ = THREE.MathUtils.lerp(shoulderZ, liveZ, curCrouchFactor);
    }

    if (lodLevel < 2 && head) {
      head.getWorldPosition(_headWorld);
      root.worldToLocal(_headWorld);
      headHit.position.set(_headWorld.x, Math.max(0.45, _headWorld.y + 0.08 * scaleMul), _headWorld.z);
    } else {
      headHit.position.set(-leanShiftX, Math.max(0.58, 1.62 * scaleMul - curCrouchFactor * 0.88 * scaleMul), 0);
    }
    const bodyHeightScale = Math.max(0.56, 1 - curCrouchFactor * 0.42);
    bodyHit.scale.y = bodyHeightScale;
    if (lodLevel < 2 && hips) {
      hips.getWorldPosition(_hipsWorld);
      root.worldToLocal(_hipsWorld);
      bodyHit.position.set(_hipsWorld.x, Math.max(0.36, _hipsWorld.y * 0.85), _hipsWorld.z);
    } else {
      bodyHit.position.set(-leanShiftX, 0.72 * scaleMul * bodyHeightScale, 0);
    }

    const bobBreath = lodLevel === 0 ? Math.sin(performance.now() * 0.0024 + id.length) * 0.008 : 0;
    weaponPivot.position.set(shoulderX, Math.max(0.38, shoulderY + bobBreath), shoulderZ);
    // Subtle cant when moving or reloading vs dead-level shouldered aim when engaging
    weaponPivot.rotation.set(
      (aiming ? 0 : -0.16) - curReloadDip * 0.42 + aimPitch * 0.85,
      aiming ? 0 : 0.11 + curReloadDip * 0.25,
      (aiming ? 0 : -0.06) - curLean * 0.24
    );
    weaponRecoilGroup.position.set(0, 0, rig.recoilKick * 0.075);
    weaponRecoilGroup.rotation.x = rig.recoilKick * 0.12;
    if (lodLevel < 2) {
      weaponPivot.updateMatrixWorld(true);
    }

    // 5. Solve world-space 2-Bone IK so hands grip rifle stock/foregrip OR swap mag during NPC reload!
    if (lodLevel < 2 && curReloadDip > 0.04) {
      const rCycle = (performance.now() * 0.0022 + id.length * 0.7) % 1;
      const dropMag = Math.sin(Math.min(1, Math.max(0, (rCycle - 0.15) / 0.55)) * Math.PI);
      builtGun.magGroup.position.y = -dropMag * 0.17 * curReloadDip;
    } else {
      builtGun.magGroup.position.y = 0;
    }
    if (lodLevel < 2 && rightArm && leftArm) {
      rightGripAnchor.getWorldPosition(_rightHandGoal);
      leftGripAnchor.getWorldPosition(_leftHandGoal);
      if (curReloadDip > 0.08) {
        npcMagGrabAnchor.getWorldPosition(_shoulderWorld);
        _leftHandGoal.lerp(_shoulderWorld, Math.min(1, curReloadDip * 1.15));
      }

      // Pole vectors in modelPivot space (where Right=+X, Left=-X, Back=+Z, Down=-Y) -> converted to world space
      modelPivot.getWorldQuaternion(_qA);
      _poleR.set(0.75, -0.78, 0.35).normalize().applyQuaternion(_qA);
      _poleL.set(-0.55, -0.92, 0.25).normalize().applyQuaternion(_qA);

      weaponRecoilGroup.getWorldQuaternion(_handQ);

      solveMixamoArmIK(rightArm, _rightHandGoal, _poleR, null);
      solveMixamoArmIK(leftArm, _leftHandGoal, _poleL, null);
      if (lodLevel === 0) {
        applyFingerGripCurl(rightArm, 0.92, rig.recoilKick > 0.2 ? 1 : 0);
        applyFingerGripCurl(leftArm, 0.88, 0);
      }
    }
  };

  const rig: RealSoldierRig = {
    root,
    modelPivot,
    bodyPivot,
    mixer,
    actions: { idle: idleAction, walk: walkAction, run: runAction },
    currentClip,
    spine1,
    spine2,
    neck,
    head,
    rightArm,
    leftArm,
    weaponPivot,
    weaponRecoilGroup,
    rightGripAnchor,
    leftGripAnchor,
    muzzlePoint,
    muzzleSprite,
    hitFlashMeshes,
    originalColors,
    hitboxes: [bodyHit, headHit],
    recoilKick: 0,
    aimPitch: 0,
    updateAnimation,
    dispose: () => {
      mixer.stopAllAction();
    },
  };

  return rig;
}

/**
 * Extract ONLY the sleek forearms, wrists, and 5-fingered tactical gloves from
 * Soldier.glb into a dedicated first-person skinned mesh (excluding bulky torso/shoulder pauldrons
 * so the camera sightline stays 100% unobstructed).
 */
function buildFirstPersonGlovedArms(
  assets: LoadedGameAssets,
  weaponId: WeaponId
): {
  armsRoot: THREE.Group;
  rightArm: MixamoArmRig | null;
  leftArm: MixamoArmRig | null;
} {
  const armsRoot = new THREE.Group();
  const cloned = SkeletonUtils.clone(assets.soldier.scene);

  cloned.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh) return;
    if (sm.name.toLowerCase().includes('visor')) {
      sm.visible = false;
      return;
    }

    const bones = sm.skeleton.bones;
    const foreHandJointSet = new Set<number>();
    bones.forEach((b, idx) => {
      const n = b.name;
      // Keep ForeArm + Hand + Fingers ONLY — omit bulky shoulder/upper-arm pauldrons that clip near the camera!
      if (
        n.includes('LeftForeArm') ||
        n.includes('LeftHand') ||
        n.includes('RightForeArm') ||
        n.includes('RightHand')
      ) {
        foreHandJointSet.add(idx);
      }
    });

    const geo = sm.geometry.clone();
    const index = geo.getIndex();
    const skinIdx = geo.getAttribute('skinIndex');
    const skinWt = geo.getAttribute('skinWeight');

    if (index && skinIdx && skinWt) {
      const isForearmOrHandVertex = (vi: number): boolean => {
        let w = 0;
        for (let k = 0; k < 4; k++) {
          const j = Math.round(skinIdx.getComponent(vi, k));
          const wt = skinWt.getComponent(vi, k);
          if (foreHandJointSet.has(j)) w += wt;
        }
        return w > 0.35;
      };

      const kept: number[] = [];
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t);
        const b = index.getX(t + 1);
        const c = index.getX(t + 2);
        if (isForearmOrHandVertex(a) && isForearmOrHandVertex(b) && isForearmOrHandVertex(c)) {
          kept.push(a, b, c);
        }
      }
      geo.setIndex(kept);
      sm.geometry = geo;
    }

    // Upgrade operator sleeve & tactical glove material for close-up first-person fidelity
    const srcMat = sm.material as THREE.MeshStandardMaterial;
    const mat = srcMat.clone();
    mat.color.setHex(0x465259);
    mat.roughness = 0.72;
    mat.metalness = 0.14;
    mat.envMapIntensity = 0.42;
    mat.side = THREE.DoubleSide;
    sm.material = mat;
    sm.frustumCulled = false;
    sm.castShadow = false;
    sm.receiveShadow = false;
  });

  // Preserve Mixamo Shoulder rest quaternions! Blade shoulders slightly (~20°) so the left forearm
  // naturally reaches the foregrip while the right forearm enters cleanly from bottom-right.
  const armScale = weaponId === 'm870' ? 0.94 : weaponId === 'm4a1x' ? 0.9 : 0.86;
  cloned.scale.setScalar(armScale);
  cloned.rotation.y = weaponId === 'g18' ? -0.1 : -0.34;
  const offsetX = weaponId === 'm4a1x' ? -0.05 : weaponId === 'm870' ? -0.04 : 0.0;
  const offsetY = -1.48 * armScale - (weaponId === 'g18' ? 0.18 : 0.22);
  const offsetZ = weaponId === 'm870' ? 0.34 : weaponId === 'm4a1x' ? 0.31 : 0.33;
  cloned.position.set(offsetX, offsetY, offsetZ);
  armsRoot.add(cloned);
  armsRoot.updateMatrixWorld(true);

  const rightArm = makeArmRig(cloned, 'Right');
  const leftArm = makeArmRig(cloned, 'Left');

  return { armsRoot, rightArm, leftArm };
}

/**
 * Build a REAL first-person weapon viewmodel from downloaded CC0 GLB weapons +
 * real rigged 5-fingered gloved operator arms driven by live 2-bone IK!
 */
export function createRealViewmodelRig(
  assets: LoadedGameAssets,
  weaponId: WeaponId,
  textures: GameTextureSet,
  loadout?: WeaponLoadout
): RealViewmodelRig {
  const root = new THREE.Group();
  const gunGroup = new THREE.Group();
  root.add(gunGroup);

  const built = cloneAndAssembleWeapon(assets, weaponId, textures, false, true, loadout);
  built.assembly.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (let i = 0; i < mats.length; i++) {
      mats[i].userData.__isViewmodelMat = true;
    }
  });
  gunGroup.add(built.assembly);

  // Subtle weapon-specific grip/muzzle/reload anchors
  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.position.copy(built.rightGripLocal);
  built.assembly.add(rightGripAnchor);

  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.position.copy(built.leftGripLocal);
  built.assembly.add(leftGripAnchor);

  const magGrabAnchor = new THREE.Object3D();
  magGrabAnchor.position.copy(built.magGrabLocal);
  built.magGroup.add(magGrabAnchor);

  const boltGrabAnchor = new THREE.Object3D();
  boltGrabAnchor.position.copy(built.boltGrabLocal);
  built.assembly.add(boltGrabAnchor);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.copy(built.muzzleLocal);
  built.assembly.add(muzzlePoint);

  const muzzleSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.muzzleMap,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleSprite.scale.setScalar(weaponId === 'm870' ? 0.65 : weaponId === 'g18' ? 0.34 : 0.42);
  muzzlePoint.add(muzzleSprite);

  // Real textured gloved first-person arms & 5-fingered hands!
  const { armsRoot, rightArm, leftArm } = buildFirstPersonGlovedArms(assets, weaponId);
  armsRoot.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (let i = 0; i < mats.length; i++) {
      mats[i].userData.__isViewmodelMat = true;
    }
  });
  root.add(armsRoot);

  // Exact camera-space offsets bringing the real iron sights / EOTech Holo dead-center on (0,0) in ADS!
  const hipOffset =
    weaponId === 'm4a1x'
      ? new THREE.Vector3(0.16, -0.155, -0.32)
      : weaponId === 'm870'
        ? new THREE.Vector3(0.155, -0.115, -0.34)
        : new THREE.Vector3(0.135, -0.106, -0.285);

  const adsOffset =
    built.adsOffsetOverride ??
    (weaponId === 'm4a1x'
      ? new THREE.Vector3(0, -0.081, -0.195)
      : weaponId === 'm870'
        ? new THREE.Vector3(0, -0.025, -0.31)
        : new THREE.Vector3(0, -0.067, -0.225));

  const _rTarget = new THREE.Vector3();
  const _lTarget = new THREE.Vector3();
  const _lTemp = new THREE.Vector3();
  const _lAlt = new THREE.Vector3();
  const _poleR = new THREE.Vector3();
  const _poleL = new THREE.Vector3();
  const _gunQ = new THREE.Quaternion();

  const updateArmsIK = (
    reloadFrac: number,
    reloading: boolean,
    pumpStroke: number,
    triggerPull: number,
    wId: WeaponId
  ) => {
    root.updateMatrixWorld(true);
    gunGroup.getWorldQuaternion(_gunQ);

    // Trigger physical squeeze animation
    if (built.triggerMesh) {
      built.triggerMesh.rotation.x = triggerPull * 0.34;
    }

    // M870 twin visible shell load visibility
    if (built.shellMesh) {
      built.shellMesh.visible = reloading && reloadFrac > 0.16 && reloadFrac < 0.72;
    }

    // Right hand stays firmly locked on pistol grip
    rightGripAnchor.getWorldPosition(_rTarget);
    // Left hand tracks foregrip OR animated 4-stage reload / pump stroke!
    leftGripAnchor.getWorldPosition(_lTarget);

    if (wId === 'm870' && pumpStroke > 0.01) {
      _vE.set(0, 0, Math.sin(pumpStroke * Math.PI) * 0.11).applyQuaternion(_gunQ);
      _lTarget.add(_vE);
    }

    if (reloading) {
      if (reloadFrac < 0.18) {
        // Phase 1 (0.00 -> 0.18): Left hand reaches down smoothly to magwell / pouch
        const k = THREE.MathUtils.smoothstep(reloadFrac / 0.18, 0, 1);
        magGrabAnchor.getWorldPosition(_lTemp);
        _lTarget.lerp(_lTemp, k);
      } else if (reloadFrac < 0.64) {
        // Phase 2 (0.18 -> 0.64): Left hand pulls depleted mag down & slams fresh mag/shell home
        magGrabAnchor.getWorldPosition(_lTarget);
      } else if (reloadFrac < 0.86) {
        // Phase 3 (0.64 -> 0.86): Left hand sweeps to charging handle / G18 slide / M870 pump & racks!
        const p = (reloadFrac - 0.64) / 0.22;
        if (p < 0.28) {
          magGrabAnchor.getWorldPosition(_lTemp);
          boltGrabAnchor.getWorldPosition(_lAlt);
          _lTarget.copy(_lTemp).lerp(_lAlt, THREE.MathUtils.smoothstep(p / 0.28, 0, 1));
        } else {
          boltGrabAnchor.getWorldPosition(_lTarget);
          const rackPull = Math.sin(THREE.MathUtils.clamp((p - 0.28) / 0.72, 0, 1) * Math.PI);
          _vE.set(0, 0, rackPull * (wId === 'g18' ? 0.048 : 0.075)).applyQuaternion(_gunQ);
          _lTarget.add(_vE);
        }
      } else {
        // Phase 4 (0.86 -> 1.00): Left hand returns smoothly back to foregrip / support grip!
        const k = THREE.MathUtils.smoothstep((reloadFrac - 0.86) / 0.14, 0, 1);
        boltGrabAnchor.getWorldPosition(_lTemp);
        _lTemp.lerp(_lTarget, k);
        _lTarget.copy(_lTemp);
      }
    }

    // Natural first-person elbow pole hints in camera-relative root space
    root.getWorldQuaternion(_qA);
    _poleR.set(0.85, -0.7, 0.35).normalize().applyQuaternion(_qA);
    _poleL.set(-0.65, -0.95, 0.25).normalize().applyQuaternion(_qA);

    if (rightArm) {
      _bY.set(-0.18, 0.35, -0.92).normalize();
      _bX.set(0, -1, 0);
      _bZ.crossVectors(_bX, _bY).normalize();
      _bX.crossVectors(_bY, _bZ).normalize();
      _mBasis.makeBasis(_bX, _bY, _bZ);
      _qB.setFromRotationMatrix(_mBasis).premultiply(_gunQ);
      solveMixamoArmIK(rightArm, _rTarget, _poleR, _qB);
      applyFingerGripCurl(rightArm, 0.96, triggerPull);
    }
    if (leftArm) {
      if (wId === 'm4a1x') {
        _bY.set(0.42, 0.52, -0.74).normalize();
      } else if (wId === 'm870') {
        _bY.set(0.32, 0.58, -0.75).normalize();
      } else {
        _bY.set(0.58, 0.48, -0.66).normalize();
      }
      _bX.set(0, 1, 0);
      _bZ.crossVectors(_bX, _bY).normalize();
      _bX.crossVectors(_bY, _bZ).normalize();
      _mBasis.makeBasis(_bX, _bY, _bZ);
      _qB.setFromRotationMatrix(_mBasis).premultiply(_gunQ);
      solveMixamoArmIK(leftArm, _lTarget, _poleL, _qB);
      applyFingerGripCurl(leftArm, wId === 'g18' ? 0.86 : 0.94, 0);
    }

    void _euler;
    void _localX;
  };

  return {
    root,
    gunGroup,
    magGroup: built.magGroup,
    boltMesh: built.boltMesh,
    hammerMesh: built.hammerMesh,
    triggerMesh: built.triggerMesh,
    pumpGroup: built.pumpGroup,
    shellMesh: built.shellMesh,
    armsRoot,
    rightArm,
    leftArm,
    rightGripAnchor,
    leftGripAnchor,
    magGrabAnchor,
    boltGrabAnchor,
    muzzlePoint,
    muzzleSprite,
    holoReticle: built.holoReticle,
    adsOffset,
    hipOffset,
    slideRestZ: built.slideRestZ,
    pumpRestZ: built.pumpRestZ,
    updateArmsIK,
  };
}

/**
 * Clone the real M67 fragmentation grenade GLB with PBR materials.
 */
export function createRealGrenadeMesh(assets: LoadedGameAssets): THREE.Group {
  const g = assets.frag.clone(true);
  g.scale.setScalar(1.45);
  enhanceWeaponMaterials(g, true);
  return g;
}

const _droppedWeaponProtoCache = new WeakMap<LoadedGameAssets, THREE.Group>();

/**
 * Create a lightweight real M4A1 ground-drop clone sharing cached PBR materials
 * and geometries (no shadow casting, frustum culling enabled) for high FPS.
 */
export function createDroppedWeaponMesh(
  assets: LoadedGameAssets,
  textures: GameTextureSet
): THREE.Group {
  let proto = _droppedWeaponProtoCache.get(assets);
  if (!proto) {
    const built = cloneAndAssembleWeapon(assets, 'm4a1x', textures, false, false);
    proto = built.assembly;
    proto.scale.setScalar(1.06);
    proto.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = true;
      }
    });
    batchStaticGroupMeshes(proto);
    _droppedWeaponProtoCache.set(assets, proto);
  }
  return proto.clone(true);
}
